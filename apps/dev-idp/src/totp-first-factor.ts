import { createHmac } from 'node:crypto';
import { generateSecret, verifySync } from 'otplib';
import type { Pool } from './db.js';
import type { IdpConfig } from './config.js';
import type { Accounts } from './accounts.js';
import type { MfaPolicy } from './mfa-policy.js';

/**
 * TOTP as a FIRST factor at sign-in (founder decision 19 Dec 2026), behind the launch-locked flag `account.totp_first_factor` (OFF by default everywhere).
 *
 * Who: only an account whose phone was already proven by a code (every account is created that way) AND whose authenticator credential was switched on for sign-in by the
 * person themselves after a FRESH strong factor (step-up, acr mfa). Accounts under a required-MFA rule never qualify: TOTP alone is one factor, they keep code + TOTP.
 *
 * Enumeration safety (the response and the work done before the proof must not tell "unknown number", "number without authenticator" and "number with authenticator" apart):
 *  - the start step does NOT look the number up at all: every well-formed number gets the same page, and only counters keyed by a keyed hash of the identifier and by IP move;
 *  - the proof step does the same work for every identifier (one lookup, one policy read, one HMAC-SHA1 check against the real secret or a throw-away one, one counter row on failure)
 *    and answers one generic failure that always offers the normal code flow;
 *  - the failure budget is counted per identifier and per IP regardless of whether the account exists, so a lock-out looks identical for everyone, and a wrong guess never
 *    touches the account's own second-factor attempt counter (nobody can lock another person's authenticator out by guessing);
 *  - a real success is only reachable with a valid current code, which is the proof step itself.
 * Strength: a single factor. The token carries amr [totp] and the BASIC acr; it never satisfies a step-up and never satisfies a required-MFA rule.
 */

export const START_PER_ID_PER_HOUR = 10;
export const START_PER_IP_PER_HOUR = 30;
export const FAIL_PER_ID_PER_WINDOW = 5;
export const FAIL_PER_IP_PER_WINDOW = 20;
export const FAIL_WINDOW_MINUTES = 15;

export type FirstFactorProof = { ok: true; sub: string; step: number } | { ok: false; limited: boolean; sub?: string };

export class TotpFirstFactor {
  private readonly c: IdpConfig['stepUp']['totp'];
  private readonly throwaway = generateSecret();
  constructor(
    private readonly pool: Pool, cfg: IdpConfig, private readonly accounts: Accounts, private readonly mfaPolicy: MfaPolicy,
    private readonly pepper: string, private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) { this.c = cfg.stepUp.totp; }

  /** Keyed hash of the identifier: the number itself never lands in a counter table or an audit row. */
  idKey(phone: string): string { return `id:${createHmac('sha256', this.pepper).update(`totp-first:${phone}`).digest('hex').slice(0, 32)}`; }
  ipKey(ip: string): string { return `ip:${ip}`; }

  private async count(key: string, kind: 'start' | 'fail', minutes: number): Promise<number> {
    const r = await this.pool.query(`SELECT count(*)::int AS n FROM totp_first_attempts WHERE key=$1 AND kind=$2 AND at > now() - ($3 || ' minutes')::interval`, [key, kind, String(minutes)]);
    return r.rows[0].n as number;
  }

  /** Counts a start and says whether the start budget (per identifier and per IP, known or unknown number alike) is used up. */
  async start(phone: string, ip: string): Promise<{ allowed: boolean }> {
    const id = this.idKey(phone); const ipk = this.ipKey(ip);
    const [n, m] = [await this.count(id, 'start', 60), await this.count(ipk, 'start', 60)];
    await this.pool.query(`INSERT INTO totp_first_attempts (key, kind) VALUES ($1,'start'), ($2,'start')`, [id, ipk]);
    return { allowed: n < START_PER_ID_PER_HOUR && m < START_PER_IP_PER_HOUR };
  }

  /** Same work for every identifier (see the class comment). `ok` only for an eligible account and a fresh, unused, correct code. */
  async prove(phone: string, codeRaw: string, ip: string): Promise<FirstFactorProof> {
    const id = this.idKey(phone); const ipk = this.ipKey(ip);
    const [fi, fp] = [await this.count(id, 'fail', FAIL_WINDOW_MINUTES), await this.count(ipk, 'fail', FAIL_WINDOW_MINUTES)];
    if (fi >= FAIL_PER_ID_PER_WINDOW || fp >= FAIL_PER_IP_PER_WINDOW) return { ok: false, limited: true };

    const row = (await this.pool.query(
      `SELECT a.sub, a.phone_verified, t.secret, t.last_step, t.first_factor_enabled
         FROM (SELECT * FROM accounts WHERE status='active' AND (phone=$1 OR sub IN (SELECT sub FROM account_contacts WHERE type='phone' AND value=$1)) LIMIT 1) a
         LEFT JOIN totp_credentials t ON t.sub=a.sub AND t.confirmed_at IS NOT NULL`, [phone])).rows[0] as
      undefined | { sub: string; phone_verified: boolean; secret: string | null; last_step: string | null; first_factor_enabled: boolean | null };
    const account = await this.accounts.findBySub(row?.sub ?? '');
    const required = (await this.mfaPolicy.requirement(account ?? { sub: '', roles: [] })).required;
    const eligible = !!(row && account && row.secret && row.first_factor_enabled === true && row.phone_verified === true && !required);

    const code = codeRaw.replace(/\s/g, '');
    const v = verifySync({
      secret: eligible ? row!.secret! : this.throwaway, token: /^\d{6}$/.test(code) ? code : '000000', strategy: 'totp', period: this.c.periodSeconds, digits: this.c.digits as 6,
      epoch: this.now(), epochTolerance: this.c.epochToleranceSeconds, afterTimeStep: eligible ? Number(row!.last_step) : 0,
    });
    if (eligible && /^\d{6}$/.test(code) && v.valid && 'timeStep' in v && typeof v.timeStep === 'number') {
      // a time-step is accepted once, shared with the second factor and step-up: a code used here can never be used there, and the other way round
      const upd = await this.pool.query(`UPDATE totp_credentials SET last_step=$2 WHERE sub=$1 AND last_step < $2`, [row!.sub, v.timeStep]);
      if (upd.rowCount === 1) return { ok: true, sub: row!.sub, step: v.timeStep };
    }
    await this.pool.query(`INSERT INTO totp_first_attempts (key, kind) VALUES ($1,'fail'), ($2,'fail')`, [id, ipk]);
    return { ok: false, limited: false, ...(eligible ? { sub: row!.sub } : {}) };
  }

  async isEnabled(sub: string): Promise<boolean> {
    const r = await this.pool.query(`SELECT 1 FROM totp_credentials WHERE sub=$1 AND confirmed_at IS NOT NULL AND first_factor_enabled`, [sub]);
    return !!r.rows[0];
  }

  /** Switches sign-in with the authenticator on or off for a CONFIRMED credential. False when there is none. */
  async setEnabled(sub: string, enabled: boolean): Promise<boolean> {
    const r = await this.pool.query(
      `UPDATE totp_credentials SET first_factor_enabled=$2, first_factor_enabled_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE sub=$1 AND confirmed_at IS NOT NULL`, [sub, enabled]);
    return (r.rowCount ?? 0) > 0;
  }
}
