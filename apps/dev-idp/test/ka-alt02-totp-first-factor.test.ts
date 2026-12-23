import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { decodeJwt } from 'jose';
import { startHarness, login, startAuth, completeLogin, randomPhone, call, inbox, totpCode, seedOps, Browser, freshIp, type Harness } from './helpers.js';
import { loadIdpConfig, altFactorFlags, runtimeFromEnv } from '../src/config.js';
import { FAIL_PER_ID_PER_WINDOW, FAIL_PER_IP_PER_WINDOW, START_PER_ID_PER_HOUR } from '../src/totp-first-factor.js';

/**
 * TOTP as a first factor (founder decision 19 Dec 2026), flag account.totp_first_factor (OFF by default everywhere).
 * Enumeration safety: unknown number, number without an authenticator and number with one get the same response before the proof, the same failure at the proof,
 * the same lock-out, and the same sequence of database work on a failed proof. Single factor: basic level, never satisfies a step-up or a required-MFA rule.
 * Fixtures and mock channels only (virtual phone numbers, deterministic dev secrets): no real code, credential or message.
 */
let h: Harness;
const cfg = loadIdpConfig();
const MFA = cfg.stepUp.acr.mfa; const BASIC = cfg.stepUp.acr.basic;
beforeAll(async () => { h = await startHarness({ flags: { totpFirst: true } }); });
beforeEach(async () => { await fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' }); await h.idp.pool.query('DELETE FROM totp_first_attempts'); });
afterAll(async () => { await h.stop(); });

const next = () => { h.clock.totpOffset += 30; };
/** A counter key stores a phone number only when the number IS the value (optionally behind the id:/ip: prefix). Anchored on purpose: a random 32-hex hash can contain "20" followed by eight digits (FL-03 class), which an unanchored match would mistake for a number. */
const storesNumber = (k: string) => /^(?:id:|ip:)?\+?20\d{8,}$/.test(k);
const FORM = { lang: 'en' };

/** A patient with a confirmed authenticator. `enable` also switches sign-in with it on (fresh step-up through the authenticator itself, as the rule demands). */
async function patientWithTotp(enable: boolean) {
  const phone = randomPhone();
  const r = await login(h, { phone });
  const t = r.tokens.access_token;
  const e = await call(h, t, 'POST', '/api/totp/enroll');
  const secret = e.json.secret as string;
  next();
  expect((await call(h, t, 'POST', '/api/totp/confirm', { code: totpCode(h, secret) })).status).toBe(200);
  next();
  let stepped = t;
  if (enable) {
    const su = await call(h, t, 'POST', '/api/step-up', { method: 'totp', code: totpCode(h, secret) });
    expect(su.status).toBe(200);
    stepped = su.json.access_token;
    const on = await call(h, stepped, 'PUT', '/api/totp/first-factor', { enabled: true });
    expect(on.status).toBe(200);
    next();
  }
  return { phone, secret, token: t, steppedToken: stepped, sub: decodeJwt(t).sub as string };
}

/** Opens a sign-in and chooses the authenticator for a number. */
async function chooseAuthenticator(phone: string, ip = freshIp()) {
  const a = await startAuth(h, { phone, browser: new Browser(ip) });
  const uid = new URL(a.url).pathname.split('/')[2];
  await a.b.req(`${h.issuer}/interaction/${uid}`);
  const r = await a.b.req(`${h.issuer}/interaction/${uid}/phone`, { method: 'POST', form: { phone, mode: 'login', factor: 'totp', ...FORM } });
  return { a, uid, r, ip };
}
const prove = (c: Awaited<ReturnType<typeof chooseAuthenticator>>, code: string) => c.a.b.req(`${h.issuer}/interaction/${c.uid}/totp-first/verify`, { method: 'POST', form: { totp: code, ...FORM } });
/** The part of a page that must not differ between identifiers (the per-interaction uid is the only thing allowed to vary). */
const shape = async (r: Response, uid: string) => ({ status: r.status, retryAfter: r.headers.get('retry-after'), body: (await r.text()).split(uid).join('UID').replace(/nonce="[^"]*"/g, '') });

describe('storesNumber (the detector used by the key-storage check below)', () => {
  it('flags a stored number and does not fire on a hash that merely contains digits after "20" (regression: the unanchored pattern /\\+?20\\d{8,}/ matched this key by chance)', () => {
    const hashWithDigits = 'id:a20123456789bcdef0123456789abcde'; // 32 hex after id:, contains "20" + 9 digits
    expect(hashWithDigits).toMatch(/^id:[0-9a-f]{32}$/);
    expect(/\+?20\d{8,}/.test(hashWithDigits)).toBe(true); // the old, unanchored pattern fires on it
    expect(storesNumber(hashWithDigits)).toBe(false);
    for (const raw of ['+201001234567', '201001234567', 'id:+201001234567', 'id:201001234567']) expect(storesNumber(raw), raw).toBe(true);
  });
});

describe('flag: every alternative-factor surface is OFF by default and the old key is only an umbrella', () => {
  it('no flag source set: nothing is on; the umbrella alone switches nothing; a surface without the umbrella switches nothing', () => {
    expect(altFactorFlags(cfg, {})).toEqual({ passkeysEnabled: false, passkeySigninEnabled: false, stepUpAltFactorsEnabled: false, totpFirstFactorEnabled: false });
    expect(altFactorFlags(cfg, { KX_FLAG_ACCOUNT_PASSKEYS: 'true' })).toMatchObject({ passkeysEnabled: false, passkeySigninEnabled: false, stepUpAltFactorsEnabled: false, totpFirstFactorEnabled: false });
    expect(altFactorFlags(cfg, { KX_FLAG_ACCOUNT_TOTP_FIRST_FACTOR: 'true', KX_FLAG_ACCOUNT_PASSKEY_SIGNIN: 'true' })).toMatchObject({ passkeySigninEnabled: false, totpFirstFactorEnabled: false });
    expect(altFactorFlags(cfg, { KX_FLAG_ACCOUNT_PASSKEYS: 'true', KX_FLAG_ACCOUNT_TOTP_FIRST_FACTOR: 'true' })).toMatchObject({ totpFirstFactorEnabled: true, passkeySigninEnabled: false, stepUpAltFactorsEnabled: false });
    expect(runtimeFromEnv(cfg, {}).totpFirstFactorEnabled).toBe(false);
    expect(Object.fromEntries(['account.passkeys', 'account.passkey_signin', 'account.stepup_alt_factors', 'account.totp_first_factor'].map((k) => [k, cfg.flags[k]]))).toEqual({
      'account.passkeys': false, 'account.passkey_signin': false, 'account.stepup_alt_factors': false, 'account.totp_first_factor': false,
    });
  });

  it('with the flag OFF the authenticator choice is ignored: the normal code flow runs, and the switch route answers 404', async () => {
    const off = await startHarness(); // totpFirst off
    try {
      const phone = randomPhone();
      const a = await startAuth(off, { phone });
      const uid = new URL(a.url).pathname.split('/')[2];
      await a.b.req(`${off.issuer}/interaction/${uid}`);
      const r = await a.b.req(`${off.issuer}/interaction/${uid}/phone`, { method: 'POST', form: { phone, mode: 'login', factor: 'totp', ...FORM } });
      expect(r.status).toBe(200);
      expect(await r.text()).toContain('action="/interaction/' + uid + '/verify"'); // the code page
      expect(off.channel.lastCodeFor(phone)).toBeTruthy();
      const l = await login(off, { phone: randomPhone() });
      const res = await call(off, l.tokens.access_token, 'PUT', '/api/totp/first-factor', { enabled: true });
      expect(res.status).toBe(404);
      expect(res.json).toMatchObject({ error: 'feature_disabled', key: 'account.totp_first_factor' });
    } finally { await off.stop(); }
  });

  it('passkey surfaces are independent: sign-in off and step-up on (and the other way round)', async () => {
    const a = await startHarness({ flags: { signin: false, stepup: true } });
    try {
      const r = await login(a, { phone: randomPhone() });
      expect((await call(a, r.tokens.access_token, 'POST', '/api/step-up/passkey/options')).status).toBe(200);
      const s = await startAuth(a, { phone: randomPhone() });
      const iuid = new URL(s.url).pathname.split('/')[2];
      await s.b.req(`${a.issuer}/interaction/${iuid}`);
      const o = await s.b.req(`${a.issuer}/interaction/${iuid}/passkey/login/options`, { method: 'POST' });
      expect(o.status).toBe(404);
      expect(await o.json()).toMatchObject({ key: 'account.passkey_signin' });
    } finally { await a.stop(); }
    const b = await startHarness({ flags: { signin: true, stepup: false } });
    try {
      const r = await login(b, { phone: randomPhone() });
      const res = await call(b, r.tokens.access_token, 'POST', '/api/step-up/passkey/options');
      expect(res.status).toBe(404);
      expect(res.json).toMatchObject({ key: 'account.stepup_alt_factors' });
    } finally { await b.stop(); }
  });
});

describe('TOTP as the first factor: who may use it and how it is switched on', () => {
  it('switching it on needs a FRESH step-up; a code-only session is refused, and the person is told and audited', async () => {
    const phone = randomPhone();
    const r = await login(h, { phone });
    const t = r.tokens.access_token;
    const e = await call(h, t, 'POST', '/api/totp/enroll');
    next();
    await call(h, t, 'POST', '/api/totp/confirm', { code: totpCode(h, e.json.secret) });
    next();
    const denied = await call(h, t, 'PUT', '/api/totp/first-factor', { enabled: true });
    expect(denied.status).toBe(403);
    expect(denied.json).toMatchObject({ error: 'step_up_required', acr_values: MFA });
    const su = await call(h, t, 'POST', '/api/step-up', { method: 'totp', code: totpCode(h, e.json.secret) });
    expect((await call(h, su.json.access_token, 'PUT', '/api/totp/first-factor', { enabled: true })).status).toBe(200);
    expect((await call(h, su.json.access_token, 'GET', '/api/totp')).json.first_factor).toEqual({ available: true, enabled: true });
    const n = (await inbox(h, { to: phone })).filter((m) => m.template === 'totp_first_factor_enabled');
    expect(n.length).toBe(1);
    expect(n[0].body).not.toMatch(/\d{6}/);
    const types = (await h.idp.pool.query(`SELECT type FROM audit_events WHERE sub=$1`, [decodeJwt(t).sub])).rows.map((x) => x.type);
    expect(types).toContain('totp.first_factor.enabled');
  });

  it('a person without a confirmed authenticator cannot switch it on; a stale step-up cannot either', async () => {
    const r = await login(h, { phone: randomPhone() });
    expect((await call(h, r.tokens.access_token, 'PUT', '/api/totp/first-factor', { enabled: true })).json.error).toBe('not_enrolled');
    const p = await patientWithTotp(false);
    next();
    const su = await call(h, p.token, 'POST', '/api/step-up', { method: 'totp', code: totpCode(h, p.secret) });
    h.clock.offset += cfg.stepUp.freshnessSeconds + 60;
    try { expect([401, 403]).toContain((await call(h, su.json.access_token, 'PUT', '/api/totp/first-factor', { enabled: true })).status); } finally { h.clock.offset = 0; }
  });

  it('an account under a required-MFA rule can neither switch it on nor sign in with it, even if the row were forced on', async () => {
    const ops = seedOps(h);
    const a = await login(h, { clientId: 'kiorly-ops', phone: ops.phone, code: '000000' });
    const res = await call(h, a.tokens.access_token, 'PUT', '/api/totp/first-factor', { enabled: true });
    expect(res.status).toBe(409);
    expect(res.json.error).toBe('not_available_for_required_mfa');
    await h.idp.pool.query(`UPDATE totp_credentials SET first_factor_enabled=true WHERE sub=$1`, [decodeJwt(a.tokens.access_token).sub]);
    next();
    const c = await chooseAuthenticator(ops.phone);
    const r = await prove(c, totpCode(h, ops.totpSecret!));
    expect(r.status).toBe(400); // the generic failure
    expect(r.headers.get('location')).toBeNull();
    await h.idp.pool.query(`UPDATE totp_credentials SET first_factor_enabled=false WHERE sub=$1`, [decodeJwt(a.tokens.access_token).sub]);
  });
});

describe('TOTP as the first factor: sign-in, single-factor level, replay and downgrade', () => {
  it('a switched-on account signs in with the authenticator and no code is sent; the token is a single factor (acr basic, amr totp, no mfa)', async () => {
    const p = await patientWithTotp(true);
    const before = (await inbox(h, { to: p.phone })).filter((m) => m.data.code).length;
    const c = await chooseAuthenticator(p.phone);
    expect(c.r.status).toBe(200);
    const done = await prove(c, totpCode(h, p.secret));
    expect(done.status).toBe(303);
    const tokens = await completeLogin(h, c.a, done);
    const claims = decodeJwt(tokens.access_token);
    expect(claims.acr).toBe(BASIC);
    expect(claims.amr).toEqual(['totp']);
    expect(claims.amr).not.toContain('mfa');
    expect(decodeJwt(tokens.id_token)).toMatchObject({ acr: BASIC, amr: ['totp'] });
    expect((await inbox(h, { to: p.phone })).filter((m) => m.data.code).length).toBe(before); // nothing was sent
    // downgrade: it never satisfies a sensitive action, never switches a factor on, and cannot add a passkey (a second factor already exists)
    const sa = cfg.stepUp.sensitiveActions[0];
    expect((await call(h, tokens.access_token, 'GET', `/api/step-up/policy?action=${sa}`)).json.satisfied).toBe(false);
    expect((await call(h, tokens.access_token, 'PUT', '/api/totp/first-factor', { enabled: false })).status).toBe(200); // switching OFF needs only a fresh sign-in
    expect((await call(h, tokens.access_token, 'POST', '/api/passkeys/register/options')).status).toBe(403);
    const types = (await h.idp.pool.query(`SELECT type FROM audit_events WHERE sub=$1`, [p.sub])).rows.map((x) => x.type);
    expect(types).toEqual(expect.arrayContaining(['totp.first.verified', 'totp.first_factor.disabled']));
  });

  it('switching it on in a code-only session is refused after sign-in with the authenticator (the downgrade path)', async () => {
    const p = await patientWithTotp(true);
    const c = await chooseAuthenticator(p.phone);
    const tokens = await completeLogin(h, c.a, await prove(c, totpCode(h, p.secret)));
    const res = await call(h, tokens.access_token, 'PUT', '/api/totp/first-factor', { enabled: true });
    expect(res.status).toBe(403);
    expect(res.json.error).toBe('step_up_required');
  });

  it('a code is single-use: the same code cannot sign in twice, and a code spent at step-up cannot be used at sign-in', async () => {
    const p = await patientWithTotp(true);
    const code = totpCode(h, p.secret);
    const c1 = await chooseAuthenticator(p.phone);
    expect((await prove(c1, code)).status).toBe(303);
    const c2 = await chooseAuthenticator(p.phone);
    expect((await prove(c2, code)).status).toBe(400); // replay of the same time-step
    next();
    const spent = totpCode(h, p.secret);
    expect((await call(h, p.token, 'POST', '/api/step-up', { method: 'totp', code: spent })).status).toBe(200);
    const c3 = await chooseAuthenticator(p.phone);
    expect((await prove(c3, spent)).status).toBe(400);
  });

  it('a person who switched it off, or deleted the authenticator, is back on the code (generic failure)', async () => {
    const p = await patientWithTotp(true);
    expect((await call(h, p.token, 'PUT', '/api/totp/first-factor', { enabled: false })).status).toBe(200);
    next();
    const c = await chooseAuthenticator(p.phone);
    expect((await prove(c, totpCode(h, p.secret))).status).toBe(400);
  });

  it('"send me a code instead" runs the normal code flow for the same number, for a known and an unknown number alike (basic, amr otp)', async () => {
    const p = await patientWithTotp(true);
    for (const phone of [p.phone, randomPhone()]) {
      const c = await chooseAuthenticator(phone);
      const fb = await c.a.b.req(`${h.issuer}/interaction/${c.uid}/totp-first/fallback`, { method: 'POST', form: FORM });
      expect(fb.status).toBe(200);
      expect(await fb.text()).toContain(`/interaction/${c.uid}/verify`);
      const code = h.channel.lastCodeFor(phone)!;
      expect(code).toBeTruthy();
      const v = await c.a.b.req(`${h.issuer}/interaction/${c.uid}/verify`, { method: 'POST', form: { code, ...FORM } });
      if (phone !== p.phone) { // no account yet: exactly what the normal sign-in does after a verified code (create-account notice), nothing is created here
        expect(await v.text()).toContain(`/interaction/${c.uid}/create`);
        continue;
      }
      const fin = v.status === 200 ? await c.a.b.req(`${h.issuer}/interaction/${c.uid}/finish`, { method: 'POST', form: FORM }) : v;
      const tokens = await completeLogin(h, c.a, fin);
      expect(decodeJwt(tokens.access_token)).toMatchObject({ acr: BASIC, amr: ['otp'] });
    }
  });
});

describe('TOTP as the first factor: enumeration safety (unknown number, number without an authenticator, number with one)', () => {
  it('the page before the proof, the failed proof, and the lock-out are indistinguishable; so is the database work of a failed proof', async () => {
    const known = await patientWithTotp(true);
    const noTotp = randomPhone(); await login(h, { phone: noTotp });
    const unknown = randomPhone();
    const kinds = { known: known.phone, noTotp, unknown };

    const starts: Record<string, unknown> = {};
    const fails: Record<string, unknown> = {};
    const work: Record<string, string[]> = {};
    const chosen: Record<string, Awaited<ReturnType<typeof chooseAuthenticator>>> = {};
    for (const [k, phone] of Object.entries(kinds)) {
      chosen[k] = await chooseAuthenticator(phone);
      starts[k] = await shape(chosen[k].r, chosen[k].uid);
    }
    expect(starts.known).toEqual(starts.noTotp);
    expect(starts.known).toEqual(starts.unknown);
    expect((starts.known as { status: number }).status).toBe(200);

    for (const [k] of Object.entries(kinds)) {
      const pool = h.idp.pool as unknown as { query: (...a: unknown[]) => Promise<unknown> };
      const orig = pool.query.bind(pool);
      const seen: string[] = [];
      pool.query = (async (q: unknown, ...rest: unknown[]) => { seen.push(String(typeof q === 'string' ? q : (q as { text?: string }).text ?? '').replace(/\s+/g, ' ').slice(0, 60)); return orig(q, ...rest); }) as never;
      try { fails[k] = await shape(await prove(chosen[k], '123456'), chosen[k].uid); } finally { pool.query = orig as never; }
      work[k] = seen.filter((s) => !/oidc_payloads|FROM audit_events|INSERT INTO audit_events|audit_/i.test(s));
    }
    expect(fails.known).toEqual(fails.noTotp);
    expect(fails.known).toEqual(fails.unknown);
    expect((fails.known as { status: number }).status).toBe(400);
    expect(work.known).toEqual(work.noTotp);
    expect(work.known).toEqual(work.unknown);
    expect(work.known.some((s) => s.includes('totp_first_attempts'))).toBe(true);

    // lock-out after the per-identifier budget: the same for all three, and even the right code is refused for the owner
    const locked: Record<string, unknown> = {};
    for (const [k] of Object.entries(kinds)) {
      for (let i = 1; i < FAIL_PER_ID_PER_WINDOW; i++) await prove(chosen[k], '123456');
      const good = k === 'known' ? totpCode(h, known.secret) : '123456';
      locked[k] = await shape(await prove(chosen[k], good), chosen[k].uid);
    }
    expect(locked.known).toEqual(locked.noTotp);
    expect(locked.known).toEqual(locked.unknown);
    expect((locked.known as { status: number }).status).toBe(429);
  });

  it('the start step does no lookup: it only moves counters keyed by a hash of the identifier and by IP, and the start budget is the same for every number', async () => {
    const lookups: string[] = [];
    const pool = h.idp.pool as unknown as { query: (...a: unknown[]) => Promise<unknown> };
    const orig = pool.query.bind(pool);
    pool.query = (async (q: unknown, ...rest: unknown[]) => { lookups.push(String(typeof q === 'string' ? q : '')); return orig(q, ...rest); }) as never;
    const started = randomPhone();
    try { await chooseAuthenticator(started); } finally { pool.query = orig as never; }
    expect(lookups.some((q) => /FROM accounts|account_contacts|totp_credentials/.test(q))).toBe(false);
    const keys = (await h.idp.pool.query('SELECT DISTINCT key FROM totp_first_attempts')).rows.map((r) => r.key as string);
    expect(keys.every((k) => /^(id:[0-9a-f]{32}|ip:)/.test(k))).toBe(true);
    expect(keys.some((k) => storesNumber(k))).toBe(false); // the number itself is never stored
    expect(keys.some((k) => k.includes(started.replace(/\D/g, '')))).toBe(false); // nor the digits of the number this test started with

    const ip = freshIp();
    const known = await patientWithTotp(true);
    const res: number[] = [];
    for (let i = 0; i < START_PER_ID_PER_HOUR + 2; i++) res.push((await chooseAuthenticator(known.phone, ip)).r.status);
    const unk = randomPhone(); const res2: number[] = [];
    const ip2 = freshIp();
    for (let i = 0; i < START_PER_ID_PER_HOUR + 2; i++) res2.push((await chooseAuthenticator(unk, ip2)).r.status);
    expect(res).toEqual(res2);
    expect(res.slice(0, START_PER_ID_PER_HOUR).every((s) => s === 200)).toBe(true);
    expect(res.at(-1)).toBe(429);
  });

  it('per-IP failure budget: guessing across many numbers from one address is stopped for a fresh number too', async () => {
    const ip = freshIp();
    for (let i = 0; i < FAIL_PER_IP_PER_WINDOW; i++) {
      const c = await chooseAuthenticator(randomPhone(), ip);
      expect((await prove(c, '123456')).status).toBe(400);
    }
    const fresh = await chooseAuthenticator(randomPhone(), ip);
    expect((await prove(fresh, '123456')).status).toBe(429);
  });

  it('a wrong guess never touches the owner\'s own authenticator attempt counter (nobody can lock another person\'s second factor)', async () => {
    const p = await patientWithTotp(true);
    for (let i = 0; i < FAIL_PER_ID_PER_WINDOW + 2; i++) { const c = await chooseAuthenticator(p.phone); await prove(c, '123456'); }
    expect((await h.idp.pool.query(`SELECT count(*)::int AS n FROM totp_attempts WHERE key=$1`, [`sub:${p.sub}`])).rows[0].n).toBe(0);
    await h.idp.pool.query('DELETE FROM totp_first_attempts');
    next();
    expect((await call(h, p.token, 'POST', '/api/step-up', { method: 'totp', code: totpCode(h, p.secret) })).status).toBe(200); // step-up still works
  });

  it('malformed input: a bad number is refused the same way as in the normal flow, a non-digit code is a generic failure', async () => {
    const c = await chooseAuthenticator('not-a-number');
    expect(c.r.status).toBe(400);
    const d = await chooseAuthenticator(randomPhone());
    expect((await prove(d, 'abcdef')).status).toBe(400);
  });
});
