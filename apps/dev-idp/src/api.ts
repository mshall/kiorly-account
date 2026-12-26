import type { EmailVerification } from './email.js';
import type { Support } from '@kiorly/locale';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type Provider from 'oidc-provider';
import { decodeJwt, jwtVerify, importJWK, type JWK } from 'jose';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Pool } from './db.js';
import type { Accounts } from './accounts.js';
import { identityClaims } from './accounts.js';
import type { LogoutDelivery, LogoutDispatcher } from './logout.js';
import type { Passkeys } from './passkeys.js';
import type { PasskeyNotices } from './passkey-notices.js';
import { enrolmentGate, freshAuthentication, revocationGate } from './alt-factor-policy.js';
import { isFreshStepUp } from './routes.js';
import type { Audit } from './audit.js';
import type { requestStats } from '@kiorly/engines';
import type { SigningKey } from './keys.js';
import { readBody, send } from './http.js';
import type { IdpConfig } from './config.js';
import type { Guardianship } from './guardian.js';
import type { AccountLinking } from './links.js';
import type { PhoneChange } from './phone-change.js';
import type { Orgs } from './orgs.js';
import type { Totp } from './totp.js';
import type { TotpFirstFactor } from './totp-first-factor.js';
import type { MfaPolicy } from './mfa-policy.js';
import type { SigninLimits } from './signin-limits.js';
import type { Federation } from './federation.js';
import type { Scim } from './scim.js';
import type { Ctx } from './services.js';
import { handleExtended, errorResponse } from './routes.js';
import { handleIdpV1 } from './idp-routes.js';
import type { IdpControlPlane } from './idp-control-plane.js';
import { getAuthRoutingPolicy, type DurableIdpPersistence } from '@kiorly/idp-provider';
import { HttpError } from './services.js';
import { checkingProduct } from './workspace-check.js';
import { authenticateCoexistenceBearer } from './coexistence-auth.js';
import type { KeycloakPhoneOtpBridge } from './keycloak-phone-otp-bridge.js';
import { revokeCoexistenceSid, revokeCoexistenceSubject } from './session-revocation.js';
import { handleActivityApi, isActivityPath, type ActivityApiDeps } from './activity/routes.js';

export interface Services { guardian: Guardianship; linking: AccountLinking; phoneChange: PhoneChange; orgs: Orgs; totp: Totp; mfaPolicy: MfaPolicy; signinLimits: SigninLimits; federation: Federation; scim: Scim; email: EmailVerification }

export interface ApiDeps {
  provider: Provider; pool: Pool; accounts: Accounts; dispatcher: LogoutDispatcher; passkeys: Passkeys; passkeyNotices: PasskeyNotices;
  audit: Audit; key: SigningKey; issuer: string; audience: string; passkeysEnabled: boolean; passkeySigninEnabled?: boolean; stepUpAltFactorsEnabled?: boolean; totpFirstFactorEnabled?: boolean; phoneChangeEnabled?: boolean; totpFirst?: TotpFirstFactor; i18nSupport?: Support;
  suppressedSessions: Set<string>;
  cfg: IdpConfig; svc: Services; ctx: Ctx; trustProxy: boolean; now: () => number;
  stats: requestStats.ApiStats;
  idpPersistence?: DurableIdpPersistence;
  idpControlPlane?: IdpControlPlane;
  /** FINAL-GAP-08: Keycloak phone OTP SPI → Passport bridge (OFF by default). */
  keycloakPhoneOtpBridge?: KeycloakPhoneOtpBridge;
  /** R11-04: signed internal Activity API (HMAC; no end-user bearer). */
  activityApi?: ActivityApiDeps;
}

export interface Caller {
  sub: string; sessionUid?: string; jti: string; sid: string; clientId: string;
  acr?: string; amr?: string[]; authTime?: number; scope?: string; orgs?: unknown;
  /** External coexistence only: true when the token carried no real sid (not session proof). */
  sessionProofAbsent?: boolean;
}

/** Passport-native access tokens: local JWKS + live session/grant (revocation). */
async function authenticatePassportIssued(d: ApiDeps, token: string): Promise<Caller | undefined> {
  try {
    // Operating-mode gate: Passport stand-in is Cognito-shaped. Refuse when Cognito is not routable.
    if (d.idpControlPlane) {
      const mode = await d.idpControlPlane.ensureModeRow();
      const routing = getAuthRoutingPolicy(mode);
      const cognitoOk = routing.primary === 'cognito' || (routing.dualHomedAllowed && routing.secondary === 'cognito');
      if (!cognitoOk) return undefined;
    }
    const pub = await importJWK(d.key.publicJwk as JWK, 'RS256');
    await jwtVerify(token, pub, { issuer: d.issuer, audience: d.audience, algorithms: ['RS256'], currentDate: new Date(d.now() * 1000) });
    // JWT access tokens are not persisted by oidc-provider, so "still valid" = the login session bound to this
    // token's (client_id, sid) still exists. Revoking the session therefore invalidates API access at once.
    const claims = decodeJwt(token) as { jti?: string; sid?: string; client_id?: string; sub?: string; act?: unknown; acr?: string; amr?: string[]; auth_time?: number; scope?: string; kx_orgs?: unknown };
    const { jti, sid, client_id: clientId, sub } = claims;
    if (!jti || !sid || !clientId || !sub) return undefined;
    if (claims.act) return undefined; // guardian acting-as tokens are for products, never for the account self-service API
    const r = await d.pool.query(
      `SELECT uid, payload->'authorizations'->$2->>'grantId' AS grant_id FROM oidc_payloads WHERE model='Session' AND expires_at > now()
         AND payload->>'accountId'=$1 AND payload->'authorizations'->$2->>'sid'=$3`, [sub, clientId, sid]);
    if (!r.rows[0]) return undefined;
    // RFC 6749 section 4.1.2: a replayed authorization code destroys the grant it created (oidc-provider revokes it, refresh tokens go with it); an access token minted
    // from that grant must stop working here too, so the grant has to be alive as well, not only the session.
    const gid = r.rows[0].grant_id as string | null;
    if (gid) {
      const g = await d.pool.query(`SELECT 1 FROM oidc_payloads WHERE model='Grant' AND id=$1 AND (expires_at IS NULL OR expires_at > now())`, [gid]);
      if (!g.rows[0]) return undefined;
    }
    return { sub, sessionUid: r.rows[0].uid as string, jti, sid, clientId, acr: claims.acr, amr: claims.amr, authTime: claims.auth_time, scope: claims.scope, orgs: claims.kx_orgs };
  } catch {
    return undefined;
  }
}

/**
 * Live OIDC bearer acceptance (FINAL-GAP-02):
 * - iss === Passport issuer → Passport session path (Cognito stand-in / Cognito continuation)
 * - otherwise → `verifyCoexistenceToken` (no insecure fallback to another provider on failure)
 */
async function authenticate(d: ApiDeps, req: IncomingMessage): Promise<Caller | undefined> {
  const h = String(req.headers.authorization ?? '');
  const m = h.match(/^Bearer (.+)$/i);
  if (!m) return undefined;
  const token = m[1]!;
  let iss: unknown;
  try {
    iss = decodeJwt(token).iss;
  } catch {
    return undefined;
  }
  if (iss === d.issuer) return authenticatePassportIssued(d, token);
  // External issuer: coexistence verifier only. Do not fall back to Passport JWKS.
  return authenticateCoexistenceBearer(d, token);
}

async function revokeGrant(pool: Pool, grantId?: string): Promise<void> {
  if (!grantId) return;
  await pool.query(`DELETE FROM oidc_payloads WHERE grant_id=$1 OR (model='Grant' AND id=$1)`, [grantId]);
}

export async function revokeSession(d: ApiDeps, sessionUid: string, sub: string): Promise<LogoutDelivery[] | undefined> {
  const session = await d.provider.Session.findByUid(sessionUid);
  if (!session || session.accountId !== sub) return undefined;
  const deliveries: LogoutDelivery[] = [];
  const revokedSids: string[] = [];
  for (const clientId of Object.keys(session.authorizations ?? {})) {
    const sid = session.sidFor(clientId);
    if (sid) revokedSids.push(sid);
    await revokeGrant(d.pool, session.grantIdFor(clientId));
    const r = await d.dispatcher.send(clientId, 'session.revoked', sub, sid);
    if (r) deliveries.push(r);
  }
  d.suppressedSessions.add(sessionUid);
  await session.destroy();
  await d.pool.query(`DELETE FROM session_meta WHERE session_uid=$1`, [sessionUid]);
  // FINAL-R9-01: denylist sids so coexistence bearers cannot outlive Passport revoke.
  for (const sid of revokedSids) {
    await revokeCoexistenceSid(d.pool, sid, 'passport_session_revoked', { canonicalSub: sub });
  }
  await d.audit.record('session.revoked', sub, { session: sessionUid.slice(0, 6), deliveries: deliveries.map((x) => ({ client: x.clientId, ok: x.ok })) });
  return deliveries;
}

export async function revokeAllSessions(d: ApiDeps, sub: string): Promise<void> {
  for (const s of await listSessions(d, sub)) await revokeSession(d, s.session_id, sub);
  // a grant can outlive its browser session (logout elsewhere, session expiry): its refresh tokens must not survive a revoke-all
  const left = await d.pool.query(`SELECT id FROM oidc_payloads WHERE model='Grant' AND payload->>'accountId'=$1`, [sub]);
  for (const g of left.rows) await revokeGrant(d.pool, g.id as string);
}

/**
 * After the sign-in phone number changed: every session and every grant (refresh tokens) of the subject is revoked EXCEPT the session the person is using now.
 * Grants not tied to a live session (refresh-token only) go too.
 */
export async function revokeOtherSessions(d: ApiDeps, sub: string, keepSessionUid: string | undefined): Promise<void> {
  for (const s of await listSessions(d, sub)) if (s.session_id !== keepSessionUid) await revokeSession(d, s.session_id, sub);
  const keep = new Set<string>();
  if (keepSessionUid) {
    const sess = await d.provider.Session.findByUid(keepSessionUid);
    if (sess && sess.accountId === sub) for (const clientId of Object.keys(sess.authorizations ?? {})) { const g = sess.grantIdFor(clientId); if (g) keep.add(g); }
  }
  const left = await d.pool.query(`SELECT id FROM oidc_payloads WHERE model='Grant' AND payload->>'accountId'=$1`, [sub]);
  for (const g of left.rows) if (!keep.has(g.id as string)) await revokeGrant(d.pool, g.id as string);
}

async function listSessions(d: ApiDeps, sub: string, current?: string) {
  const r = await d.pool.query(
    `SELECT p.payload, m.user_agent, m.ip, m.created_at, m.last_seen_at
       FROM oidc_payloads p LEFT JOIN session_meta m ON m.session_uid = p.uid
      WHERE p.model='Session' AND p.payload->>'accountId'=$1 AND p.expires_at > now()
      ORDER BY m.created_at DESC NULLS LAST`, [sub]);
  return r.rows.map((row) => ({
    session_id: row.payload.uid as string,
    current: row.payload.uid === current,
    device: row.user_agent ?? null,
    ip: row.ip ?? null,
    created_at: row.created_at ?? null,
    last_seen_at: row.last_seen_at ?? null,
    clients: Object.keys(row.payload.authorizations ?? {}),
  }));
}

/** Apps (OIDC clients) that currently hold a grant for this account (Passport "Connected apps"). */
export async function listConnectedApps(d: ApiDeps, sub: string) {
  const r = await d.pool.query(`SELECT payload FROM oidc_payloads WHERE model='Grant' AND payload->>'accountId'=$1 AND (expires_at IS NULL OR expires_at > now())`, [sub]);
  const byClient = new Map<string, { scopes: Set<string>; first: number; last: number }>();
  for (const row of r.rows) {
    const g = row.payload as { clientId: string; iat?: number; openid?: { scope?: string }; resources?: Record<string, string> };
    const e = byClient.get(g.clientId) ?? { scopes: new Set<string>(), first: Infinity, last: 0 };
    for (const sc of String(g.openid?.scope ?? '').split(' ')) if (sc) e.scopes.add(sc);
    const iat = g.iat ?? 0; e.first = Math.min(e.first, iat); e.last = Math.max(e.last, iat);
    byClient.set(g.clientId, e);
  }
  return [...byClient].map(([clientId, e]) => ({
    client_id: clientId, name: d.cfg.clients.find((c) => c.clientId === clientId)?.name ?? clientId,
    scopes: [...e.scopes], first_granted_at: e.first ? new Date(e.first * 1000).toISOString() : null, last_granted_at: e.last ? new Date(e.last * 1000).toISOString() : null,
  }));
}

/** Withdraws an app's access: grants (refresh tokens) deleted, back-channel logout sent, the session's authorization for that client removed. */
export async function revokeApp(d: ApiDeps, sub: string, clientId: string): Promise<LogoutDelivery[] | undefined> {
  const grants = await d.pool.query(`SELECT id FROM oidc_payloads WHERE model='Grant' AND payload->>'accountId'=$1 AND payload->>'clientId'=$2`, [sub, clientId]);
  const sessions = await d.pool.query(`SELECT uid, payload FROM oidc_payloads WHERE model='Session' AND payload->>'accountId'=$1 AND payload->'authorizations' ? $2`, [sub, clientId]);
  if (!grants.rowCount && !sessions.rowCount) return undefined;
  const deliveries: LogoutDelivery[] = [];
  for (const g of grants.rows) await revokeGrant(d.pool, g.id as string);
  for (const s of sessions.rows) {
    const sid = s.payload.authorizations?.[clientId]?.sid as string | undefined;
    if (sid) { const x = await d.dispatcher.send(clientId, 'session.revoked', sub, sid); if (x) deliveries.push(x); }
    await d.pool.query(`UPDATE oidc_payloads SET payload = payload #- ARRAY['authorizations', $2::text] WHERE model='Session' AND uid=$1`, [s.uid, clientId]);
  }
  await d.audit.record('app.access.revoked', sub, { client: clientId, deliveries: deliveries.map((x) => ({ client: x.clientId, ok: x.ok })) });
  return deliveries;
}

export async function deleteAccount(d: ApiDeps, sub: string): Promise<{ deliveries: LogoutDelivery[] }> {
  const sessions = await listSessions(d, sub);
  for (const s of sessions) {
    const sess = await d.provider.Session.findByUid(s.session_id);
    if (!sess) continue;
    for (const clientId of Object.keys(sess.authorizations ?? {})) await revokeGrant(d.pool, sess.grantIdFor(clientId));
    d.suppressedSessions.add(s.session_id);
    await sess.destroy();
  }
  await d.pool.query(`DELETE FROM session_meta WHERE sub=$1`, [sub]);
  // any grants not tied to a live session (e.g. refresh-token only)
  await d.pool.query(`DELETE FROM oidc_payloads WHERE payload->>'accountId'=$1`, [sub]);
  await d.pool.query(`DELETE FROM passkeys WHERE sub=$1`, [sub]);
  await d.pool.query(`DELETE FROM totp_credentials WHERE sub=$1`, [sub]);
  await d.pool.query(`DELETE FROM account_contacts WHERE sub=$1`, [sub]);
  await d.pool.query(`DELETE FROM federated_identities WHERE sub=$1`, [sub]);
  await d.pool.query(`UPDATE link_requests SET status='cancelled' WHERE (primary_sub=$1 OR secondary_sub=$1) AND status IN ('pending_verification','pending_review')`, [sub]);
  await d.svc.guardian.endAllFor(sub);
  await d.svc.orgs.endAllFor(sub);
  const deliveries: LogoutDelivery[] = [];
  for (const clientId of d.dispatcher.clientIds) {
    const r = await d.dispatcher.send(clientId, 'subject.deleted', sub);
    if (r) deliveries.push(r);
  }
  await d.accounts.tombstone(sub);
  // FINAL-R9-01: subject-level coexistence denylist + suspend canonical identity/bindings.
  await revokeCoexistenceSubject(d.pool, sub, 'account_deleted');
  if (d.idpPersistence) {
    await d.pool.query(`UPDATE idp_canonical_identities SET status = 'suspended', updated_at = now() WHERE sub = $1`, [sub]);
    const bindings = await d.idpPersistence.registry.listBindings(sub);
    for (const b of bindings) {
      await d.idpPersistence.registry.setBindingStatus(b.issuer, b.subject, 'suspended');
    }
  }
  await d.audit.record('subject.deleted', sub, { deliveries: deliveries.map((x) => ({ client: x.clientId, ok: x.ok })) });
  return { deliveries };
}

export async function handleApi(d: ApiDeps, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const p = url.pathname;
  const method = req.method ?? 'GET';
  // R11-04: signed Activity API (HMAC service attestation; not end-user bearer).
  if (d.activityApi && isActivityPath(p)) {
    if (await handleActivityApi(d.activityApi, req, res, url)) return;
  }
  // FINAL-GAP-08: Keycloak SPI → Passport phone OTP (service key, not end-user bearer). Off unless bridge activated.
  if (d.keycloakPhoneOtpBridge && p.startsWith('/api/v1/idp/keycloak/phone-otp')) {
    if (await d.keycloakPhoneOtpBridge.handle(req, res, p)) return;
  }
  // Product servers, before the person's own token is looked for: they authenticate with their product key.
  if (p === '/api/workspaces/context/check' && method === 'POST') {
    const product = checkingProduct(req);
    if (product === 'off') return send(res, 404, { error: 'not_found' });
    if (!product) return send(res, 401, { error: 'invalid_token' });
    try {
      let b: { sub?: unknown; context_id?: unknown };
      try { b = JSON.parse((await readBody(req)).toString('utf8') || '{}') as typeof b; } catch { throw new HttpError(400, 'invalid_json'); }
      return send(res, 200, await d.svc.orgs.productContext(product, String(b?.sub ?? ''), String(b?.context_id ?? '')));
    } catch (e) {
      return errorResponse(res, e);
    }
  }
  const caller = await authenticate(d, req);
  if (!caller) return send(res, 401, { error: 'invalid_token' }, { 'www-authenticate': 'Bearer error="invalid_token"' });
  try {
    if (await handleIdpV1(d, caller, req, res, url)) return;
    if (await handleExtended(d, caller, req, res, url)) return;
  } catch (e) {
    return errorResponse(res, e);
  }

  if (p === '/api/sessions' && method === 'GET') return send(res, 200, { sessions: await listSessions(d, caller.sub, caller.sessionUid) });

  if (p === '/api/sessions' && method === 'DELETE') { // revoke all OTHER sessions
    const out: Record<string, LogoutDelivery[]> = {};
    for (const s of await listSessions(d, caller.sub, caller.sessionUid)) {
      if (s.current) continue;
      const r = await revokeSession(d, s.session_id, caller.sub);
      if (r) out[s.session_id] = r;
    }
    return send(res, 200, { revoked: Object.keys(out), deliveries: out });
  }
  const sm = p.match(/^\/api\/sessions\/([^/]+)$/);
  if (sm && method === 'DELETE') {
    const r = await revokeSession(d, sm[1], caller.sub);
    if (!r) return send(res, 404, { error: 'session_not_found' });
    return send(res, 200, { revoked: sm[1], deliveries: r });
  }

  if (p === '/api/connected-apps' && method === 'GET') return send(res, 200, { apps: await listConnectedApps(d, caller.sub) });
  const ca = p.match(/^\/api\/connected-apps\/([^/]+)$/);
  if (ca && method === 'DELETE') {
    const clientId = decodeURIComponent(ca[1]);
    if (clientId === caller.clientId) return send(res, 409, { error: 'cannot_revoke_current_app', hint: 'sign out instead' });
    const r = await revokeApp(d, caller.sub, clientId);
    if (!r) return send(res, 404, { error: 'app_not_found' });
    return send(res, 200, { revoked: clientId, deliveries: r });
  }

  if (p === '/api/account/export' && method === 'GET') { // KA-07
    const a = await d.accounts.findBySub(caller.sub);
    if (!a) return send(res, 404, { error: 'not_found' });
    return send(res, 200, {
      subject: { ...identityClaims(a), status: a.status },
      sessions: await listSessions(d, caller.sub, caller.sessionUid),
      passkeys: await d.passkeys.list(caller.sub),
      dependants: await d.svc.guardian.list(caller.sub),
      memberships: await d.svc.orgs.mine(caller.sub),
      federated_identities: await d.svc.federation.list(caller.sub),
      linked_contacts: (await d.pool.query(`SELECT type, value, source, created_at FROM account_contacts WHERE sub=$1`, [caller.sub])).rows,
      totp_enrolled: await d.svc.totp.isEnrolled(caller.sub),
      note: 'Identity data only. Clinical data is never held by Kiorly Passport (ADR-013).',
    });
  }
  if (p === '/api/account' && method === 'DELETE') { // KA-07
    const r = await deleteAccount(d, caller.sub);
    return send(res, 202, { status: 'deleted', event: 'subject.deleted', deliveries: r.deliveries });
  }

  if (p.startsWith('/api/passkeys')) {
    if (!d.passkeysEnabled) return send(res, 404, { error: 'feature_disabled', key: 'account.passkeys' });
    const a = await d.accounts.findBySub(caller.sub);
    if (!a) return send(res, 404, { error: 'not_found' });
    if (p === '/api/passkeys' && method === 'GET') return send(res, 200, { passkeys: await d.passkeys.list(a.sub) });
    const su = d.cfg.stepUp; const nowS = d.now();
    const freshAuth = freshAuthentication(caller, su.freshnessSeconds, nowS);
    const pk = p.match(/^\/api\/passkeys\/([^/]+)$/);
    if (pk && method === 'DELETE') {
      // Revoking needs a fresh sign-in of any kind (a lost device must be revocable with a code); the revoked passkey can never assert again.
      if (revocationGate({ freshAuth }) !== 'ok') return send(res, 403, { error: 'fresh_auth_required', max_age: su.freshnessSeconds });
      const id = decodeURIComponent(pk[1]);
      if (!(await d.passkeys.revoke(a.sub, id, 'user_revoked'))) return send(res, 404, { error: 'passkey_not_found' });
      await d.audit.record('passkey.removed', a.sub, { credential: id.slice(0, 8), by: 'user' });
      await d.passkeyNotices.notify(a.sub, 'passkey_removed', id);
      return send(res, 200, { removed: true });
    }
    // Adding a factor: a fresh sign-in when the person has no second factor yet, a fresh step-up (their existing factor) when they have one.
    const enrolOk = async (): Promise<boolean> => {
      const hasSecondFactor = (await d.passkeys.activeCount(a.sub)) > 0 || (await d.svc.totp.isEnrolled(a.sub));
      const v = enrolmentGate({ hasSecondFactor, freshAuth, freshStepUp: isFreshStepUp(caller, su, nowS) });
      if (v === 'ok') return true;
      send(res, 403, v === 'step_up_required' ? { error: 'step_up_required', acr_values: su.acr.mfa, max_age: su.freshnessSeconds } : { error: 'fresh_auth_required', max_age: su.freshnessSeconds });
      return false;
    };
    if (p === '/api/passkeys/register/options' && method === 'POST') {
      if (!(await enrolOk())) return;
      return send(res, 200, await d.passkeys.options(a, `sub:${a.sub}`));
    }
    if (p === '/api/passkeys/register/verify' && method === 'POST') {
      if (!(await enrolOk())) return;
      try {
        const body = JSON.parse((await readBody(req)).toString('utf8')) as RegistrationResponseJSON;
        const ok = await d.passkeys.verify(a, `sub:${a.sub}`, body);
        if (ok) {
          await d.audit.record('passkey.registered', a.sub, { credential: String(body.id).slice(0, 8), via: 'api' });
          await d.passkeyNotices.notify(a.sub, 'passkey_added', String(body.id));
        }
        return send(res, ok ? 200 : 400, { verified: ok });
      } catch {
        return send(res, 400, { verified: false });
      }
    }
  }
  return send(res, 404, { error: 'not_found' });
}
