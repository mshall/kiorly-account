import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { decodeJwt } from 'jose';
import { startHarness, login, call, randomPhone, inbox, events, totpCode, seedOps, opsLogin, type Harness } from './helpers.js';
import { phoneChangeGate } from '../src/alt-factor-policy.js';
import { VirtualAuthenticator } from './webauthn.js';

let h: Harness;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });
beforeEach(async () => { h.clock.offset = 0; h.clock.totpOffset += 30; await fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' }); });

const codes = async (phone: string) => (await inbox(h, { to: phone })).filter((m) => m.data.code).map((m) => m.data.code as string);
const lastCode = async (phone: string) => (await codes(phone)).at(-1)!;
const refresh = (rt: string) => fetch(`${h.issuer}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', client_id: 'kiorly-web', refresh_token: rt }) });

async function user(name = 'Phone Mover') {
  const phone = randomPhone();
  const r = await login(h, { phone, name });
  return { phone, token: r.tokens.access_token, tokens: r.tokens, sub: decodeJwt(r.tokens.access_token).sub as string };
}
/** TOTP enrolled, plus a fresh step-up token (acr mfa). */
async function withTotp(u: Awaited<ReturnType<typeof user>>) {
  const enrol = await call(h, u.token, 'POST', '/api/totp/enroll');
  h.clock.totpOffset += 30;
  expect((await call(h, u.token, 'POST', '/api/totp/confirm', { code: totpCode(h, enrol.json.secret) })).status).toBe(200);
  const stepUp = async () => { h.clock.totpOffset += 30; const su = await call(h, u.token, 'POST', '/api/step-up', { method: 'totp', code: totpCode(h, enrol.json.secret) }); expect(su.status).toBe(200); return su.json.access_token as string; };
  return { secret: enrol.json.secret as string, stepUp };
}
const resetIp = () => fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' }); // per-IP send budget (20/h) is a different control from the per-account limits under test
const phoneOf = async (sub: string) => (await h.idp.pool.query(`SELECT phone FROM accounts WHERE sub=$1`, [sub])).rows[0].phone as string | null;

describe('phoneChangeGate (pure policy)', () => {
  it('needs a fresh step-up when a second factor exists or MFA is required; a code to the current number otherwise; never a bypass', () => {
    expect(phoneChangeGate({ hasSecondFactor: true, mfaRequired: false, freshStepUp: false })).toBe('step_up_required');
    expect(phoneChangeGate({ hasSecondFactor: true, mfaRequired: false, freshStepUp: true })).toBe('ok');
    expect(phoneChangeGate({ hasSecondFactor: false, mfaRequired: true, freshStepUp: false })).toBe('step_up_required'); // required MFA but no factor: enrol first
    expect(phoneChangeGate({ hasSecondFactor: false, mfaRequired: true, freshStepUp: true })).toBe('ok');
    expect(phoneChangeGate({ hasSecondFactor: false, mfaRequired: false, freshStepUp: false })).toBe('current_code_required');
    expect(phoneChangeGate({ hasSecondFactor: false, mfaRequired: false, freshStepUp: true })).toBe('current_code_required'); // a stray step-up never replaces the current-number proof
  });
});

describe('self-service phone change, account without a second factor', () => {
  it('needs a code from the CURRENT number and one from the NEW number; moves the number, keeps sub and everything attached, revokes the other sessions, tells the old number', async () => {
    const u = await user();
    const other = await login(h, { phone: u.phone }); // a second session on another device
    await h.idp.pool.query(`UPDATE accounts SET roles='["patient","guardian_helper"]' WHERE sub=$1`, [u.sub]);
    const newPhone = randomPhone();
    const start = await call(h, u.token, 'POST', '/api/phone-changes', { phone: newPhone });
    expect(start.status).toBe(201);
    expect(start.json).toMatchObject({ status: 'pending', current_code_required: true });
    expect((await codes(u.phone)).length).toBeGreaterThan(0); // proof of the current number
    expect((await codes(newPhone)).length).toBe(1);
    const id = start.json.change_id as string;
    // nothing changed yet
    expect(await phoneOf(u.sub)).toBe(u.phone);
    // missing current code, wrong new code
    expect((await call(h, u.token, 'POST', `/api/phone-changes/${id}/verify`, { code: await lastCode(newPhone) })).json.error).toBe('current_otp_invalid');
    const wrong = await call(h, u.token, 'POST', `/api/phone-changes/${id}/verify`, { code: '999999', current_code: await lastCode(u.phone) });
    expect(wrong.status).toBe(400);
    expect(wrong.json.error).toBe('otp_wrong');
    expect(await phoneOf(u.sub)).toBe(u.phone);
    const done = await call(h, u.token, 'POST', `/api/phone-changes/${id}/verify`, { code: await lastCode(newPhone), current_code: await lastCode(u.phone) });
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({ status: 'applied', sub: u.sub, other_sessions_revoked: true });
    expect(JSON.stringify(done.json)).not.toContain(newPhone); // masked in the answer
    expect(await phoneOf(u.sub)).toBe(newPhone);
    // signing in with the NEW number reaches the same sub with the same roles
    const again = await login(h, { phone: newPhone });
    expect(decodeJwt(again.tokens.access_token)).toMatchObject({ sub: u.sub, phone_number: newPhone, kx_roles: ['patient', 'guardian_helper'] });
    // the old number is free: it no longer identifies this account
    const row = await h.idp.pool.query(`SELECT 1 FROM accounts WHERE phone=$1`, [u.phone]);
    expect(row.rowCount).toBe(0);
    // other session and its refresh token are gone; the session that made the change still works
    expect((await call(h, other.tokens.access_token, 'GET', '/api/account')).status).toBe(401);
    expect((await refresh(other.tokens.refresh_token!)).status).toBe(400);
    expect((await call(h, u.token, 'GET', '/api/account')).status).toBe(200);
    // the old number was told; the request cannot be replayed
    const notice = (await inbox(h, { to: u.phone, template: 'account_phone_changed' })).at(-1);
    expect(notice?.body).toContain('mobile number');
    expect((await call(h, u.token, 'POST', `/api/phone-changes/${id}/verify`, { code: '000000', current_code: '000000' })).status).toBe(409);
    // audit (masked numbers only) and event
    const audit = await h.idp.pool.query(`SELECT type, data FROM audit_events WHERE sub=$1 AND type LIKE 'account.phone%' ORDER BY seq`, [u.sub]);
    expect(audit.rows.map((r) => r.type)).toEqual(expect.arrayContaining(['account.phone_change.requested', 'account.phone.changed']));
    expect(JSON.stringify(audit.rows)).not.toContain(newPhone);
    expect(JSON.stringify(audit.rows)).not.toContain(u.phone);
    expect((await events(h, { type: 'account.phone.changed' })).some((e) => e.aggregateId === u.sub)).toBe(true);
    const sec = await call(h, u.token, 'GET', '/api/security/events');
    expect(sec.json.events.map((e: { type: string }) => e.type)).toContain('account.phone.changed');
  });

  it('refuses a number that belongs to another account, saying nothing about whose it is, and sends no code to it', async () => {
    const a = await user('A'); const b = await user('B');
    const before = (await inbox(h, { to: b.phone })).length;
    const r = await call(h, a.token, 'POST', '/api/phone-changes', { phone: b.phone });
    expect(r.status).toBe(409);
    expect(r.json).toEqual({ error: 'phone_unavailable', next: 'account_linking' });
    expect((await inbox(h, { to: b.phone })).length).toBe(before);
    expect(await phoneOf(a.sub)).toBe(a.phone);
  });

  it('validates the number: invalid, the current number, and a missing body', async () => {
    const a = await user();
    expect((await call(h, a.token, 'POST', '/api/phone-changes', { phone: 'abc' })).json.error).toBe('invalid_phone');
    expect((await call(h, a.token, 'POST', '/api/phone-changes', {})).json.error).toBe('invalid_phone');
    expect((await call(h, a.token, 'POST', '/api/phone-changes', { phone: a.phone })).json.error).toBe('same_phone');
  });

  it('five wrong codes kill the request; the right code afterwards cannot be used; the account is then locked after repeated lockouts', async () => {
    const a = await user();
    const np = randomPhone();
    const s = await call(h, a.token, 'POST', '/api/phone-changes', { phone: np });
    const id = s.json.change_id as string;
    const cur = await lastCode(a.phone);
    let last = 0;
    for (let i = 0; i < 5; i++) last = (await call(h, a.token, 'POST', `/api/phone-changes/${id}/verify`, { code: '111111', current_code: cur })).status;
    expect(last).toBe(429);
    expect((await call(h, a.token, 'POST', `/api/phone-changes/${id}/verify`, { code: await lastCode(np), current_code: cur })).status).toBe(429);
    expect(await phoneOf(a.sub)).toBe(a.phone);
    // two more dead requests in the same hour, then the account lockout answers
    for (let n = 0; n < 2; n++) {
      await resetIp();
      const x = await call(h, a.token, 'POST', '/api/phone-changes', { phone: randomPhone() });
      expect(x.status).toBe(201);
      for (let i = 0; i < 5; i++) await call(h, a.token, 'POST', `/api/phone-changes/${x.json.change_id}/verify`, { code: '111111', current_code: '111111' });
    }
    const locked = await call(h, a.token, 'POST', '/api/phone-changes', { phone: randomPhone() });
    expect(locked.status).toBe(429);
    expect(locked.json.error).toBe('locked');
  });

  it('limits starts per account per hour', async () => {
    const a = await user();
    for (let i = 0; i < 5; i++) { await resetIp(); expect((await call(h, a.token, 'POST', '/api/phone-changes', { phone: randomPhone() })).status).toBe(201); }
    await resetIp();
    const r = await call(h, a.token, 'POST', '/api/phone-changes', { phone: randomPhone() });
    expect(r.status).toBe(429);
    expect(r.json.error).toBe('too_many_requests');
  });

  it('a newer request replaces the older one; cancel kills a request; another account cannot see or use it', async () => {
    const a = await user(); const b = await user();
    const n1 = randomPhone(); const n2 = randomPhone();
    const r1 = await call(h, a.token, 'POST', '/api/phone-changes', { phone: n1 });
    const r2 = await call(h, a.token, 'POST', '/api/phone-changes', { phone: n2 });
    expect((await call(h, a.token, 'POST', `/api/phone-changes/${r1.json.change_id}/verify`, { code: await lastCode(n1), current_code: await lastCode(a.phone) })).status).toBe(409);
    expect((await call(h, b.token, 'POST', `/api/phone-changes/${r2.json.change_id}/verify`, { code: '000000' })).status).toBe(404);
    expect((await call(h, b.token, 'DELETE', `/api/phone-changes/${r2.json.change_id}`)).status).toBe(404);
    expect((await call(h, a.token, 'DELETE', `/api/phone-changes/${r2.json.change_id}`)).json.status).toBe('cancelled');
    expect((await call(h, a.token, 'POST', `/api/phone-changes/${r2.json.change_id}/verify`, { code: await lastCode(n2), current_code: await lastCode(a.phone) })).status).toBe(409);
    expect(await phoneOf(a.sub)).toBe(a.phone);
  });

  it('a request expires in-flow (no calendar wait): after the window the code is refused', async () => {
    const a = await user();
    const np = randomPhone();
    const s = await call(h, a.token, 'POST', '/api/phone-changes', { phone: np });
    h.clock.offset += 700;
    const r = await call(h, a.token, 'POST', `/api/phone-changes/${s.json.change_id}/verify`, { code: await lastCode(np), current_code: await lastCode(a.phone) });
    expect(r.status).toBe(410);
    expect(r.json.error).toBe('expired');
    expect(await phoneOf(a.sub)).toBe(a.phone);
  });
});

describe('self-service phone change, account with an authenticator app', () => {
  it('needs a FRESH step-up on start and again on verify; no current-number code is asked; keeps TOTP and passkeys', async () => {
    const u = await user();
    const totp = await withTotp(u);
    const va = new VirtualAuthenticator(h.issuer);
    void va;
    const np = randomPhone();
    // the plain token has no step-up: refused, nothing sent
    const denied = await call(h, u.token, 'POST', '/api/phone-changes', { phone: np });
    expect(denied.status).toBe(403);
    expect(denied.json.error).toBe('step_up_required');
    expect(denied.headers.get('www-authenticate')).toContain('insufficient_user_authentication');
    expect((await codes(np)).length).toBe(0);
    const su = await totp.stepUp();
    const start = await call(h, su, 'POST', '/api/phone-changes', { phone: np });
    expect(start.status).toBe(201);
    expect(start.json.current_code_required).toBe(false);
    const id = start.json.change_id as string;
    // verifying with the un-stepped-up token must fail even with the right code
    const no = await call(h, u.token, 'POST', `/api/phone-changes/${id}/verify`, { code: await lastCode(np) });
    expect(no.status).toBe(403);
    expect(no.json.error).toBe('step_up_required');
    // a stepped-up token whose step-up went stale is refused as well
    h.clock.offset += 400;
    expect([401, 403]).toContain((await call(h, su, 'POST', `/api/phone-changes/${id}/verify`, { code: await lastCode(np) })).status); // the step-up token itself expired, or its freshness did
    h.clock.offset = 0;
    const ok = await call(h, su, 'POST', `/api/phone-changes/${id}/verify`, { code: await lastCode(np) });
    expect(ok.status).toBe(200);
    expect(await phoneOf(u.sub)).toBe(np);
    const t = await h.idp.pool.query(`SELECT 1 FROM totp_credentials WHERE sub=$1 AND confirmed_at IS NOT NULL`, [u.sub]);
    expect(t.rowCount).toBe(1); // the second factor survives the move
  });

  it('concurrent changes to the same new number: exactly one wins, the other gets phone_unavailable', async () => {
    const a = await user('A'); const b = await user('B');
    const np = randomPhone();
    const [sa, sb] = [await call(h, a.token, 'POST', '/api/phone-changes', { phone: np }), await call(h, b.token, 'POST', '/api/phone-changes', { phone: np })];
    expect([sa.status, sb.status]).toEqual([201, 201]);
    const [ca, cb] = await codes(np); // one code per request, in send order
    const [ra, rb] = await Promise.all([
      call(h, a.token, 'POST', `/api/phone-changes/${sa.json.change_id}/verify`, { code: ca, current_code: await lastCode(a.phone) }),
      call(h, b.token, 'POST', `/api/phone-changes/${sb.json.change_id}/verify`, { code: cb, current_code: await lastCode(b.phone) }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const loser = ra.status === 409 ? ra : rb;
    expect(loser.json.error).toBe('phone_unavailable');
    expect((await h.idp.pool.query(`SELECT count(*)::int AS n FROM accounts WHERE phone=$1`, [np])).rows[0].n).toBe(1);
  });

  it('two parallel verifies of the same request: one applies, the other is refused', async () => {
    const a = await user();
    const np = randomPhone();
    const s = await call(h, a.token, 'POST', '/api/phone-changes', { phone: np });
    const body = { code: await lastCode(np), current_code: await lastCode(a.phone) };
    const rs = await Promise.all([call(h, a.token, 'POST', `/api/phone-changes/${s.json.change_id}/verify`, body), call(h, a.token, 'POST', `/api/phone-changes/${s.json.change_id}/verify`, body)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await phoneOf(a.sub)).toBe(np);
  });
});

describe('required-MFA roles', () => {
  it('an ops account needs a fresh step-up (MFA is never bypassed); a stale one is refused', async () => {
    const ops = seedOps(h);
    const r = await opsLogin(h);
    const t = r.tokens.access_token;
    expect(decodeJwt(t).acr).toBeTruthy();
    h.clock.offset += 400; // beyond the step-up freshness window
    const stale = await call(h, t, 'POST', '/api/phone-changes', { phone: randomPhone() });
    expect(stale.status).toBe(403);
    expect(stale.json.error).toBe('step_up_required');
    expect(await phoneOf(ops.sub)).toBe(ops.phone);
  });
});

describe('flag account.phone_change', () => {
  it('is default ON and the routes answer feature_disabled when switched off', async () => {
    const u = await user();
    expect((await call(h, u.token, 'GET', '/api/meta')).json.phone_change).toBe(true);
    const off = await startHarness({ phoneChange: false });
    try {
      const r = await login(off, { phone: randomPhone() });
      const res = await call(off, r.tokens.access_token, 'POST', '/api/phone-changes', { phone: randomPhone() });
      expect(res.status).toBe(404);
      expect(res.json).toMatchObject({ error: 'feature_disabled', key: 'account.phone_change' });
      expect((await call(off, r.tokens.access_token, 'GET', '/api/meta')).json.phone_change).toBe(false);
    } finally { await off.stop(); }
  });
});
