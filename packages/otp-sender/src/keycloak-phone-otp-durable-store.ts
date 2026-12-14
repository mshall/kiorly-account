/**
 * R9-04 — Durable Keycloak phone OTP challenge state (cross-instance).
 * Complements MemoryKeycloakPhoneOtpStore used in unit fixtures.
 */
import type { KeycloakPhoneOtpChallenge, KeycloakPhoneOtpStore } from './keycloak-phone-otp.js';

export interface SqlLike {
  query<T = Record<string, unknown>>(
    text: string,
    params?: readonly unknown[],
  ): Promise<{ rows: T[]; rowCount: number | null }>;
}

export const KEYCLOAK_PHONE_OTP_DURABLE_DDL = `
CREATE TABLE IF NOT EXISTS keycloak_phone_otp_challenges (
  id text PRIMARY KEY,
  phone text NOT NULL,
  salt text NOT NULL,
  hash text NOT NULL,
  locale text NOT NULL,
  realm text NOT NULL,
  ip text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  locked boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  completion_consumed_at timestamptz,
  last_sent_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  purpose text NOT NULL
);
CREATE INDEX IF NOT EXISTS keycloak_phone_otp_challenges_phone
  ON keycloak_phone_otp_challenges (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS keycloak_phone_otp_sends (
  id bigserial PRIMARY KEY,
  phone text NOT NULL,
  ip text NOT NULL,
  at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS keycloak_phone_otp_sends_phone_at
  ON keycloak_phone_otp_sends (phone, at DESC);
CREATE INDEX IF NOT EXISTS keycloak_phone_otp_sends_ip_at
  ON keycloak_phone_otp_sends (ip, at DESC);

CREATE TABLE IF NOT EXISTS keycloak_phone_otp_lockouts (
  phone text PRIMARY KEY,
  until_at timestamptz NOT NULL
);
`.trim();

export async function ensureKeycloakPhoneOtpDurableSchema(db: SqlLike): Promise<void> {
  await db.query(KEYCLOAK_PHONE_OTP_DURABLE_DDL);
}

function toMs(v: Date | string | number | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  const n = Date.parse(String(v));
  return Number.isFinite(n) ? n : null;
}

function rowToChallenge(r: Record<string, unknown>): KeycloakPhoneOtpChallenge {
  return {
    id: String(r.id),
    phone: String(r.phone),
    salt: String(r.salt),
    hash: String(r.hash),
    locale: r.locale === 'ar' ? 'ar' : 'en',
    realm: String(r.realm),
    ip: String(r.ip),
    attempts: Number(r.attempts ?? 0),
    locked: r.locked === true || r.locked === 't' || r.locked === 1,
    expiresAt: toMs(r.expires_at as Date) ?? 0,
    verifiedAt: toMs(r.verified_at as Date | null),
    consumedAt: toMs(r.consumed_at as Date | null),
    lastSentAt: toMs(r.last_sent_at as Date) ?? 0,
    createdAt: toMs(r.created_at as Date) ?? 0,
    purpose: r.purpose === 'recovery' || r.purpose === 'ownership' ? r.purpose : 'signin',
  };
}

/**
 * Passport DB-backed store so OTP challenges survive process restarts / multi-instance.
 */
export class PassportDbKeycloakPhoneOtpStore implements KeycloakPhoneOtpStore {
  constructor(private readonly db: SqlLike) {}

  async getChallenge(id: string): Promise<KeycloakPhoneOtpChallenge | undefined> {
    const r = await this.db.query(`SELECT * FROM keycloak_phone_otp_challenges WHERE id=$1`, [id]);
    const row = r.rows[0] as Record<string, unknown> | undefined;
    return row ? rowToChallenge(row) : undefined;
  }

  async saveChallenge(ch: KeycloakPhoneOtpChallenge): Promise<void> {
    await this.db.query(
      `INSERT INTO keycloak_phone_otp_challenges (
         id, phone, salt, hash, locale, realm, ip, attempts, locked,
         expires_at, verified_at, consumed_at, last_sent_at, created_at, purpose
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,
         to_timestamp($10/1000.0),
         CASE WHEN $11::float8 IS NULL THEN NULL ELSE to_timestamp($11/1000.0) END,
         CASE WHEN $12::float8 IS NULL THEN NULL ELSE to_timestamp($12/1000.0) END,
         to_timestamp($13/1000.0), to_timestamp($14/1000.0), $15
       )
       ON CONFLICT (id) DO UPDATE SET
         salt=EXCLUDED.salt, hash=EXCLUDED.hash, attempts=EXCLUDED.attempts, locked=EXCLUDED.locked,
         expires_at=EXCLUDED.expires_at, verified_at=EXCLUDED.verified_at, consumed_at=EXCLUDED.consumed_at,
         last_sent_at=EXCLUDED.last_sent_at, purpose=EXCLUDED.purpose`,
      [
        ch.id,
        ch.phone,
        ch.salt,
        ch.hash,
        ch.locale,
        ch.realm,
        ch.ip,
        ch.attempts,
        ch.locked,
        ch.expiresAt,
        ch.verifiedAt,
        ch.consumedAt,
        ch.lastSentAt,
        ch.createdAt,
        ch.purpose,
      ],
    );
  }

  async countSends(col: 'phone' | 'ip', value: string, sinceMs: number): Promise<number> {
    const r = await this.db.query<{ n: string }>(
      col === 'phone'
        ? `SELECT COUNT(*)::text AS n FROM keycloak_phone_otp_sends WHERE phone=$1 AND at >= to_timestamp($2/1000.0)`
        : `SELECT COUNT(*)::text AS n FROM keycloak_phone_otp_sends WHERE ip=$1 AND at >= to_timestamp($2/1000.0)`,
      [value, sinceMs],
    );
    return Number(r.rows[0]?.n ?? 0);
  }

  async recordSend(phone: string, ip: string, at: number): Promise<void> {
    await this.db.query(
      `INSERT INTO keycloak_phone_otp_sends (phone, ip, at) VALUES ($1,$2,to_timestamp($3/1000.0))`,
      [phone, ip, at],
    );
  }

  async getLockout(phone: string): Promise<{ until: number } | undefined> {
    const r = await this.db.query<{ until_at: Date }>(
      `SELECT until_at FROM keycloak_phone_otp_lockouts WHERE phone=$1`,
      [phone],
    );
    const row = r.rows[0];
    if (!row) return undefined;
    return { until: row.until_at.getTime() };
  }

  async setLockout(phone: string, until: number): Promise<void> {
    await this.db.query(
      `INSERT INTO keycloak_phone_otp_lockouts (phone, until_at) VALUES ($1, to_timestamp($2/1000.0))
       ON CONFLICT (phone) DO UPDATE SET until_at=EXCLUDED.until_at`,
      [phone, until],
    );
  }

  /**
   * Replay protection for /complete: single-use consume of a verified ownership proof.
   */
  async consumeCompletion(challengeId: string, nowMs: number): Promise<{ ok: true } | { ok: false; code: string }> {
    const upd = await this.db.query(
      `UPDATE keycloak_phone_otp_challenges
          SET completion_consumed_at = to_timestamp($2/1000.0)
        WHERE id=$1
          AND verified_at IS NOT NULL
          AND consumed_at IS NOT NULL
          AND completion_consumed_at IS NULL
          AND expires_at > to_timestamp($2/1000.0)`,
      [challengeId, nowMs],
    );
    if ((upd.rowCount ?? 0) === 0) {
      const existing = await this.getChallenge(challengeId);
      if (!existing) return { ok: false, code: 'no_challenge' };
      if (existing.verifiedAt == null) return { ok: false, code: 'session_invalid' };
      // Already completion-consumed → replay
      const r = await this.db.query<{ completion_consumed_at: Date | null }>(
        `SELECT completion_consumed_at FROM keycloak_phone_otp_challenges WHERE id=$1`,
        [challengeId],
      );
      if (r.rows[0]?.completion_consumed_at) return { ok: false, code: 'already_used' };
      return { ok: false, code: 'already_used' };
    }
    return { ok: true };
  }
}

/** In-memory completion consume tracker for unit tests / bridges without SQL. */
export class MemoryCompletionGuard {
  private readonly done = new Set<string>();

  consume(challengeId: string): { ok: true } | { ok: false; code: 'already_used' } {
    if (this.done.has(challengeId)) return { ok: false, code: 'already_used' };
    this.done.add(challengeId);
    return { ok: true };
  }
}
