import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { decodeJwt } from 'jose';
import { planAssignSeat, planOffboard, planStripSeatRoles, seatByEmail, seatEmailToClear, SEAT_CATALOG } from '../src/control-center-seats.js';
import { mfaGatedRoles } from '../src/mfa-policy.js';
import { loadIdpConfig } from '../src/config.js';
import { startHarness, login, randomPhone, call, opsLogin, type Harness } from './helpers.js';

const cfg = loadIdpConfig();
const MFA = cfg.stepUp.acr.mfa; const BASIC = cfg.stepUp.acr.basic;
const BASELINE = (cfg.mfaPolicy as { requiredForRoles: string[] }).requiredForRoles;

describe('Control Center seats (pure)', () => {
  it('catalog covers founder tops and department convention', () => {
    expect(seatByEmail('shall@kiorly.com')?.roles).toEqual(['platform_owner', 'super_admin']);
    expect(seatByEmail('admin.marketplace@kiorly.com')?.roles).toEqual(['marketplace_super_admin']);
    expect(seatByEmail('admin.ops@kiorly.com')?.roles).toEqual(['ops_admin']);
    expect(seatByEmail('admin.business.ops@kiorly.com')?.roles).toEqual(['kiorly_ops']);
    expect(SEAT_CATALOG.length).toBeGreaterThanOrEqual(20);
  });

  it('strip leaves patient when no other roles remain', () => {
    expect(planStripSeatRoles(['ops_admin'], ['ops_admin'])).toEqual(['patient']);
    expect(planStripSeatRoles(['ops_admin', 'finance'], ['ops_admin'])).toEqual(['finance']);
  });

  it('assign refuses marketplace + business mix without break-glass', () => {
    const bad = planAssignSeat(['marketplace_super_admin'], ['kiorly_ops']);
    expect(bad).toHaveProperty('conflicting');
    const ok = planAssignSeat(['patient'], ['ops_admin']);
    expect(ok).toEqual({ roles: ['ops_admin'] });
    const glass = planAssignSeat(['platform_owner', 'super_admin'], ['kiorly_admin']);
    expect(glass).toEqual({ roles: ['platform_owner', 'super_admin', 'kiorly_admin'] });
  });

  it('offboard removes every seat role; the seat e-mail leaves with the seat, a personal e-mail stays', () => {
    expect(planOffboard(['support', 'owner', 'patient'])).toEqual({ roles: ['owner', 'patient'], removed: ['support'] });
    expect(planOffboard(['platform_owner', 'super_admin'])).toEqual({ roles: ['patient'], removed: ['platform_owner', 'super_admin'] });
    expect(seatEmailToClear('Admin.Support@kiorly.com')).toBe('admin.support@kiorly.com');
    expect(seatEmailToClear('person@example.com')).toBeNull();
    expect(seatEmailToClear('admin.support@kiorly.com', 'admin.finance@kiorly.com')).toBeNull();
  });

  it('MFA gate: baseline roles are withheld from a token whose session is not acr=mfa', () => {
    expect(mfaGatedRoles(['finance', 'patient'], BASELINE, BASIC, MFA)).toEqual({ roles: ['patient'], withheld: ['finance'] });
    expect(mfaGatedRoles(['support'], BASELINE, undefined, MFA)).toEqual({ roles: ['patient'], withheld: ['support'] });
    expect(mfaGatedRoles(['finance'], BASELINE, MFA, MFA)).toEqual({ roles: ['finance'], withheld: [] });
    expect(mfaGatedRoles(['patient'], BASELINE, BASIC, MFA)).toEqual({ roles: ['patient'], withheld: [] });
  });
});

describe('Control Center seats + MFA enforcement (dev IdP)', () => {
  let h: Harness;
  beforeAll(async () => { h = await startHarness(); });
  beforeEach(async () => { h.clock.offset = 0; h.clock.totpOffset += 30; await fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' }); });
  afterAll(async () => { await h.stop(); });

  const refresh = (rt: string) => fetch(`${h.issuer}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: 'kiorex-web', refresh_token: rt }) });

  it('a basic session that gains an MFA-required role mid-session does not get it on refresh', async () => {
    const phone = randomPhone();
    const r = await login(h, { phone });
    expect(decodeJwt(r.tokens.access_token)).toMatchObject({ acr: BASIC, kx_roles: ['patient'] });
    await h.idp.pool.query(`UPDATE accounts SET roles='["finance","patient"]' WHERE phone=$1`, [phone]);
    const res = await refresh(r.tokens.refresh_token!);
    expect(res.status).toBe(200);
    const claims = decodeJwt((await res.json()).access_token);
    expect(claims.kx_roles).toEqual(['patient']);
    expect(claims.kx_mfa_required).toBe(true);
  });

  it('an MFA session keeps its privileged roles', async () => {
    const ops = await opsLogin(h);
    const claims = decodeJwt(ops.tokens.access_token);
    expect(claims.acr).toBe(MFA);
    expect(claims.kx_roles).toEqual(expect.arrayContaining(['ops_admin', 'super_admin']));
    expect(claims.kx_mfa_required).toBeUndefined();
  });

  it('reassign clears the seat e-mail from the previous holder; offboard strips roles, TOTP, e-mail and kills refresh tokens', async () => {
    const ops = await opsLogin(h);
    const t = ops.tokens.access_token;
    const a = randomPhone(); const b = randomPhone();
    await login(h, { phone: a }); await login(h, { phone: b });
    expect((await call(h, t, 'POST', '/api/ops/control-center-seats/reassign', { seatEmail: 'admin.support@kiorly.com', phone: a, note: 'new hire' })).status).toBe(200);
    const moved = await call(h, t, 'POST', '/api/ops/control-center-seats/reassign', { seatEmail: 'admin.support@kiorly.com', phone: b, note: 'a left the company' });
    expect(moved.status).toBe(200);
    const rowA = (await h.idp.pool.query(`SELECT roles, email FROM accounts WHERE phone=$1`, [a])).rows[0];
    expect(rowA).toMatchObject({ roles: ['patient'], email: null });

    // a holder whose role was set outside the seat API still holds a live refresh token
    const c = randomPhone();
    const cLogin = await login(h, { phone: c });
    await h.idp.pool.query(`UPDATE accounts SET roles='["support","patient"]', email='admin.support@kiorly.com', email_verified=true WHERE phone=$1`, [c]);
    await h.idp.pool.query(`INSERT INTO totp_credentials (sub, secret, confirmed_at) SELECT sub, 'JBSWY3DPEHPK3PXP', now() FROM accounts WHERE phone=$1`, [c]);
    const off = await call(h, t, 'POST', '/api/ops/control-center-seats/offboard', { phone: c, note: 'contract ended' });
    expect(off.status).toBe(200);
    expect(off.json).toMatchObject({ removed: ['support'], roles: ['patient'], email_cleared: true });
    const rowC = (await h.idp.pool.query(`SELECT a.roles, a.email, (SELECT count(*)::int FROM totp_credentials t WHERE t.sub=a.sub) AS totp FROM accounts a WHERE phone=$1`, [c])).rows[0];
    expect(rowC).toMatchObject({ roles: ['patient'], email: null, totp: 0 });
    expect((await refresh(cLogin.tokens.refresh_token!)).status).toBe(400);
  });

  it('offboard refuses the last platform owner, self, a non-holder and a missing reason; needs the owner role and step-up', async () => {
    const ops = await opsLogin(h);
    const t = ops.tokens.access_token;
    expect((await call(h, t, 'POST', '/api/ops/control-center-seats/offboard', { phone: '+201000009100', note: 'test' })).json.error).toBe('last_platform_owner');
    expect((await call(h, t, 'POST', '/api/ops/control-center-seats/offboard', { phone: '+201000000099', note: 'test' })).json.error).toBe('cannot_offboard_self');
    const p = randomPhone(); await login(h, { phone: p });
    expect((await call(h, t, 'POST', '/api/ops/control-center-seats/offboard', { phone: p, note: 'test' })).json.error).toBe('not_a_seat_holder');
    expect((await call(h, t, 'POST', '/api/ops/control-center-seats/offboard', { phone: p })).json.error).toBe('reason_required');
    const patient = await login(h, { phone: randomPhone() });
    expect((await call(h, patient.tokens.access_token, 'POST', '/api/ops/control-center-seats/offboard', { phone: p, note: 'test' })).status).toBe(403);
    h.clock.offset = cfg.stepUp.freshnessSeconds + 5;
    expect((await call(h, t, 'POST', '/api/ops/control-center-seats/offboard', { phone: p, note: 'test' })).json.error).toBe('step_up_required');
  });
});
