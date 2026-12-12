import { randomUUID } from 'node:crypto';
import { commsClient } from '@kiorly/engines';
import type { OtpChannel, OtpMessage } from '@kiorly/otp-sender';
import type { Pool } from './db.js';
import { resolveSecretRef } from './provider.js';

/**
 * ADR-101 F4b: Passport sign-in codes through the Kiorly communication hub (contracts 1.44.0: product `kiorex-account`, purpose OTP, template `account.otp`,
 * WhatsApp then SMS chosen by the hub). Behind the launch-locked flag `account.otp_via_hub` (off by default).
 *
 * The code travels ONLY in the signed request (commsClient) from the durable `comms_outbox`, never in an event or a log line. A row is sent at once; if the
 * hub does not accept it (down, breaker open, refused), the row is closed (FAILED, never sent later, so a stale code cannot arrive after a new one) and the
 * legacy OTP channel is used when one is configured, otherwise the send fails and the sign-in screen offers a retry. Once a row is final its code and phone
 * are removed from the outbox, so the database never keeps a code.
 */
export const COMMS_OTP_FLAG = 'account.otp_via_hub';
export const COMMS_OUTBOX_DDL = commsClient.COMMS_OUTBOX_DDL;
type Row = commsClient.CommsOutboxRow;

/** Postgres store for the commsClient dispatcher (the engine's reference DDL). Final rows keep only the opaque recipient ref and kind. */
export class PgCommsOutbox implements commsClient.CommsOutboxStore {
  constructor(private readonly pool: Pool) {}
  private row(r: Record<string, any>): Row {
    const ms = (d: Date | null) => (d ? new Date(d).getTime() : 0);
    return { id: r.id, orgId: r.org_id, idempotencyKey: r.idempotency_key, purpose: r.purpose, request: r.request, state: r.state, attempts: r.attempts, nextAttemptAt: ms(r.next_attempt_at), expiresAt: ms(r.expires_at), leaseUntil: ms(r.lease_until), communicationId: r.communication_id ?? undefined, acceptStatus: r.accept_status ?? undefined, lastError: r.last_error ?? undefined, createdAt: ms(r.created_at) };
  }
  async enqueue(row: Row) {
    const r = await this.pool.query(
      `INSERT INTO comms_outbox (id, org_id, idempotency_key, purpose, request, state, attempts, next_attempt_at, expires_at, lease_until, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8/1000.0),to_timestamp($9/1000.0),to_timestamp($10/1000.0),to_timestamp($11/1000.0))
       ON CONFLICT (org_id, idempotency_key) DO NOTHING RETURNING id`,
      [row.id, row.orgId, row.idempotencyKey, row.purpose, JSON.stringify(row.request), row.state, row.attempts, row.nextAttemptAt, row.expiresAt, row.leaseUntil, row.createdAt]);
    if (r.rowCount) return { id: row.id, duplicate: false };
    const d = await this.pool.query(`SELECT id FROM comms_outbox WHERE org_id=$1 AND idempotency_key=$2`, [row.orgId, row.idempotencyKey]);
    return { id: d.rows[0].id as string, duplicate: true };
  }
  async claimDue(now: number, limit: number, leaseMs: number) {
    const r = await this.pool.query(
      `UPDATE comms_outbox SET lease_until = to_timestamp(($1 + $3)/1000.0), updated_at = now()
        WHERE id IN (SELECT id FROM comms_outbox WHERE state='PENDING' AND next_attempt_at <= to_timestamp($1/1000.0) AND lease_until <= to_timestamp($1/1000.0)
                     ORDER BY next_attempt_at, created_at LIMIT $2 FOR UPDATE SKIP LOCKED)
        RETURNING *`, [now, limit, leaseMs]);
    return r.rows.map((x) => this.row(x));
  }
  async update(id: string, p: Partial<Row>) {
    const sets: string[] = []; const vals: unknown[] = [id];
    const add = (col: string, v: unknown, ts = false) => { vals.push(v); sets.push(`${col} = ${ts ? `to_timestamp($${vals.length}/1000.0)` : `$${vals.length}`}`); };
    if (p.state !== undefined) add('state', p.state);
    if (p.attempts !== undefined) add('attempts', p.attempts);
    if (p.nextAttemptAt !== undefined) add('next_attempt_at', p.nextAttemptAt, true);
    if (p.leaseUntil !== undefined) add('lease_until', p.leaseUntil, true);
    if (p.communicationId !== undefined) add('communication_id', p.communicationId);
    if (p.acceptStatus !== undefined) add('accept_status', p.acceptStatus);
    if (p.lastError !== undefined) add('last_error', p.lastError.slice(0, 200));
    // a final row never keeps the code or the phone number: only the opaque ref and kind of the recipient remain
    if (p.state && p.state !== 'PENDING') sets.push(`request = (request - 'variables') || jsonb_build_object('recipient', jsonb_build_object('ref', request->'recipient'->'ref', 'kind', request->'recipient'->'kind'))`);
    sets.push('updated_at = now()');
    await this.pool.query(`UPDATE comms_outbox SET ${sets.join(', ')} WHERE id = $1`, vals);
  }
  async get(id: string): Promise<Row | null> { const r = await this.pool.query(`SELECT * FROM comms_outbox WHERE id=$1`, [id]); return r.rows[0] ? this.row(r.rows[0]) : null; }
}

export interface HubOtpConfig { baseUrl: string; productKey: string; secret: string; orgId: string }

/** Hub settings from the environment, or null (then the legacy channel stays). The secret comes by reference only (KIORLY_COMMS_SECRET_REF, e.g. env:NAME; the legacy KIOREX_COMMS_* keys are still read as a fallback). */
export function hubOtpConfigFromEnv(raw: NodeJS.ProcessEnv = process.env): HubOtpConfig | null {
  const pick = (k: string) => raw[`KIORLY_COMMS_${k}`] || raw[`KIOREX_COMMS_${k}`]; // new key wins, legacy key is the fallback (12 Dec 2026)
  const env: NodeJS.ProcessEnv = { ...raw, KIORLY_COMMS_URL: pick('URL'), KIORLY_COMMS_PRODUCT_KEY: pick('PRODUCT_KEY'), KIORLY_COMMS_SECRET_REF: pick('SECRET_REF'), KIORLY_COMMS_ORG_ID: pick('ORG_ID') };
  const baseUrl = (env.KIORLY_COMMS_URL ?? '').trim(); const productKey = (env.KIORLY_COMMS_PRODUCT_KEY ?? '').trim();
  const secret = resolveSecretRef(env.KIORLY_COMMS_SECRET_REF, env);
  if (!/^https?:\/\/[^\s]+$/.test(baseUrl) || !productKey || !secret) return null;
  if (env.NODE_ENV === 'production' && !baseUrl.startsWith('https://')) return null;
  return { baseUrl, productKey, secret, orgId: (env.KIORLY_COMMS_ORG_ID ?? 'passport').trim() || 'passport' };
}

const fetchHttp: commsClient.CommsHttp = async (r) => {
  const res = await fetch(r.url, { method: r.method, headers: r.headers, ...(r.body !== undefined ? { body: r.body } : {}), signal: AbortSignal.timeout(r.timeoutMs) });
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), body: await res.text() };
};

export class HubOtpChannel implements OtpChannel {
  readonly name = 'hub';
  readonly store: PgCommsOutbox;
  readonly dispatcher: commsClient.CommsDispatcher;
  constructor(pool: Pool, private readonly cfg: HubOtpConfig, private readonly fallback?: OtpChannel, http: commsClient.CommsHttp = fetchHttp, now: () => number = Date.now) {
    this.store = new PgCommsOutbox(pool);
    const client = new commsClient.CommsClient({ baseUrl: cfg.baseUrl, productKey: cfg.productKey, secret: cfg.secret, http, now, timeoutMs: 4000, inlineRetries: 1 });
    this.dispatcher = new commsClient.CommsDispatcher(this.store, client, { now, batch: 10, baseMs: 1000, capMs: 30_000 });
  }
  async send(msg: OtpMessage): Promise<void> {
    const ref = `otp_${randomUUID()}`;
    const { id } = await this.dispatcher.enqueue({
      idempotencyKey: ref, orgId: this.cfg.orgId, purpose: 'OTP', templateKey: 'account.otp', locale: msg.locale,
      recipient: { ref, kind: 'PATIENT', phone: msg.phone }, variables: { code: msg.code }, consent: { basis: 'SECURITY' },
      expiresAt: new Date(Date.now() + msg.ttlMinutes * 60_000).toISOString(),
    });
    await this.dispatcher.tick();
    const row = await this.store.get(id);
    if (row?.state === 'SENT') return;
    // not accepted now: close the row so this code is never delivered late, then the legacy channel (if any)
    await this.store.update(id, { state: 'FAILED', leaseUntil: 0, lastError: `NOT_ACCEPTED:${row?.lastError ?? 'UNKNOWN'}` });
    if (this.fallback) return this.fallback.send(msg);
    throw new Error('OTP_HUB_NOT_ACCEPTED');
  }
}
