import { ulid } from 'ulid';
import { messageLocale } from '@kiorly/locale';
import { E164, maskPhone } from '@kiorly/otp-sender';
import type { Account } from './accounts.js';
import type { DevInbox } from './notify.js';
import type { OtpService } from './otp.js';
import type { PhoneChangeVerdict } from './alt-factor-policy.js';
import { HttpError, nowDate, type Ctx } from './services.js';

export type PhoneChangeStatus = 'pending' | 'applied' | 'cancelled' | 'expired' | 'locked' | 'failed';
interface Row {
  id: string; sub: string; old_phone: string; new_phone: string; status: PhoneChangeStatus; needs_current_code: boolean;
  failed_attempts: number; created_at: Date; expires_at: Date; applied_at: Date | null;
}

/** Starts allowed per account per rolling hour, and wrong-code lockouts per account per rolling hour (no calendar waits: the window rolls). */
export const MAX_STARTS_PER_HOUR = 5;
export const MAX_LOCKED_PER_HOUR = 3;
/** Wrong codes (current plus new number together) before the request is dead. */
export const MAX_FAILED_ATTEMPTS = 5;
/** In-flow expiry of a request; the codes themselves expire with the OTP policy (ttlSeconds). */
export const REQUEST_TTL_SECONDS = 600;

const challenge = (id: string, which: 'cur' | 'new') => `phone-change:${id}:${which}`;

/**
 * Self-service change of the sign-in phone number (flag account.phone_change, default ON; mock messaging only in non-production).
 *
 * The phone is the identity KEY, the `sub` is the stable identity: only `accounts.phone` moves. Roles, memberships, passkeys, TOTP, guardian links and
 * federated identities hang off the `sub` and are untouched. Safety rules:
 *  1. The caller proves the CURRENT identity again (fresh step-up, or a code to the current number when there is no second factor): decided by the route with `phoneChangeGate`
 *     and re-checked on verify, so a stolen session alone cannot move the account.
 *  2. The NEW number proves possession with its own OTP (OtpService: 5 attempts per code, per-number lockout, per-number and per-IP send limits).
 *  3. A number that already belongs to an account is refused without saying whose it is; the answer points to account linking (KA-08), which stays operator reviewed.
 *  4. Applying is one transaction under row locks (request, account) and relies on the UNIQUE constraint of accounts.phone, so two concurrent changes to the same number cannot both win.
 *  5. After the change every other session and refresh token is revoked, the old number (and a verified e-mail) is told, an audit row (masked numbers only) and an event are written.
 * Recovery is unchanged: it stays on the documented path (Docs/IDENTITY.md); nothing here can replace or bypass a required second factor.
 */
export class PhoneChange {
  constructor(private readonly c: Ctx, private readonly otp: OtpService, private readonly inbox?: DevInbox) {}

  private async get(id: string): Promise<Row> {
    const r = await this.c.pool.query(`SELECT * FROM phone_change_requests WHERE id=$1`, [id]);
    if (!r.rows[0]) throw new HttpError(404, 'change_not_found');
    return r.rows[0] as Row;
  }

  private async owned(sub: string, id: string): Promise<Row> {
    const row = await this.get(id);
    if (row.sub !== sub) throw new HttpError(404, 'change_not_found'); // never reveal another account's request
    return row;
  }

  async start(a: Account, body: Record<string, unknown>, ip: string, gate: Exclude<PhoneChangeVerdict, 'step_up_required'>): Promise<{ id: string; status: 'pending'; expires_in: number; current_code_required: boolean }> {
    if (a.kind !== 'person' || !a.phone) throw new HttpError(403, 'not_a_login_account');
    const phone = typeof body.phone === 'string' ? body.phone.replace(/[\s-]/g, '') : '';
    if (!E164.test(phone)) throw new HttpError(400, 'invalid_phone');
    if (phone === a.phone) throw new HttpError(400, 'same_phone');
    // rolling per-account limits
    const lim = await this.c.pool.query(
      `SELECT count(*)::int AS starts, count(*) FILTER (WHERE status='locked')::int AS locked FROM phone_change_requests WHERE sub=$1 AND created_at > now() - interval '1 hour'`, [a.sub]);
    if (lim.rows[0].locked >= MAX_LOCKED_PER_HOUR) throw new HttpError(429, 'locked', { retry_after: 3600 });
    if (lim.rows[0].starts >= MAX_STARTS_PER_HOUR) throw new HttpError(429, 'too_many_requests', { retry_after: 3600 });
    const lockedFor = await this.otp.lockedFor(phone);
    if (lockedFor > 0) throw new HttpError(429, 'locked', { retry_after: lockedFor });
    // a number that already belongs to another account is refused; whose it is is never said
    const owner = await this.c.accounts.findByPhone(phone);
    if (owner && owner.sub !== a.sub) throw new HttpError(409, 'phone_unavailable', { next: 'account_linking' });

    const id = ulid();
    const locale = messageLocale(a);
    // the codes first (a send failure leaves no half-open request), then the row
    if (gate === 'current_code_required') {
      const cur = await this.otp.send({ interactionUid: challenge(id, 'cur'), phone: a.phone, ip, locale, name: null });
      if (!cur.ok) throw new HttpError(cur.reason === 'send_failed' ? 502 : 429, cur.reason, cur.retryAfterSeconds ? { retry_after: cur.retryAfterSeconds } : {});
    }
    const sent = await this.otp.send({ interactionUid: challenge(id, 'new'), phone, ip, locale, name: null });
    if (!sent.ok) throw new HttpError(sent.reason === 'send_failed' ? 502 : 429, sent.reason, sent.retryAfterSeconds ? { retry_after: sent.retryAfterSeconds } : {});
    // a newer request replaces an older open one of the same account
    const old = await this.c.pool.query(`UPDATE phone_change_requests SET status='cancelled' WHERE sub=$1 AND status='pending' RETURNING id`, [a.sub]);
    for (const o of old.rows) await this.abandonCodes(o.id as string);
    await this.c.pool.query(
      `INSERT INTO phone_change_requests (id, sub, old_phone, new_phone, status, needs_current_code, ip, expires_at) VALUES ($1,$2,$3,$4,'pending',$5,$6,$7)`,
      [id, a.sub, a.phone, phone, gate === 'current_code_required', ip, new Date(nowDate(this.c).getTime() + REQUEST_TTL_SECONDS * 1000)]);
    await this.c.audit.record('account.phone_change.requested', a.sub, { change: id, old: maskPhone(a.phone), new: maskPhone(phone), assurance: gate === 'ok' ? 'step_up' : 'current_number_code' });
    return { id, status: 'pending', expires_in: REQUEST_TTL_SECONDS, current_code_required: gate === 'current_code_required' };
  }

  private async abandonCodes(id: string): Promise<void> {
    await this.otp.abandon(challenge(id, 'cur'));
    await this.otp.abandon(challenge(id, 'new'));
  }

  private async close(id: string, status: PhoneChangeStatus): Promise<void> {
    await this.c.pool.query(`UPDATE phone_change_requests SET status=$2 WHERE id=$1 AND status='pending'`, [id, status]);
    await this.abandonCodes(id);
  }

  /** Counts a wrong code against the request; at the limit the request is dead and counts toward the account lockout. */
  private async failed(row: Row, a: Account, why: string): Promise<void> {
    const u = await this.c.pool.query(`UPDATE phone_change_requests SET failed_attempts = failed_attempts + 1 WHERE id=$1 AND status='pending' RETURNING failed_attempts`, [row.id]);
    await this.c.audit.record('account.phone_change.failed', a.sub, { change: row.id, reason: why });
    if (u.rows[0] && (u.rows[0].failed_attempts as number) >= MAX_FAILED_ATTEMPTS) await this.close(row.id, 'locked');
  }

  async verify(a: Account, id: string, body: Record<string, unknown>, gate: Exclude<PhoneChangeVerdict, 'step_up_required'>, keepSessionUid: string | undefined): Promise<{ phone_masked: string; sub: string }> {
    const row = await this.owned(a.sub, id);
    if (row.status === 'locked') throw new HttpError(429, 'locked');
    if (row.status !== 'pending') throw new HttpError(409, 'wrong_state', { status: row.status });
    if (row.expires_at.getTime() < nowDate(this.c).getTime()) { await this.close(id, 'expired'); throw new HttpError(410, 'expired'); }
    if (a.phone !== row.old_phone) { await this.close(id, 'failed'); throw new HttpError(409, 'account_changed'); }
    // the assurance asked of this request is the one it was started with; a weaker one is never accepted
    if (gate === 'current_code_required' && !row.needs_current_code) throw new HttpError(409, 'restart_required');
    if (row.needs_current_code) {
      const cur = await this.otp.verify(challenge(id, 'cur'), String(body.current_code ?? ''));
      if (!cur.ok) {
        if (cur.reason !== 'invalid') await this.failed(row, a, 'current_code');
        throw new HttpError(cur.reason === 'locked' ? 429 : 400, `current_otp_${cur.reason}`, cur.attemptsLeft !== undefined ? { attempts_left: cur.attemptsLeft } : {});
      }
    }
    const nw = await this.otp.verify(challenge(id, 'new'), String(body.code ?? ''));
    if (!nw.ok) {
      if (nw.reason !== 'invalid') await this.failed(row, a, 'new_code');
      throw new HttpError(nw.reason === 'locked' ? 429 : 400, `otp_${nw.reason}`, nw.attemptsLeft !== undefined ? { attempts_left: nw.attemptsLeft } : {});
    }
    if (nw.phone !== row.new_phone) throw new HttpError(409, 'wrong_state'); // the code belongs to another number: never apply

    const client = await this.c.pool.connect();
    try {
      await client.query('BEGIN');
      const lock = await client.query(`SELECT status FROM phone_change_requests WHERE id=$1 FOR UPDATE`, [id]);
      if (lock.rows[0]?.status !== 'pending') throw new HttpError(409, 'wrong_state', { status: lock.rows[0]?.status });
      const acc = await client.query(`SELECT phone FROM accounts WHERE sub=$1 AND status='active' FOR UPDATE`, [a.sub]);
      if (!acc.rows[0] || acc.rows[0].phone !== row.old_phone) throw new HttpError(409, 'account_changed');
      const taken = await client.query(`SELECT 1 FROM account_contacts WHERE type='phone' AND value=$1 AND sub <> $2`, [row.new_phone, a.sub]);
      if (taken.rows[0]) throw new HttpError(409, 'phone_unavailable', { next: 'account_linking' });
      try {
        await client.query(`UPDATE accounts SET phone=$2, phone_verified=true WHERE sub=$1`, [a.sub, row.new_phone]);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'phone_unavailable', { next: 'account_linking' }); // another account won the number
        throw e;
      }
      await client.query(`UPDATE phone_change_requests SET status='applied', applied_at=now() WHERE id=$1`, [id]);
      await client.query(`UPDATE phone_change_requests SET status='cancelled' WHERE sub=$1 AND status='pending' AND id <> $2`, [a.sub, id]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (e instanceof HttpError && e.code !== 'wrong_state') await this.close(id, 'failed').catch(() => undefined);
      throw e;
    } finally { client.release(); }

    await this.abandonCodes(id);
    // everything else that could still act as the old identity is revoked; the session that made the change stays
    await this.c.hooks.revokeOtherSessions?.(a.sub, keepSessionUid);
    await this.c.audit.record('account.phone.changed', a.sub, { change: id, old: maskPhone(row.old_phone), new: maskPhone(row.new_phone) });
    await this.c.events.emit('account.phone.changed', 'Account', a.sub, { sub: a.sub, change: id, at: new Date().toISOString() });
    await this.notifyOld(a, row.old_phone, id);
    return { phone_masked: maskPhone(row.new_phone), sub: a.sub };
  }

  /** Tells the OLD number (and a verified e-mail) that the number was changed. A delivery failure never undoes the change. */
  private async notifyOld(a: Account, oldPhone: string, id: string): Promise<void> {
    const locale = messageLocale(a);
    try { await this.c.notifier.send(oldPhone, 'account_phone_changed', locale, {}, { change: id }); } catch { /* swallowed: bodies and recipients are never logged */ }
    if (this.inbox && a.email && a.email_verified) {
      try { await this.inbox.record({ channel: 'email', to: a.email, template: 'kx_account_phone_changed', locale, body: '[Kiorly Passport] account phone changed', data: { purpose: 'security_notice' } }); } catch { /* swallowed */ }
    }
  }

  async cancel(a: Account, id: string): Promise<void> {
    await this.owned(a.sub, id);
    const r = await this.c.pool.query(`UPDATE phone_change_requests SET status='cancelled' WHERE id=$1 AND sub=$2 AND status='pending'`, [id, a.sub]);
    if (!r.rowCount) throw new HttpError(409, 'wrong_state');
    await this.abandonCodes(id);
    await this.c.audit.record('account.phone_change.cancelled', a.sub, { change: id });
  }
}
