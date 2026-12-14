import type { Account } from './accounts.js';
import { HttpError, type Ctx } from './services.js';
import { normalisePhone } from './kiorly-roles.js';

/**
 * Control Center seats (founder 12 Dec 2026; R-06 per-seat countries 13 Dec 2026).
 *
 * Work emails (`admin.*@kiorly.com`) are **job seats**, not personal identities forever.
 * A seat’s Passport roles may be reassigned when the person leaves: strip roles from the
 * previous holder, grant to the replacement, end both sessions, clear the previous holder’s
 * TOTP so the seat’s MFA factor does not travel with them.
 *
 * MFA: every seat role is in `mfaPolicy.requiredForRoles`. First sign-in without an
 * authenticator walks through **mandatory** TOTP enrolment (not skippable).
 *
 * Countries (optional on each seat): ISO codes authorized for that seat alone. Default **EG only**.
 * Do **not** invent SA/AE (or other) seat assignments without founder approval. Governance
 * (`platform_owner` / `super_admin`) uses `['*']` so Marketplace may expand to deployment-supported
 * markets — that is not a second-market seat row.
 */
export const DEFAULT_SEAT_COUNTRIES = ['EG'] as const;
export const GOVERNANCE_SEAT_COUNTRIES = ['*'] as const;
export const SCOPE_WILDCARD = '*' as const;

export type SeatProductScope = 'global' | 'marketplace' | 'business';

export interface SeatDefinition {
  seatEmail: string;
  roles: readonly string[];
  label: string;
  /** ISO countries for this seat (or `['*']` for governance). Omitted ⇒ EG only. */
  countries?: readonly string[];
}

/**
 * Claim shape expected by Marketplace `parseRoleAssignmentClaims` / `scoped-role-assignments.ts`.
 * FINAL-GAP-04: durable Passport SoR may attach id / permissionRefs / org-facility dims /
 * effectivity / approvalRef / assignmentVersion. Flat-role catalog minting is bootstrap only.
 */
export interface RoleAssignmentClaim {
  role: string;
  productScope: SeatProductScope | typeof SCOPE_WILDCARD;
  countries: string[];
  verticals: string[];
  status: 'ACTIVE' | 'SUPERSEDED' | 'REVOKED' | 'EXPIRED' | 'PENDING';
  id?: string;
  organizations?: string[];
  tenants?: string[];
  facilities?: string[];
  branches?: string[];
  resources?: string[];
  permissionRefs?: string[];
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  approvalRef?: string | null;
  assignmentVersion?: number;
  grantedBy?: string | null;
  source?: string;
}

export const SEAT_CATALOG: ReadonlyArray<SeatDefinition> = [
  { seatEmail: 'shall@kiorly.com', roles: ['platform_owner', 'super_admin'], label: 'Platform owner', countries: GOVERNANCE_SEAT_COUNTRIES },
  { seatEmail: 'admin.marketplace@kiorly.com', roles: ['marketplace_super_admin'], label: 'Marketplace super admin', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business@kiorly.com', roles: ['business_super_admin'], label: 'Business super admin', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.ops@kiorly.com', roles: ['ops_admin'], label: 'Ops admin', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.finance@kiorly.com', roles: ['finance'], label: 'Finance', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.support@kiorly.com', roles: ['support'], label: 'Support', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.growth@kiorly.com', roles: ['growth_admin'], label: 'Growth', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.marketing@kiorly.com', roles: ['marketing'], label: 'Marketing', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.sales@kiorly.com', roles: ['sales'], label: 'Sales', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.legal@kiorly.com', roles: ['legal'], label: 'Legal', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.hr@kiorly.com', roles: ['hr'], label: 'HR', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.pricing@kiorly.com', roles: ['pricing_publisher'], label: 'Pricing publisher', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.ops@kiorly.com', roles: ['kiorly_ops'], label: 'Business ops', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.admin@kiorly.com', roles: ['kiorly_admin'], label: 'Business admin', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.marketing@kiorly.com', roles: ['kiorly_marketing'], label: 'Business marketing', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.sales@kiorly.com', roles: ['kiorly_sales'], label: 'Business sales', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.finance@kiorly.com', roles: ['kiorly_finance'], label: 'Business finance', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.legal@kiorly.com', roles: ['kiorly_legal'], label: 'Business legal', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.hr@kiorly.com', roles: ['kiorly_hr'], label: 'Business HR', countries: DEFAULT_SEAT_COUNTRIES },
  { seatEmail: 'admin.business.support@kiorly.com', roles: ['kiorly_support'], label: 'Business support', countries: DEFAULT_SEAT_COUNTRIES },
];

const ALL_SEAT_ROLES = new Set(SEAT_CATALOG.flatMap((s) => s.roles));

/** Marketplace-family roles that must not share a token with Kiorly-only roles (ADR-062). */
const MARKETPLACE_FAMILY = new Set([
  'ops_admin', 'super_admin', 'platform_owner', 'marketplace_super_admin', 'finance', 'support',
  'growth_admin', 'marketing', 'sales', 'legal', 'hr', 'pricing_publisher',
]);
const BUSINESS_FAMILY = new Set([
  'business_super_admin', 'kiorly_ops', 'kiorly_admin', 'kiorly_marketing', 'kiorly_sales',
  'kiorly_finance', 'kiorly_legal', 'kiorly_hr', 'kiorly_support',
]);
const GOVERNANCE_ROLES = new Set(['platform_owner', 'super_admin']);

export function seatByEmail(email: string): (typeof SEAT_CATALOG)[number] | undefined {
  const e = email.trim().toLowerCase();
  return SEAT_CATALOG.find((s) => s.seatEmail === e);
}

/** Countries authorized for a catalog seat (EG default — never invent SA/AE). */
export function countriesForSeat(seat: SeatDefinition): string[] {
  if (seat.countries?.length) {
    return seat.countries.map((c) => (c === SCOPE_WILDCARD ? SCOPE_WILDCARD : c.trim().toUpperCase())).filter(Boolean);
  }
  return [...DEFAULT_SEAT_COUNTRIES];
}

/** Product workspace for a seat role (mirrors Marketplace INTERNAL_ROLES productScope). */
export function productScopeForSeatRole(role: string): SeatProductScope | typeof SCOPE_WILDCARD {
  if (GOVERNANCE_ROLES.has(role)) return 'global';
  if (BUSINESS_FAMILY.has(role)) return 'business';
  if (MARKETPLACE_FAMILY.has(role)) return 'marketplace';
  return SCOPE_WILDCARD;
}

/**
 * Catalog proposal helper (bootstrap / dry-run only).
 * FINAL-GAP-04: do **not** treat this as the live authorization SoR — durable rows in
 * `workforce_role_assignments` are authoritative. Token minting reads the store via
 * `WorkforceAssignments.claimsForToken`. One atomic tuple per held seat role — never a
 * Cartesian product across seats.
 */
export function roleAssignmentsForRoles(roles: readonly string[]): RoleAssignmentClaim[] | undefined {
  const held = new Set(roles);
  const out: RoleAssignmentClaim[] = [];
  const seen = new Set<string>();
  for (const seat of SEAT_CATALOG) {
    const countries = countriesForSeat(seat);
    for (const role of seat.roles) {
      if (!held.has(role) || seen.has(role)) continue;
      seen.add(role);
      out.push({
        role,
        productScope: productScopeForSeatRole(role),
        countries,
        verticals: [SCOPE_WILDCARD],
        organizations: [SCOPE_WILDCARD],
        tenants: [SCOPE_WILDCARD],
        facilities: [SCOPE_WILDCARD],
        branches: [SCOPE_WILDCARD],
        resources: [SCOPE_WILDCARD],
        permissionRefs: [`role:${role}`, `seat:${productScopeForSeatRole(role)}`],
        status: 'ACTIVE',
        source: 'catalog_proposal',
      });
    }
  }
  return out.length ? out : undefined;
}

/**
 * @deprecated FINAL-GAP-04 — sync catalog mint is bootstrap-only. Prefer
 * `WorkforceAssignments.claimsForToken` + `applyWorkforceAssignmentClaims`.
 * Kept for pure unit tests of catalog shape.
 */
export function applyRoleAssignmentsClaim(
  claims: Record<string, unknown>,
  roles: readonly string[],
): Record<string, unknown> {
  const assignments = roleAssignmentsForRoles(roles);
  if (assignments) claims.kx_role_assignments = assignments;
  else delete claims.kx_role_assignments;
  return claims;
}

/** Pure: roles after removing every seat role in `strip` (empty ⇒ patient). */
export function planStripSeatRoles(current: readonly string[], strip: readonly string[]): string[] {
  const drop = new Set(strip);
  const next = current.filter((r) => !drop.has(r));
  return next.length ? next : ['patient'];
}

/**
 * Pure: roles after assigning seat roles onto a target. Keeps every role the target already holds (another seat is never vacated silently:
 * move or offboard it explicitly) and refuses a marketplace∪business mix.
 */
export function planAssignSeat(current: readonly string[], seatRoles: readonly string[]): { roles: string[] } | { conflicting: string[] } {
  const next = [...new Set([...current.filter((r) => r !== 'patient'), ...seatRoles])];
  const hasM = next.some((r) => MARKETPLACE_FAMILY.has(r));
  const hasB = next.some((r) => BUSINESS_FAMILY.has(r));
  // platform_owner / super_admin are break-glass and may coexist with either family as seat tops;
  // refuse marketplace_super_admin + business_super_admin / kiorly_* without platform_owner.
  const breakGlass = next.includes('platform_owner') || next.includes('super_admin');
  if (hasM && hasB && !breakGlass) {
    return { conflicting: next.filter((r) => MARKETPLACE_FAMILY.has(r) || BUSINESS_FAMILY.has(r)) };
  }
  return { roles: next };
}

/** Pure: the seat work e-mail leaves with the seat (null when the account's e-mail is not a catalog seat e-mail). */
export function seatEmailToClear(email: string | null | undefined, seatEmail?: string): string | null {
  const e = (email ?? '').trim().toLowerCase();
  if (!e) return null;
  if (seatEmail) return e === seatEmail.toLowerCase() ? e : null;
  return seatByEmail(e) ? e : null;
}

/** Pure: roles left after offboarding (every Control Center seat role removed; empty ⇒ patient) and the roles removed. */
export function planOffboard(current: readonly string[]): { roles: string[]; removed: string[] } {
  const removed = current.filter((r) => ALL_SEAT_ROLES.has(r));
  return { roles: planStripSeatRoles(current, removed), removed };
}

const mask = (phone: string | null) => (phone ? `${phone.slice(0, 4)}${'*'.repeat(Math.max(0, phone.length - 7))}${phone.slice(-3)}` : null);

export class ControlCenterSeats {
  constructor(private readonly c: Ctx) {}

  private requireOwner(actor: Account): void {
    if (!(actor.roles.includes('platform_owner') || actor.roles.includes('super_admin'))) {
      throw new HttpError(403, 'platform_owner_required');
    }
  }

  async list(): Promise<{
    seats: Array<{
      seatEmail: string; label: string; roles: string[]; countries: string[];
      holders: Array<{ sub: string; name: string | null; phone: string | null; email: string | null }>;
    }>;
  }> {
    const seats = [];
    for (const seat of SEAT_CATALOG) {
      const holders: Array<{ sub: string; name: string | null; phone: string | null; email: string | null }> = [];
      // any account holding ALL of the seat’s roles counts as a current holder
      const r = await this.c.pool.query(
        `SELECT sub, name, phone, email, roles FROM accounts WHERE status='active' AND roles ?& $1::text[] ORDER BY created_at DESC LIMIT 20`,
        [seat.roles],
      );
      for (const row of r.rows) {
        const roles = row.roles as string[];
        if (seat.roles.every((x) => roles.includes(x))) {
          holders.push({ sub: row.sub, name: row.name, phone: mask(row.phone), email: row.email ?? null });
        }
      }
      seats.push({
        seatEmail: seat.seatEmail, label: seat.label, roles: [...seat.roles],
        countries: countriesForSeat(seat), holders,
      });
    }
    return { seats };
  }

  /**
   * Reassign a seat to another Passport person (by phone or sub).
   * Strips seat roles (+ clears TOTP) from previous holders; grants seat roles to the replacement;
   * ends sessions on both sides. Replacement enrolls MFA on next sign-in if not already enrolled.
   */
  private async target(input: Record<string, unknown>): Promise<Account> {
    let target: Account | undefined;
    if (typeof input.sub === 'string' && input.sub) target = await this.c.accounts.findBySub(input.sub);
    else {
      const phone = normalisePhone(input.phone);
      if (!phone) throw new HttpError(400, 'invalid_target', { detail: 'phone (E.164) or sub required' });
      target = await this.c.accounts.findByPhone(phone);
    }
    if (!target) throw new HttpError(404, 'account_not_found', { detail: 'the person must have signed in to Passport once' });
    return target;
  }

  /**
   * Offboard a person from every Control Center seat they hold (they left, or their access is pulled): strips all seat roles, clears their
   * TOTP and the seat work e-mail, revokes every session and refresh-token grant (back-channel logout to products). Never the last platform owner.
   */
  async offboard(actor: Account, input: Record<string, unknown>): Promise<{ sub: string; removed: string[]; roles: string[]; email_cleared: boolean }> {
    this.requireOwner(actor);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (note.length < 3 || note.length > 300) throw new HttpError(400, 'reason_required', { detail: 'a reason of 3 to 300 characters is required' });
    const target = await this.target(input);
    if (target.sub === actor.sub) throw new HttpError(409, 'cannot_offboard_self');
    const plan = planOffboard(target.roles);
    if (!plan.removed.length) throw new HttpError(409, 'not_a_seat_holder');
    if (plan.removed.includes('platform_owner')) {
      const others = await this.c.pool.query(`SELECT count(*)::int AS n FROM accounts WHERE status='active' AND roles ? 'platform_owner' AND sub <> $1`, [target.sub]);
      if (!others.rows[0]?.n) throw new HttpError(409, 'last_platform_owner');
    }
    const { proposeDraftsFromHeldRoles, WorkforceAssignments } = await import('./workforce-assignments.js');
    const workforce = new WorkforceAssignments(this.c);
    const emailToClear = seatEmailToClear(target.email);
    const client = await this.c.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE accounts SET roles = $2::jsonb WHERE sub = $1`, [target.sub, JSON.stringify(plan.roles)]);
      await client.query(`DELETE FROM totp_credentials WHERE sub = $1`, [target.sub]);
      if (emailToClear) await client.query(`UPDATE accounts SET email = NULL, email_verified = false WHERE sub = $1 AND lower(email) = $2`, [target.sub, emailToClear]);
      // FINAL-GAP-04: revoke durable structured seats (Passport SoR) — projection consumers must not keep expanded perms.
      await workforce.revokeAllForSubject(client, target.sub, actor.sub, `seat_offboard:${note.slice(0, 80)}`);
      const remaining = proposeDraftsFromHeldRoles(target.sub, plan.roles, {
        source: 'seat_offboard',
        grantedBy: actor.sub,
      });
      if (remaining.length) await workforce.replaceActiveForSubject(client, target.sub, remaining, actor.sub);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
    await this.c.hooks.revokeSessions(target.sub);
    // FINAL-R9-01: subject-level coexistence denylist so external tokens die with offboard.
    const { revokeCoexistenceSubject } = await import('./session-revocation.js');
    await revokeCoexistenceSubject(this.c.pool, target.sub, `seat_offboard:${note.slice(0, 80)}`);
    await this.c.audit.record('control_center.seat.offboarded', actor.sub, {
      target: target.sub, removed: plan.removed, previous: target.roles, next: plan.roles, email_cleared: !!emailToClear, note,
    });
    return { sub: target.sub, removed: plan.removed, roles: plan.roles, email_cleared: !!emailToClear };
  }

  async reassign(actor: Account, input: Record<string, unknown>): Promise<{
    seatEmail: string; roles: string[]; from: string[]; to: { sub: string; roles: string[] };
  }> {
    this.requireOwner(actor);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (note.length < 3 || note.length > 300) throw new HttpError(400, 'reason_required', { detail: 'a reason of 3 to 300 characters is required' });

    const seat = typeof input.seatEmail === 'string' ? seatByEmail(input.seatEmail) : undefined;
    if (!seat) throw new HttpError(400, 'unknown_seat', { allowed: SEAT_CATALOG.map((s) => s.seatEmail) });

    const target = await this.target(input);
    if (target.kind !== 'person') throw new HttpError(409, 'account_not_eligible');
    if (target.sub === actor.sub) throw new HttpError(409, 'cannot_reassign_self');

    const plan = planAssignSeat(target.roles, seat.roles);
    if ('conflicting' in plan) throw new HttpError(409, 'mixed_roles', { conflicting: plan.conflicting });

    const prev = await this.c.pool.query(
      `SELECT sub, roles, email FROM accounts WHERE status='active' AND roles ?& $1::text[]`,
      [seat.roles],
    );
    const fromSubs: string[] = [];
    for (const row of prev.rows) {
      if (row.sub === target.sub) continue;
      const roles = row.roles as string[];
      if (!seat.roles.every((x) => roles.includes(x))) continue;
      const next = planStripSeatRoles(roles, seat.roles);
      await this.c.pool.query(`UPDATE accounts SET roles = $2::jsonb WHERE sub = $1`, [row.sub, JSON.stringify(next)]);
      const emailCleared = seatEmailToClear(row.email as string | null, seat.seatEmail);
      if (emailCleared) await this.c.pool.query(`UPDATE accounts SET email = NULL, email_verified = false WHERE sub = $1 AND lower(email) = $2`, [row.sub, emailCleared]);
      // previous holder leaves the company seat: drop their TOTP so MFA must be re-established if they return under another seat
      await this.c.pool.query(`DELETE FROM totp_credentials WHERE sub = $1`, [row.sub]);
      await this.c.hooks.revokeSessions(row.sub);
      fromSubs.push(row.sub);
      await this.c.audit.record('control_center.seat.stripped', actor.sub, {
        seat: seat.seatEmail, target: row.sub, roles: seat.roles, previous: roles, next, note, email_cleared: !!emailCleared,
      });
    }

    // Seat work e-mail becomes the directory identity for this holder (transferable with the seat).
    await this.c.pool.query(
      `UPDATE accounts SET roles = $2::jsonb, email = $3, email_verified = true WHERE sub = $1`,
      [target.sub, JSON.stringify(plan.roles), seat.seatEmail],
    );
    // FINAL-GAP-04: materialise structured SoR for the new holder; strip structured seats from previous holders.
    {
      const { proposeDraftsFromHeldRoles, WorkforceAssignments } = await import('./workforce-assignments.js');
      const workforce = new WorkforceAssignments(this.c);
      const drafts = proposeDraftsFromHeldRoles(target.sub, plan.roles, {
        source: 'seat_reassign',
        grantedBy: actor.sub,
      });
      const client = await this.c.pool.connect();
      try {
        await client.query('BEGIN');
        await workforce.replaceActiveForSubject(client, target.sub, drafts, actor.sub);
        for (const prevSub of fromSubs) {
          const prev = await this.c.accounts.findBySub(prevSub);
          const nextRoles = prev?.roles ?? ['patient'];
          const prevDrafts = proposeDraftsFromHeldRoles(prevSub, nextRoles, {
            source: 'seat_reassign',
            grantedBy: actor.sub,
          });
          await workforce.replaceActiveForSubject(client, prevSub, prevDrafts, actor.sub);
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    }
    await this.c.hooks.revokeSessions(target.sub);
    await this.c.audit.record('control_center.seat.reassigned', actor.sub, {
      seat: seat.seatEmail, from: fromSubs, to: target.sub, roles: seat.roles, previous: target.roles, next: plan.roles, note,
    });

    return { seatEmail: seat.seatEmail, roles: [...seat.roles], from: fromSubs, to: { sub: target.sub, roles: plan.roles } };
  }
}
