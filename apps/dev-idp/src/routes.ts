import { qrSvg } from './qr.js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { I18N_CLIENT_HEADER, messageLocale, LANGS, SUPPORT_OFF, clientAcceptsWidened, parseCommunicationLanguage, parseProfileLanguage, profileLanguageView, selectableLangs, type Lang } from '@kiorly/locale';
import { ORG_TYPES } from './mfa-policy.js';
import { freshAuthentication, phoneChangeGate } from './alt-factor-policy.js';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { Account } from './accounts.js';
import { identityClaims } from './accounts.js';
import type { ApiDeps, Caller } from './api.js';
import { HttpError } from './services.js';
import { readBody, send, clientIp } from './http.js';
import { signAccessToken } from './tokens.js';
import { KiorlyRoles, KIORLY_ROLES } from './kiorly-roles.js';
import { ControlCenterSeats, SEAT_CATALOG } from './control-center-seats.js';
import { actorMayApplyMigration, ControlCenterMigration, MIGRATION_APPROVAL_POLICY } from './control-center-migration.js';
import { requestStats, slo } from '@kiorly/engines';

/** E50: Passport availability objective (sign-in is on every product's critical path). Measured per process; fleet availability needs the load balancer. */
export const PASSPORT_SLO = { name: 'passport-availability', target: 0.999 };

const seg = (p: string) => p.split('/').filter(Boolean);

async function json(req: IncomingMessage): Promise<Record<string, unknown>> {
  const b = await readBody(req);
  if (!b.length) return {};
  try {
    const v = JSON.parse(b.toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch { throw new HttpError(400, 'invalid_json'); }
}

/** Clock difference tolerated for an `auth_time` slightly ahead of now. */
export const STEP_UP_CLOCK_SKEW_S = 60;

/** Same rule as the Kiorly API guard: MFA acr, `mfa` in amr, and `auth_time` in epoch seconds neither older than the window nor in the future. */
export function isFreshStepUp(c: { acr?: string; amr?: string[]; authTime?: number }, su: { freshnessSeconds: number; acr: { mfa: string } }, now: number): boolean {
  if (c.acr !== su.acr.mfa || !c.amr?.includes('mfa') || typeof c.authTime !== 'number' || !Number.isFinite(c.authTime) || c.authTime <= 0) return false;
  const age = now - c.authTime;
  return age <= su.freshnessSeconds && age >= -STEP_UP_CLOCK_SKEW_S;
}

/** RFC 9470 style: the token's assurance is too low or too old for this action. */
export function stepUpChallenge(d: ApiDeps, caller: Caller): HttpError | undefined {
  const su = d.cfg.stepUp;
  if (isFreshStepUp(caller, su, d.now())) return undefined;
  return new HttpError(403, 'step_up_required', { acr_values: su.acr.mfa, max_age: su.freshnessSeconds });
}

async function account(d: ApiDeps, caller: Caller): Promise<Account> {
  const a = await d.accounts.findBySub(caller.sub);
  if (!a) throw new HttpError(404, 'not_found');
  return a;
}


/** Self-service phone change: what the CURRENT identity must show (fresh step-up, or a code to the current number when no second factor exists). Throws step_up_required. */
async function phoneChangeAssurance(d: ApiDeps, caller: Caller, a: Account): Promise<'ok' | 'current_code_required'> {
  const hasSecondFactor = (await d.svc.totp.isEnrolled(a.sub)) || (!!d.stepUpAltFactorsEnabled && (await d.passkeys.activeCount(a.sub)) > 0);
  const mfaRequired = (await d.svc.mfaPolicy.requirement(a)).required;
  const v = phoneChangeGate({ hasSecondFactor, mfaRequired, freshStepUp: isFreshStepUp(caller, d.cfg.stepUp, d.now()) });
  if (v === 'step_up_required') throw new HttpError(403, 'step_up_required', { acr_values: d.cfg.stepUp.acr.mfa, max_age: d.cfg.stepUp.freshnessSeconds });
  return v;
}

/** Ops reviewer: role hint ops_admin/super_admin held by the account AND a fresh MFA step-up (KA-10). */
async function opsReviewer(d: ApiDeps, caller: Caller): Promise<Account> {
  const a = await account(d, caller);
  if (!a.roles.some((r) => r === 'ops_admin' || r === 'super_admin')) throw new HttpError(403, 'ops_role_required');
  const ch = stepUpChallenge(d, caller);
  if (ch) throw ch;
  return a;
}

/**
 * Platform owner / break-glass reviewer (R-17 seats + migration apply).
 * Pure `platform_owner` with StepUp is allowed; `ops_admin`-only is refused (unlike opsReviewer).
 */
async function platformOwnerReviewer(d: ApiDeps, caller: Caller): Promise<Account> {
  const a = await account(d, caller);
  if (!actorMayApplyMigration(a.roles)) throw new HttpError(403, 'platform_owner_required');
  const ch = stepUpChallenge(d, caller);
  if (ch) throw ch;
  return a;
}

/** Auth events a person may see about their own account (never other subjects, never raw phone numbers). */
const SECURITY_EVENT_TYPES = ['login.success', 'passkey.login', 'passkey.login.failed', 'passkey.registered', 'passkey.removed', 'totp.enrolled', 'totp.disabled', 'totp.verified', 'totp.failed',
  'step_up.success', 'step_up.failed', 'session.revoked', 'federation.login', 'account.link.requested', 'account.link.verified', 'account.link.merged', 'account.link.reversed', 'account.phone_change.requested', 'account.phone_change.failed', 'account.phone_change.cancelled', 'account.phone.changed', 'guardian.act_as', 'app.access.revoked', 'account.profile.updated', 'email.verified', 'email.removed', 'email.verification.failed'];
const EVENT_DATA_KEYS = ['client', 'amr', 'acr', 'method', 'reason', 'upstream', 'uv'];
function pickEventData(data: Record<string, unknown> | null): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data ?? {}).filter(([k]) => EVENT_DATA_KEYS.includes(k)));
}

export function errorResponse(res: ServerResponse, e: unknown): void {
  if (e instanceof HttpError) {
    const headers: Record<string, string> = {};
    if (e.code === 'step_up_required') {
      headers['www-authenticate'] = `Bearer error="insufficient_user_authentication", error_description="A different authentication level is required", acr_values="${e.extra.acr_values}", max_age="${e.extra.max_age}"`;
    }
    return send(res, e.status, { error: e.code, ...e.extra }, headers);
  }
  throw e;
}

/** New identity APIs (KA-06/08/09/10/11). Returns true when the route was handled. */
export async function handleExtended(d: ApiDeps, caller: Caller, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const p = url.pathname; const m = req.method ?? 'GET'; const s = seg(p);
  const svc = d.svc;
  const ok = (status: number, body: unknown) => { send(res, status, body as object); return true; };

  // ---------------- self-service profile + policy (Passport web UI) ----------------
  if (p === '/api/account' && m === 'GET') {
    const a = await account(d, caller);
    const mfa = await svc.mfaPolicy.requirement(a);
    return ok(200, {
      sub: a.sub, name: a.name, phone: a.phone, phone_verified: a.phone_verified, ...profileLanguageView(a.locale, a.communication_locale, clientAcceptsWidened(req.headers[I18N_CLIENT_HEADER])), roles: a.roles, kind: a.kind,
      email: a.email_verified ? (a.email ?? null) : null, email_verified: a.email_verified === true, mfa_required: mfa.required, mfa_required_by: mfa.by, totp_enrolled: await svc.totp.isEnrolled(a.sub), acr: caller.acr ?? null, amr: caller.amr ?? [], auth_time: caller.authTime ?? null,
    });
  }
  if (p === '/api/account' && m === 'PATCH') {
    const b = await json(req);
    const patch: { name?: string | null; locale?: Lang; communication_locale?: Lang | null } = {};
    const support = d.i18nSupport ?? SUPPORT_OFF;
    if (b.name !== undefined) {
      const n = typeof b.name === 'string' ? b.name.trim() : null;
      if (n === null || n.length > 80) throw new HttpError(400, 'invalid_name');
      patch.name = n || null;
    }
    // profile language = the "saved authenticated preference" of the four-language contract: allowlist ar|en|fr|es after normalisation, fr and es only when their flag is ON
    if (b.locale !== undefined) {
      const l = parseProfileLanguage(b.locale, support);
      if (!l.ok) throw new HttpError(400, l.code, { allowed: l.allowed });
      patch.locale = l.locale;
    }
    // the language for messages is chosen on its own; null (or an empty value) means "same as the UI language"
    if (b.communication_locale !== undefined) {
      if (b.communication_locale === null || b.communication_locale === '') patch.communication_locale = null;
      else {
        const l = parseCommunicationLanguage(b.communication_locale, support);
        if (!l.ok) throw new HttpError(400, l.code, { allowed: l.allowed });
        patch.communication_locale = l.locale;
      }
    }
    if (!Object.keys(patch).length) throw new HttpError(400, 'nothing_to_update');
    const a = await d.accounts.updateProfile(caller.sub, patch);
    if (!a) throw new HttpError(404, 'not_found');
    await d.audit.record('account.profile.updated', a.sub, { fields: Object.keys(patch) });
    return ok(200, { sub: a.sub, name: a.name, ...profileLanguageView(a.locale, a.communication_locale, clientAcceptsWidened(req.headers[I18N_CLIENT_HEADER])) });
  }
  // ---------------- e-mail verification (optional; email and email_verified claims) ----------------
  if (p === '/api/email' && m === 'GET') return ok(200, await svc.email.state(caller.sub));
  if (p === '/api/email' && m === 'POST') {
    const a = await account(d, caller);
    return ok(200, await svc.email.start(caller.sub, (await json(req)).email, messageLocale(a)));
  }
  if (p === '/api/email/verify' && m === 'POST') return ok(200, await svc.email.verify(caller.sub, (await json(req)).code));
  if (p === '/api/email' && m === 'DELETE') { await svc.email.remove(caller.sub); return ok(200, { status: 'removed' }); }
  if (p === '/api/meta' && m === 'GET') {
    const g = d.cfg.guardianship; const su = d.cfg.stepUp;
    return ok(200, {
      passkeys_enabled: d.passkeysEnabled,
      phone_change: !!d.phoneChangeEnabled,
      alt_factors: { passkey_signin: !!d.passkeySigninEnabled, stepup_passkey: !!d.stepUpAltFactorsEnabled, totp_first_factor: !!d.totpFirstFactorEnabled },
      i18n: { selectable: selectableLangs(d.i18nSupport ?? SUPPORT_OFF), messaging: [...LANGS].filter((l) => (d.i18nSupport ?? SUPPORT_OFF)[l]?.messaging === true), contract: '1.91.0' },
      guardian: { age_of_majority: g.ageOfMajority, default_market: g.defaultMarket, evidence_types: g.evidenceTypes, relationships: ['parent', 'legal_guardian', 'grandparent', 'other_relative'], act_scopes: g.actScopes, max_dependants: g.maxDependantsPerGuardian, act_as_ttl_seconds: g.scopedTokenSeconds },
      orgs: { role_hints: d.cfg.orgs.roleHints, product_role_hints: d.cfg.orgs.productRoleHints ?? {}, product_ref_keys: d.cfg.orgs.productRefKeys, editions: d.cfg.orgs.editions, default_edition: d.cfg.orgs.defaultEdition, invitation_ttl_days: d.cfg.orgs.invitationTtlDays },
      step_up: { freshness_seconds: su.freshnessSeconds, sensitive_actions: su.sensitiveActions, acr_mfa: su.acr.mfa },
      mfa_required_roles: d.cfg.mfaPolicy.requiredForRoles,
      mfa_policy_enabled: (await svc.mfaPolicy.current()).policy.enabled,
    });
  }
  if (p === '/api/security/events' && m === 'GET') {
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 20) || 20, 1), 100);
    const r = await d.pool.query(`SELECT seq, at, type, data FROM audit_events WHERE sub=$1 AND type = ANY($2) ORDER BY seq DESC LIMIT $3`, [caller.sub, SECURITY_EVENT_TYPES, limit]);
    return ok(200, { events: r.rows.map((e) => ({ id: Number(e.seq), at: e.at, type: e.type, data: pickEventData(e.data) })) });
  }

  // ---------------- KA-06 guardian links ----------------
  if (p === '/api/dependants' && m === 'GET') return ok(200, { dependants: await svc.guardian.list(caller.sub) });
  if (p === '/api/dependants' && m === 'POST') {
    const r = await svc.guardian.createDependant(await account(d, caller), await json(req));
    return ok(201, { dependant_sub: r.dependant.sub, link_id: r.link.id, status: r.link.status, expires_at: r.link.expires_at, age_of_majority: svc.guardian.ageOfMajority(r.dependant.market) });
  }
  if (s[0] === 'api' && s[1] === 'dependants' && s[2] && s[3] === 'co-guardians' && m === 'POST') {
    const l = await svc.guardian.inviteCoGuardian(await account(d, caller), s[2], await json(req));
    return ok(201, { link_id: l.id, status: l.status, expires_at: l.expires_at });
  }
  if (s[0] === 'api' && s[1] === 'dependants' && s[2] && s.length === 3 && m === 'DELETE') {
    const l = await svc.guardian.revoke(caller.sub, s[2]);
    return ok(200, { link_id: l.id, status: 'revoked' });
  }
  if (s[0] === 'api' && s[1] === 'guardian-links' && s[2] && s[3] === 'accept' && m === 'POST') {
    const l = await svc.guardian.accept(await account(d, caller), s[2]);
    return ok(200, { link_id: l.id, status: l.status });
  }
  if (s[0] === 'api' && s[1] === 'guardian-links' && s[2] && s[3] === 'decline' && m === 'POST') {
    const l = await svc.guardian.decline(await account(d, caller), s[2]);
    return ok(200, { link_id: l.id, status: l.status });
  }
  if (p === '/api/guardian/act-as' && m === 'POST') {
    const b = await json(req);
    if (typeof b.dependant_sub !== 'string') throw new HttpError(400, 'dependant_sub_required');
    const t = await svc.guardian.actAs({ sub: caller.sub, sid: caller.sid, clientId: caller.clientId, acr: caller.acr, amr: caller.amr }, b.dependant_sub, b.scope);
    return ok(200, { ...t, token_type: 'Bearer' });
  }

  // ---------------- self-service change of the sign-in phone number (flag account.phone_change) ----------------
  if (p === '/api/phone-changes' && m === 'POST') {
    if (!d.phoneChangeEnabled) throw new HttpError(404, 'feature_disabled', { key: 'account.phone_change' });
    const a = await account(d, caller);
    const gate = await phoneChangeAssurance(d, caller, a);
    const r = await svc.phoneChange.start(a, await json(req), clientIp(req, d.trustProxy), gate);
    return ok(201, { change_id: r.id, status: r.status, expires_in: r.expires_in, current_code_required: r.current_code_required, next: 'POST /api/phone-changes/:id/verify with the code sent to the new number' });
  }
  if (s[0] === 'api' && s[1] === 'phone-changes' && s[2] && s[3] === 'verify' && m === 'POST') {
    if (!d.phoneChangeEnabled) throw new HttpError(404, 'feature_disabled', { key: 'account.phone_change' });
    const a = await account(d, caller);
    const gate = await phoneChangeAssurance(d, caller, a); // checked again: the step-up must still be fresh when the number actually moves
    const r = await svc.phoneChange.verify(a, s[2], await json(req), gate, caller.sessionUid);
    return ok(200, { status: 'applied', sub: r.sub, phone_masked: r.phone_masked, other_sessions_revoked: true });
  }
  if (s[0] === 'api' && s[1] === 'phone-changes' && s[2] && s.length === 3 && m === 'DELETE') {
    if (!d.phoneChangeEnabled) throw new HttpError(404, 'feature_disabled', { key: 'account.phone_change' });
    await svc.phoneChange.cancel(await account(d, caller), s[2]);
    return ok(200, { status: 'cancelled' });
  }

  // ---------------- KA-08 account linking (user side) ----------------
  if (p === '/api/links' && m === 'POST') {
    const r = await svc.linking.request(await account(d, caller), await json(req), clientIp(req, d.trustProxy));
    return ok(201, { link_id: r.id, status: r.status, next: 'POST /api/links/:id/verify with the code sent to the other number' });
  }
  if (p === '/api/links' && m === 'GET') return ok(200, { links: await svc.linking.listFor(caller.sub) });
  if (s[0] === 'api' && s[1] === 'links' && s[2] && s[3] === 'verify' && m === 'POST') {
    const l = await svc.linking.verify(await account(d, caller), s[2], (await json(req)).code);
    return ok(200, { ...svc.linking.view(l), note: 'Awaiting operator review. Accounts are never merged automatically.' });
  }
  if (s[0] === 'api' && s[1] === 'links' && s[2] && s.length === 3 && m === 'DELETE') { await svc.linking.cancel(await account(d, caller), s[2]); return ok(200, { status: 'cancelled' }); }

  // ---------------- KA-08 operator review (ops role + MFA step-up) ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'links') {
    const reviewer = await opsReviewer(d, caller);
    if (s.length === 3 && m === 'GET') return ok(200, { links: await svc.linking.queue(url.searchParams.get('status') ?? 'pending_review') });
    if (s.length === 4 && m === 'GET') return ok(200, svc.linking.view(await svc.linking.get(s[3])));
    if (s.length === 5 && m === 'POST') {
      const b = await json(req);
      if (s[4] === 'approve') return ok(200, svc.linking.view(await svc.linking.approve(reviewer, s[3], b.resolution, b.note)));
      if (s[4] === 'reject') return ok(200, svc.linking.view(await svc.linking.reject(reviewer, s[3], b.note)));
      if (s[4] === 'reverse') return ok(200, svc.linking.view(await svc.linking.reverse(reviewer, s[3], b.note)));
    }
  }

  // ---------------- configurable MFA policy (ops_admin / super_admin + fresh MFA step-up; maker-checker; audited) ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'mfa-policy') {
    const actor = await opsReviewer(d, caller);
    const mp = svc.mfaPolicy;
    if (s.length === 3 && m === 'GET') {
      const cur = await mp.current();
      const changes = await mp.list(30);
      const names = cur.updated_by ? (await d.pool.query(`SELECT name FROM accounts WHERE sub = $1`, [cur.updated_by])).rows[0]?.name ?? null : null;
      const cfgm = d.cfg.mfaPolicy as { requiredForRoles: string[] };
      return ok(200, {
        policy: cur.policy, version: cur.version, updated_by: cur.updated_by, updated_by_name: names, updated_at: cur.updated_at,
        impact: await mp.impact(cur.policy),
        pending: await Promise.all(changes.filter((c) => c.status === 'pending').map(async (c) => ({ ...c, impact: await mp.impact(c.policy) }))),
        changes: changes.filter((c) => c.status !== 'pending'),
        options: { roles: mp.assignableRoles(), org_types: [...ORG_TYPES], product_role_hints: d.cfg.orgs.productRoleHints ?? {}, orgs: await mp.orgOptions(), baseline_roles: cfgm.requiredForRoles },
        me: { sub: actor.sub, can_apply_directly: actor.roles.includes('super_admin') },
      });
    }
    if (s.length === 4 && s[3] === 'preview' && m === 'POST') {
      const policy = await mp.validate((await json(req)).policy);
      return ok(200, { policy, impact: await mp.impact(policy) });
    }
    if (s.length === 4 && s[3] === 'changes' && m === 'POST') return ok(201, await mp.propose(actor, await json(req)));
    if (s.length === 6 && s[3] === 'changes' && m === 'POST') {
      const b = await json(req);
      if (s[5] === 'approve') return ok(200, await mp.approve(actor, s[4]!, b.note));
      if (s[5] === 'reject') return ok(200, await mp.reject(actor, s[4]!, b.note));
      if (s[5] === 'withdraw') return ok(200, await mp.withdraw(actor, s[4]!));
    }
    throw new HttpError(404, 'not_found');
  }

  // ---------------- sign-in limits (one-time-code numbers; ops_admin / super_admin + fresh MFA step-up; maker-checker; audited; hard ranges in code) ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'signin-limits') {
    const actor = await opsReviewer(d, caller);
    const sl = svc.signinLimits;
    if (s.length === 3 && m === 'GET') {
      const v = await sl.view();
      const changes = await sl.list(30);
      return ok(200, {
        ...v, updated_by_name: v.updated_by ? (await d.pool.query(`SELECT name FROM accounts WHERE sub = $1`, [v.updated_by])).rows[0]?.name ?? null : null,
        pending: changes.filter((c) => c.status === 'pending'), changes: changes.filter((c) => c.status !== 'pending'),
        me: { sub: actor.sub, can_apply_directly: actor.roles.includes('super_admin') },
      });
    }
    if (s.length === 4 && s[3] === 'changes' && m === 'POST') return ok(201, await sl.propose(actor, await json(req)));
    if (s.length === 6 && s[3] === 'changes' && m === 'POST') {
      const b = await json(req);
      if (s[5] === 'approve') return ok(200, await sl.approve(actor, s[4]!, b.note));
      if (s[5] === 'reject') return ok(200, await sl.reject(actor, s[4]!, b.note));
      if (s[5] === 'withdraw') return ok(200, await sl.withdraw(actor, s[4]!));
    }
    throw new HttpError(404, 'not_found');
  }

  // ---------------- Kiorly-only roles (kiorly_ops, kiorly_admin): granted and revoked by a super_admin only, audited, separate accounts (ADR-062) ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'kiorly-roles') {
    const actor = await opsReviewer(d, caller);
    if (!actor.roles.includes('super_admin')) throw new HttpError(403, 'super_admin_required');
    const kr = new KiorlyRoles(d.ctx);
    if (s.length === 3 && m === 'GET') return ok(200, { ...(await kr.list()), roles: KIORLY_ROLES, me: { sub: actor.sub } });
    if (s.length === 3 && m === 'POST') return ok(201, await kr.grant(actor, await json(req)));
    if (s.length === 5 && s[4] === 'revoke' && m === 'POST') return ok(200, await kr.revoke(actor, s[3]!, await json(req)));
    throw new HttpError(404, 'not_found');
  }

  // ---------------- Control Center seats: transferable admin.* work e-mails; platform_owner / super_admin only ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'control-center-seats') {
    const actor = await platformOwnerReviewer(d, caller);
    const seats = new ControlCenterSeats(d.ctx);
    if (s.length === 3 && m === 'GET') return ok(200, { ...(await seats.list()), catalog: SEAT_CATALOG, me: { sub: actor.sub } });
    if (s.length === 4 && s[3] === 'reassign' && m === 'POST') return ok(200, await seats.reassign(actor, await json(req)));
    if (s.length === 4 && s[3] === 'offboard' && m === 'POST') return ok(200, await seats.offboard(actor, await json(req)));
    throw new HttpError(404, 'not_found');
  }

  // ---------------- FINAL-GAP-04: Passport authoritative structured workforce assignments (read) ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'workforce-assignments') {
    const actor = await platformOwnerReviewer(d, caller);
    const { WorkforceAssignments, computeWorkforceAssignmentsDigest, reconcileProjectionAgainstPassport } = await import('./workforce-assignments.js');
    const store = new WorkforceAssignments(d.ctx);
    if (s.length === 3 && m === 'GET') {
      const sub = String(url.searchParams.get('passportSub') ?? '').trim();
      if (!sub) throw new HttpError(400, 'PASSPORT_SUB_REQUIRED', { detail: 'passportSub is required' });
      const rows = await store.listActive(sub);
      await d.audit.record('workforce.assignment.listed', actor.sub, { passportSub: sub, count: rows.length });
      return ok(200, {
        authority: 'PASSPORT',
        projection: false,
        passportSub: sub,
        digest: computeWorkforceAssignmentsDigest(rows),
        assignments: rows,
        me: { sub: actor.sub },
      });
    }
    if (s.length === 4 && s[3] === 'reconcile' && m === 'POST') {
      // Security-sensitive: refuse when local projection expands beyond Passport or Passport is unavailable.
      const body = await json(req);
      const passportSub = String(body.passportSub ?? '').trim();
      if (!passportSub) throw new HttpError(400, 'PASSPORT_SUB_REQUIRED');
      const passportAvailable = body.passportAvailable !== false;
      const projection = Array.isArray(body.projection) ? body.projection : [];
      const passport = passportAvailable ? await store.listActive(passportSub) : [];
      const gate = reconcileProjectionAgainstPassport({
        passportAvailable,
        passport: passport.map((p) => ({ role: p.role, assignmentVersion: p.assignmentVersion, status: p.status })),
        projection: projection.map((p: Record<string, unknown>) => ({
          role: String(p.role ?? ''),
          assignmentVersion: typeof p.assignmentVersion === 'number' ? p.assignmentVersion : 0,
          status: typeof p.status === 'string' ? p.status : 'ACTIVE',
        })),
      });
      await d.audit.record(
        gate.ok ? 'workforce.assignment.reconcile_ok' : 'workforce.assignment.reconcile_denied',
        actor.sub,
        { passportSub, code: gate.ok ? null : gate.code, projectionCount: projection.length, passportCount: passport.length },
      );
      if (!gate.ok) throw new HttpError(409, gate.code, { detail: gate.message });
      return ok(200, { ...gate, passportSub, passportCount: passport.length });
    }
    throw new HttpError(404, 'not_found');
  }

  // ---------------- Control Center migration apply (R-17 + CC-SUP-001): trusted server-side approval record; Passport SoR ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'control-center-migration') {
    const actor = await platformOwnerReviewer(d, caller);
    const mig = new ControlCenterMigration(d.ctx);
    if (s.length === 4 && s[3] === 'approvals' && m === 'GET') {
      const dep = d.ctx.deployment;
      return ok(200, { approvals: await mig.list(), policy: MIGRATION_APPROVAL_POLICY, deployment: { environment: dep.environment, identityRealm: dep.identityRealm }, me: { sub: actor.sub } });
    }
    if (s.length === 4 && s[3] === 'approvals' && m === 'POST') return ok(201, await mig.requestApproval(actor, await json(req)));
    if (s.length === 5 && s[3] === 'approvals' && m === 'GET') return ok(200, await mig.get(s[4]!));
    if (s.length === 6 && s[3] === 'approvals' && s[5] === 'approve' && m === 'POST') return ok(200, await mig.approve(actor, s[4]!, await json(req)));
    if (s.length === 6 && s[3] === 'approvals' && s[5] === 'revoke' && m === 'POST') return ok(200, await mig.revoke(actor, s[4]!, await json(req)));
    if (s.length === 4 && s[3] === 'apply' && m === 'POST') return ok(200, await mig.apply(actor, await json(req)));
    throw new HttpError(404, 'not_found');
  }

  // ---------------- E48 audit integrity (engines auditChain) and E50 SLO (engines requestStats + slo): ops_admin / super_admin + fresh MFA step-up ----------------
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'audit') {
    const actor = await opsReviewer(d, caller);
    if (s.length === 4 && s[3] === 'integrity' && m === 'GET') return ok(200, await d.audit.integrity());
    if (s.length === 4 && s[3] === 'seal' && m === 'POST') {
      const r = await d.audit.seal();
      await d.audit.record('audit.seal.requested', actor.sub, { sealed: r.sealed, ...(r.sealed ? { seq: r.seq } : { reason: r.reason }) });
      return ok(r.sealed || r.reason === 'NOTHING_TO_SEAL' ? 200 : 409, r);
    }
    throw new HttpError(404, 'not_found');
  }
  if (s[0] === 'api' && s[1] === 'ops' && s[2] === 'slo') {
    await opsReviewer(d, caller);
    if (s.length === 3 && m === 'GET') {
      const now = Date.now();
      const hour = requestStats.availabilityCounts(d.stats, 60, now);
      return ok(200, {
        ...requestStats.availabilityReport(d.stats, PASSPORT_SLO, now),
        budgetRemaining: slo.remainingBudget({ ...PASSPORT_SLO, windowDays: 30 }, hour), sli: slo.sli(hour),
        routes: d.stats.routeKeys().slice(0, 100).map((route) => ({ route, ...d.stats.summary((k) => k === route, 60, now) })),
      });
    }
    throw new HttpError(404, 'not_found');
  }

  // ---------------- KA-09 organisations & memberships ----------------
  if (p === '/api/orgs' && m === 'POST') return ok(201, await svc.orgs.create(await account(d, caller), await json(req)));
  if (p === '/api/workspaces' && m === 'GET') return ok(200, { workspaces: await svc.orgs.workspaces(caller.sub) });
  if (p === '/api/workspaces/select' && m === 'POST') return ok(201, await svc.orgs.selectWorkspace(caller.sub, (await json(req)).workspace_id));
  if (p === '/api/workspaces/context' && m === 'GET') return ok(200, await svc.orgs.workspaceContext(caller.sub, url.searchParams.get('context_id') ?? ''));
  if (p === '/api/orgs' && m === 'GET') return ok(200, { memberships: await svc.orgs.mine(caller.sub) });
  if (p === '/api/invitations' && m === 'GET') return ok(200, { invitations: await svc.orgs.pendingFor(await account(d, caller)) });
  if (s[0] === 'api' && s[1] === 'invitations' && s[2] && s[3] === 'accept' && m === 'POST') return ok(200, await svc.orgs.acceptById(await account(d, caller), s[2]));
  if (s[0] === 'api' && s[1] === 'invitations' && s[2] && s[3] === 'decline' && m === 'POST') { await svc.orgs.decline(await account(d, caller), s[2]); return ok(200, { status: 'declined' }); }
  if (p === '/api/invitations/accept' && m === 'POST') return ok(200, await svc.orgs.accept(await account(d, caller), (await json(req)).token));
  if (s[0] === 'api' && s[1] === 'orgs' && s[2]) {
    if (s[3] === 'members' && s.length === 4 && m === 'GET') return ok(200, { members: await svc.orgs.members(s[2], caller.sub) });
    if (s[3] === 'invitations' && s.length === 4 && m === 'GET') return ok(200, { invitations: await svc.orgs.sentInvitations(s[2], caller.sub) });
    if (s[3] === 'invitations' && s.length === 4 && m === 'POST') return ok(201, await svc.orgs.invite(await account(d, caller), s[2], await json(req)));
    if (s[3] === 'invitations' && s[4] && m === 'DELETE') { await svc.orgs.revokeInvitation(await account(d, caller), s[2], s[4]); return ok(200, { status: 'revoked' }); }
    // KA-11 SCIM: per-organisation bearer tokens, managed by owner/admin (the token itself is shown once)
    if (s[3] === 'scim-tokens' && s.length === 4 && m === 'GET') { await svc.orgs.assertManager(s[2], caller.sub); return ok(200, { tokens: await svc.scim.listTokens(s[2]) }); }
    if (s[3] === 'scim-tokens' && s.length === 4 && m === 'POST') { await svc.orgs.assertManager(s[2], caller.sub); return ok(201, { ...(await svc.scim.createToken(s[2], await account(d, caller), (await json(req)).label)), scim_base_url: `${d.issuer}/scim/v2` }); }
    if (s[3] === 'scim-tokens' && s[4] && m === 'DELETE') { await svc.orgs.assertManager(s[2], caller.sub); await svc.scim.revokeToken(s[2], await account(d, caller), s[4]); return ok(200, { status: 'revoked' }); }
    if (s[3] === 'members' && s[4] && m === 'PATCH') { await svc.orgs.changeRole(await account(d, caller), s[2], s[4], (await json(req)).role_hint); return ok(200, { status: 'updated' }); }
    if (s[3] === 'members' && s[4] && m === 'DELETE') { await svc.orgs.remove(await account(d, caller), s[2], s[4]); return ok(200, { status: 'removed' }); }
  }

  // ---------------- KA-10 TOTP + step-up ----------------
  if (p === '/api/totp' && m === 'GET') return ok(200, { enrolled: await svc.totp.isEnrolled(caller.sub), required: (await svc.mfaPolicy.requirement(await account(d, caller))).required, ...(d.totpFirstFactorEnabled && d.totpFirst ? { first_factor: { available: true, enabled: await d.totpFirst.isEnabled(caller.sub) } } : {}) });
  // TOTP as a first factor (flag account.totp_first_factor): the person switches it on for themselves, only after a FRESH strong factor (step-up) and never for a required-MFA account; off needs fresh sign-in of any kind.
  if (p === '/api/totp/first-factor' && m === 'PUT') {
    if (!d.totpFirstFactorEnabled || !d.totpFirst) throw new HttpError(404, 'feature_disabled', { key: 'account.totp_first_factor' });
    const a = await account(d, caller);
    const enabled = (await json(req)).enabled === true;
    if (enabled) {
      if ((await svc.mfaPolicy.requirement(a)).required) throw new HttpError(409, 'not_available_for_required_mfa');
      if (!(await svc.totp.isEnrolled(a.sub))) throw new HttpError(409, 'not_enrolled');
      const ch = stepUpChallenge(d, caller);
      if (ch) throw ch;
    } else if (!freshAuthentication(caller, d.cfg.stepUp.freshnessSeconds, d.now())) throw new HttpError(403, 'fresh_auth_required', { max_age: d.cfg.stepUp.freshnessSeconds });
    if (!(await d.totpFirst.setEnabled(a.sub, enabled))) throw new HttpError(404, 'not_enrolled');
    await d.audit.record(enabled ? 'totp.first_factor.enabled' : 'totp.first_factor.disabled', a.sub, {});
    await d.passkeyNotices.notify(a.sub, enabled ? 'totp_first_factor_enabled' : 'totp_first_factor_disabled', 'totp');
    return ok(200, { first_factor: { enabled } });
  }
  if (p === '/api/totp/enroll' && m === 'POST') {
    const e = await svc.totp.enrolStart(await account(d, caller));
    if (!e) throw new HttpError(409, 'already_enrolled');
    return ok(200, { secret: e.secret, otpauth_uri: e.uri, qr_svg: qrSvg(e.uri), next: 'POST /api/totp/confirm with a code' });
  }
  if (p === '/api/totp/confirm' && m === 'POST') {
    const r = await svc.totp.verify(caller.sub, String((await json(req)).code ?? ''), { confirm: true });
    if (!r.ok) throw new HttpError(r.reason === 'locked' ? 429 : 400, `totp_${r.reason}`);
    await d.audit.record('totp.enrolled', caller.sub);
    return ok(200, { enrolled: true });
  }
  if (p === '/api/totp' && m === 'DELETE') {
    const a = await account(d, caller);
    if ((await svc.mfaPolicy.requirement(a)).required) throw new HttpError(409, 'totp_required_for_role');
    const ch = stepUpChallenge(d, caller);
    if (ch) throw ch;
    if (!(await svc.totp.disable(a.sub))) throw new HttpError(404, 'not_enrolled');
    await d.audit.record('totp.disabled', a.sub);
    return ok(200, { enrolled: false });
  }
  if (p === '/api/step-up/policy' && m === 'GET') {
    const action = url.searchParams.get('action') ?? '';
    const su = d.cfg.stepUp;
    const required = su.sensitiveActions.includes(action);
    const ch = required ? stepUpChallenge(d, caller) : undefined;
    return ok(200, { action, step_up_required: required, satisfied: required ? !ch : true, acr_values: su.acr.mfa, max_age: su.freshnessSeconds, sensitive_actions: su.sensitiveActions });
  }
  if (p === '/api/step-up/passkey/options' && m === 'POST') {
    if (!d.stepUpAltFactorsEnabled) throw new HttpError(404, 'feature_disabled', { key: 'account.stepup_alt_factors' });
    return ok(200, await d.passkeys.loginOptions(`stepup:${caller.sub}`, caller.sub));
  }
  if (p === '/api/step-up' && m === 'POST') {
    const b = await json(req);
    const a = await account(d, caller);
    let method: 'totp' | 'passkey';
    let extra: string[];
    if (b.method === 'totp') {
      const r = await svc.totp.verify(a.sub, String(b.code ?? ''));
      if (!r.ok) {
        await d.audit.record('step_up.failed', a.sub, { method: 'totp', reason: r.reason });
        throw new HttpError(r.reason === 'locked' ? 429 : r.reason === 'not_enrolled' ? 409 : 400, `totp_${r.reason}`, r.reason === 'wrong' ? { attempts_left: r.attemptsLeft } : {});
      }
      method = 'totp'; extra = ['totp', 'mfa'];
    } else if (b.method === 'passkey') {
      if (!d.stepUpAltFactorsEnabled) throw new HttpError(404, 'feature_disabled', { key: 'account.stepup_alt_factors' });
      let r;
      try { r = await d.passkeys.loginVerify(`stepup:${a.sub}`, b.response as AuthenticationResponseJSON, a.sub); } catch { r = undefined; }
      if (!r) { await d.audit.record('step_up.failed', a.sub, { method: 'passkey' }); throw new HttpError(400, 'passkey_invalid'); }
      if (!r.userVerified) throw new HttpError(400, 'user_verification_required');
      method = 'passkey'; extra = [r.backedUp ? 'swk' : 'hwk', 'user', 'mfa'];
    } else throw new HttpError(400, 'invalid_method', { allowed: ['totp', 'passkey'] });
    const su = d.cfg.stepUp;
    const base = (caller.amr ?? []).filter((x) => !['mfa', 'totp', 'user', 'hwk', 'swk'].includes(x));
    const amr = [...new Set([...base, ...extra])];
    const { sub: _s, ...ident } = identityClaims(a); void _s;
    const claims: Record<string, unknown> = {
      ...ident, sub: a.sub, client_id: caller.clientId, sid: caller.sid, acr: su.acr.mfa, amr, auth_time: d.now(),
      ...(caller.scope ? { scope: caller.scope } : {}), ...(caller.orgs ? { kx_orgs: caller.orgs } : {}),
    };
    const ttl = Math.min(d.cfg.tokenLifetimes.accessTokenSeconds, su.freshnessSeconds);
    const token = await signAccessToken(d.key, d.issuer, d.audience, claims, ttl, d.now());
    await d.audit.record('step_up.success', a.sub, { method, acr: su.acr.mfa });
    return ok(200, { access_token: token, token_type: 'Bearer', expires_in: ttl, acr: su.acr.mfa, amr });
  }

  // ---------------- KA-11 federation ----------------
  if (s[0] === 'api' && s[1] === 'federation') {
    svc.federation.assertEnabled();
    if (s[2] === 'identities' && s.length === 3 && m === 'GET') return ok(200, { identities: await svc.federation.list(caller.sub), upstreams: svc.federation.available() });
    if (s[2] === 'identities' && s.length === 5 && m === 'DELETE') { await svc.federation.unlink(caller.sub, s[3], decodeURIComponent(s[4])); return ok(200, { status: 'unlinked' }); }
  }
  return false;
}
