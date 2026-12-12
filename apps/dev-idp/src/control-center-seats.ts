import type { Account } from './accounts.js';
import { HttpError, type Ctx } from './services.js';
import { normalisePhone } from './kiorly-roles.js';

/**
 * Control Center seats (founder 12 Dec 2026).
 *
 * Work emails (`admin.*@kiorly.com`) are **job seats**, not personal identities forever.
 * A seat’s Passport roles may be reassigned when the person leaves: strip roles from the
 * previous holder, grant to the replacement, end both sessions, clear the previous holder’s
 * TOTP so the seat’s MFA factor does not travel with them.
 *
 * MFA: every seat role is in `mfaPolicy.requiredForRoles`. First sign-in without an
 * authenticator walks through **mandatory** TOTP enrolment (not skippable).
 */
export const SEAT_CATALOG: ReadonlyArray<{ seatEmail: string; roles: readonly string[]; label: string }> = [
  { seatEmail: 'shall@kiorly.com', roles: ['platform_owner', 'super_admin'], label: 'Platform owner' },
  { seatEmail: 'admin.marketplace@kiorly.com', roles: ['marketplace_super_admin'], label: 'Marketplace super admin' },
  { seatEmail: 'admin.business@kiorly.com', roles: ['business_super_admin'], label: 'Business super admin' },
  { seatEmail: 'admin.ops@kiorly.com', roles: ['ops_admin'], label: 'Ops admin' },
  { seatEmail: 'admin.finance@kiorly.com', roles: ['finance'], label: 'Finance' },
  { seatEmail: 'admin.support@kiorly.com', roles: ['support'], label: 'Support' },
  { seatEmail: 'admin.growth@kiorly.com', roles: ['growth_admin'], label: 'Growth' },
  { seatEmail: 'admin.marketing@kiorly.com', roles: ['marketing'], label: 'Marketing' },
  { seatEmail: 'admin.sales@kiorly.com', roles: ['sales'], label: 'Sales' },
  { seatEmail: 'admin.legal@kiorly.com', roles: ['legal'], label: 'Legal' },
  { seatEmail: 'admin.hr@kiorly.com', roles: ['hr'], label: 'HR' },
  { seatEmail: 'admin.pricing@kiorly.com', roles: ['pricing_publisher'], label: 'Pricing publisher' },
  { seatEmail: 'admin.business.ops@kiorly.com', roles: ['kiorly_ops'], label: 'Business ops' },
  { seatEmail: 'admin.business.admin@kiorly.com', roles: ['kiorly_admin'], label: 'Business admin' },
  { seatEmail: 'admin.business.marketing@kiorly.com', roles: ['kiorly_marketing'], label: 'Business marketing' },
  { seatEmail: 'admin.business.sales@kiorly.com', roles: ['kiorly_sales'], label: 'Business sales' },
  { seatEmail: 'admin.business.finance@kiorly.com', roles: ['kiorly_finance'], label: 'Business finance' },
  { seatEmail: 'admin.business.legal@kiorly.com', roles: ['kiorly_legal'], label: 'Business legal' },
  { seatEmail: 'admin.business.hr@kiorly.com', roles: ['kiorly_hr'], label: 'Business HR' },
  { seatEmail: 'admin.business.support@kiorly.com', roles: ['kiorly_support'], label: 'Business support' },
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

export function seatByEmail(email: string): (typeof SEAT_CATALOG)[number] | undefined {
  const e = email.trim().toLowerCase();
  return SEAT_CATALOG.find((s) => s.seatEmail === e);
}

/** Pure: roles after removing every seat role in `strip` (empty ⇒ patient). */
export function planStripSeatRoles(current: readonly string[], strip: readonly string[]): string[] {
  const drop = new Set(strip);
  const next = current.filter((r) => !drop.has(r));
  return next.length ? next : ['patient'];
}

/** Pure: roles after assigning seat roles onto a target (replaces overlapping seat roles; refuses marketplace∪business mix). */
export function planAssignSeat(current: readonly string[], seatRoles: readonly string[]): { roles: string[] } | { conflicting: string[] } {
  const withoutSeat = current.filter((r) => !ALL_SEAT_ROLES.has(r) && r !== 'patient');
  const next = [...new Set([...withoutSeat, ...seatRoles])];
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
      seatEmail: string; label: string; roles: string[];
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
      seats.push({ seatEmail: seat.seatEmail, label: seat.label, roles: [...seat.roles], holders });
    }
    return { seats };
  }

  /**
   * Reassign a seat to another Passport person (by phone or sub).
   * Strips seat roles (+ clears TOTP) from previous holders; grants seat roles to the replacement;
   * ends sessions on both sides. Replacement enrolls MFA on next sign-in if not already enrolled.
   */
  async reassign(actor: Account, input: Record<string, unknown>): Promise<{
    seatEmail: string; roles: string[]; from: string[]; to: { sub: string; roles: string[] };
  }> {
    this.requireOwner(actor);
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (note.length < 3 || note.length > 300) throw new HttpError(400, 'reason_required', { detail: 'a reason of 3 to 300 characters is required' });

    const seat = typeof input.seatEmail === 'string' ? seatByEmail(input.seatEmail) : undefined;
    if (!seat) throw new HttpError(400, 'unknown_seat', { allowed: SEAT_CATALOG.map((s) => s.seatEmail) });

    let target: Account | undefined;
    if (typeof input.sub === 'string' && input.sub) target = await this.c.accounts.findBySub(input.sub);
    else {
      const phone = normalisePhone(input.phone);
      if (!phone) throw new HttpError(400, 'invalid_target', { detail: 'phone (E.164) or sub required' });
      target = await this.c.accounts.findByPhone(phone);
    }
    if (!target) throw new HttpError(404, 'account_not_found', { detail: 'the person must have signed in to Passport once' });
    if (target.kind !== 'person') throw new HttpError(409, 'account_not_eligible');
    if (target.sub === actor.sub) throw new HttpError(409, 'cannot_reassign_self');

    const plan = planAssignSeat(target.roles, seat.roles);
    if ('conflicting' in plan) throw new HttpError(409, 'mixed_roles', { conflicting: plan.conflicting });

    const prev = await this.c.pool.query(
      `SELECT sub, roles FROM accounts WHERE status='active' AND roles ?& $1::text[]`,
      [seat.roles],
    );
    const fromSubs: string[] = [];
    for (const row of prev.rows) {
      if (row.sub === target.sub) continue;
      const roles = row.roles as string[];
      if (!seat.roles.every((x) => roles.includes(x))) continue;
      const next = planStripSeatRoles(roles, seat.roles);
      await this.c.pool.query(`UPDATE accounts SET roles = $2::jsonb WHERE sub = $1`, [row.sub, JSON.stringify(next)]);
      // previous holder leaves the company seat: drop their TOTP so MFA must be re-established if they return under another seat
      await this.c.pool.query(`DELETE FROM totp_credentials WHERE sub = $1`, [row.sub]);
      await this.c.hooks.revokeSessions(row.sub);
      fromSubs.push(row.sub);
      await this.c.audit.record('control_center.seat.stripped', actor.sub, {
        seat: seat.seatEmail, target: row.sub, roles: seat.roles, previous: roles, next, note,
      });
    }

    // Seat work e-mail becomes the directory identity for this holder (transferable with the seat).
    await this.c.pool.query(
      `UPDATE accounts SET roles = $2::jsonb, email = $3, email_verified = true WHERE sub = $1`,
      [target.sub, JSON.stringify(plan.roles), seat.seatEmail],
    );
    await this.c.hooks.revokeSessions(target.sub);
    await this.c.audit.record('control_center.seat.reassigned', actor.sub, {
      seat: seat.seatEmail, from: fromSubs, to: target.sub, roles: seat.roles, previous: target.roles, next: plan.roles, note,
    });

    return { seatEmail: seat.seatEmail, roles: [...seat.roles], from: fromSubs, to: { sub: target.sub, roles: plan.roles } };
  }
}
