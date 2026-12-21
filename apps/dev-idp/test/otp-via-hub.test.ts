import http from 'node:http';
import { createHash, createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LogChannel } from '@kiorly/otp-sender';
import { CONTROL_PLANE_PRODUCT_KEY_HEADER } from '@kiorly/contracts';
import { createPool, dropSchema, migrate, type Pool } from '../src/db.js';
import { loadIdpConfig } from '../src/config.js';
import { OtpService } from '../src/otp.js';
import { HubOtpChannel, hubOtpConfigFromEnv } from '../src/comms-otp.js';

/**
 * ADR-101 F4b: Passport sign-in codes through the Kiorly hub (contracts 1.44.0, product kiorly-account, account.otp), from the durable comms_outbox,
 * by signed request only. A fake hub checks the product-key HMAC exactly as the hub does.
 */
const SECRET = 'comms_dev_secret_change_me_0123';
const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5433/kiorly_account';
const schema = `kx_otp_hub_${process.pid}`;
let pool: Pool; let hub: http.Server; let port = 0;
let mode: 'accept' | 'disabled' = 'accept';
const got: Array<{ body: any; idem: string; signatureOk: boolean }> = [];

beforeAll(async () => {
  pool = createPool(DB, schema); await migrate(pool, schema);
  hub = http.createServer((req, res) => {
    const chunks: Buffer[] = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8'); const h = req.headers;
      const canonical = `${h['x-kiorly-timestamp']}\n${h['x-kiorly-nonce']}\n${req.method}\n${(req.url ?? '').split('?')[0]}\n${createHash('sha256').update(raw).digest('hex')}`;
      const signatureOk = h['x-kiorly-signature'] === createHmac('sha256', SECRET).update(canonical).digest('base64url') && h[CONTROL_PLANE_PRODUCT_KEY_HEADER.toLowerCase()] === 'ff_kiorly-account_dev';
      const body = JSON.parse(raw); got.push({ body, idem: String(h['idempotency-key']), signatureOk });
      if (mode === 'disabled') { res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 'COMMS_DISABLED', message: 'off' })); return; }
      res.writeHead(202, { 'content-type': 'application/json' }).end(JSON.stringify({ communicationId: `cm_${got.length}`, idempotencyKey: body.idempotencyKey, status: 'ACCEPTED', plannedChannels: ['WHATSAPP', 'SMS'] }));
    });
  });
  await new Promise<void>((r) => hub.listen(0, '127.0.0.1', r)); port = (hub.address() as any).port;
});
afterAll(async () => { await dropSchema(pool, schema); await pool.end(); await new Promise((r) => hub.close(r)); });
beforeEach(async () => { got.length = 0; mode = 'accept'; await pool.query('DELETE FROM comms_outbox'); await pool.query('DELETE FROM otp_send_log'); });

const cfg = () => ({ baseUrl: `http://127.0.0.1:${port}`, productKey: 'ff_kiorly-account_dev', secret: SECRET, orgId: 'passport' });
const service = (channel: HubOtpChannel) => new OtpService(pool, loadIdpConfig(), channel, { nodeEnv: 'test', testNumbers: [] });
const outboxText = async () => (await pool.query(`SELECT request::text AS t, state, last_error FROM comms_outbox`)).rows as Array<{ t: string; state: string; last_error: string | null }>;

describe('Passport OTP through the Kiorly hub', () => {
  it('signed request with purpose OTP and template account.otp; the row is SENT and keeps neither the code nor the phone', async () => {
    const fallback = new LogChannel(() => {});
    const r = await service(new HubOtpChannel(pool, cfg(), fallback)).send({ interactionUid: 'i1', phone: '+201001234567', ip: '10.0.0.1', locale: 'ar' });
    expect(r.ok).toBe(true);
    expect(got).toHaveLength(1);
    const { body, idem, signatureOk } = got[0]!;
    expect(signatureOk).toBe(true);
    expect(body).toMatchObject({ orgId: 'passport', purpose: 'OTP', templateKey: 'account.otp', locale: 'ar', consent: { basis: 'SECURITY' }, recipient: { kind: 'PATIENT', phone: '+201001234567' } });
    expect(body.variables.code).toMatch(/^\d{6}$/);
    expect(idem).toBe(body.idempotencyKey); expect(body.idempotencyKey).toMatch(/^otp_/); expect(body.recipient.ref).toBe(body.idempotencyKey);
    expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now());
    expect(fallback.sent).toHaveLength(0);
    const rows = await outboxText();
    expect(rows).toHaveLength(1); expect(rows[0]!.state).toBe('SENT');
    expect(rows[0]!.t).not.toContain(body.variables.code); expect(rows[0]!.t).not.toContain('+201001234567');
  });

  it('hub refuses (COMMS_DISABLED): the row is closed, the legacy channel sends the same code, and nothing is sent later', async () => {
    mode = 'disabled';
    const fallback = new LogChannel(() => {});
    const ch = new HubOtpChannel(pool, cfg(), fallback);
    expect((await service(ch).send({ interactionUid: 'i2', phone: '+201001234568', ip: '10.0.0.2', locale: 'en' })).ok).toBe(true);
    expect(fallback.sent).toHaveLength(1);
    expect(fallback.sent[0]!.code).toBe(got[0]!.body.variables.code);
    const rows = await outboxText();
    expect(rows[0]!.state).toBe('FAILED'); expect(rows[0]!.t).not.toContain(fallback.sent[0]!.code); expect(rows[0]!.last_error ?? '').not.toContain(fallback.sent[0]!.code);
    mode = 'accept'; const before = got.length; await ch.dispatcher.tick(); expect(got.length).toBe(before);
  });

  it('hub down and no legacy channel: the send fails (the sign-in screen offers a retry) and the row is closed', async () => {
    const down = { ...cfg(), baseUrl: 'http://127.0.0.1:9' };
    const r = await service(new HubOtpChannel(pool, down)).send({ interactionUid: 'i3', phone: '+201001234569', ip: '10.0.0.3', locale: 'en' });
    expect(r).toMatchObject({ ok: false, reason: 'send_failed' });
    const rows = await outboxText();
    expect(rows[0]!.state).toBe('FAILED'); expect(rows[0]!.t).not.toContain('+201001234569');
  });

  it('configuration: secret by reference only (env:NAME, 16+ characters), base URL required, https in production; otherwise null and the legacy channel stays', () => {
    const base = { KIORLY_COMMS_URL: 'https://kx.example', KIORLY_COMMS_PRODUCT_KEY: 'ff_kiorly-account_dev', KIORLY_COMMS_SECRET_REF: 'env:KX_SECRET_COMMS_ACCOUNT', KX_SECRET_COMMS_ACCOUNT: SECRET };
    expect(hubOtpConfigFromEnv(base)).toMatchObject({ baseUrl: 'https://kx.example', orgId: 'passport' });
    expect(hubOtpConfigFromEnv({ ...base, KX_SECRET_COMMS_ACCOUNT: 'short' })).toBeNull();
    expect(hubOtpConfigFromEnv({ KIORLY_COMMS_URL: 'https://kx.example', KIORLY_COMMS_PRODUCT_KEY: 'k', KIORLY_COMMS_SECRET_REF: 'env:KX_SECRET_COMMS_ACCOUNT', KX_SECRET_COMMS_ACCOUNT: SECRET })).toMatchObject({ baseUrl: 'https://kx.example' }); // legacy keys still read
    expect(hubOtpConfigFromEnv({ ...base, KIORLY_COMMS_SECRET_REF: undefined })).toBeNull();
    expect(hubOtpConfigFromEnv({ ...base, KIORLY_COMMS_URL: '' })).toBeNull();
    expect(hubOtpConfigFromEnv({ ...base, KIORLY_COMMS_URL: 'http://kx.example', NODE_ENV: 'production' })).toBeNull();
  });
});
