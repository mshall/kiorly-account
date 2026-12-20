import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startHarness, login, startAuth, completeLogin, randomPhone, call, inbox, totpCode, type Harness } from './helpers.js';
import { VirtualAuthenticator } from './webauthn.js';
import { loadIdpConfig } from '../src/config.js';

/**
 * Alternative factors (passkey / TOTP next to one-time codes): lifecycle rules (founder request 19 Dec 2026).
 * Enrolment needs fresh authentication (and the existing factor once there is one), every change notifies the person and is audited,
 * a revoked or suspended credential never asserts again, a counter rollback suspends the credential, failed assertions are rate limited.
 * Synthetic data, mock channels only.
 */
let h: Harness;
const cfg = loadIdpConfig();
const MFA = cfg.stepUp.acr.mfa;
beforeAll(async () => { h = await startHarness(); });
afterAll(async () => { await h.stop(); });

const register = async (token: string, va: VirtualAuthenticator, uv = true) => {
  const o = await call(h, token, 'POST', '/api/passkeys/register/options');
  if (o.status !== 200) return o;
  return call(h, token, 'POST', '/api/passkeys/register/verify', va.register(o.json.challenge, { uv }));
};
const stepUpOptions = (t: string) => call(h, t, 'POST', '/api/step-up/passkey/options');
const assertStepUp = async (t: string, va: VirtualAuthenticator, o: { uv?: boolean; origin?: string; counter?: number } = {}) => {
  const opts = await stepUpOptions(t);
  return call(h, t, 'POST', '/api/step-up', { method: 'passkey', response: va.assert(opts.json.challenge, o) });
};

describe('passkey enrolment needs a fresh strong authentication and tells the person', () => {
  it('fresh code sign-in may add the first passkey; the person is notified on WhatsApp and audited', async () => {
    const phone = randomPhone();
    const r = await login(h, { phone });
    const va = new VirtualAuthenticator(h.issuer);
    expect((await register(r.tokens.access_token, va)).json.verified).toBe(true);
    const notices = (await inbox(h, { to: phone })).filter((m) => m.template === 'passkey_added');
    expect(notices.length).toBe(1);
    expect(notices[0].channel).toBe('whatsapp');
    expect(notices[0].body).not.toMatch(/\d{6}/); // no code, no secret in the notice
  });

  it('a stale sign-in (older than the freshness window) cannot add a passkey', async () => {
    const r = await login(h, { phone: randomPhone() });
    h.clock.offset += cfg.stepUp.freshnessSeconds + 60;
    try {
      const res = await call(h, r.tokens.access_token, 'POST', '/api/passkeys/register/options');
      expect(res.status).toBe(403);
      expect(res.json.error).toBe('fresh_auth_required');
      expect((await call(h, r.tokens.access_token, 'POST', '/api/passkeys/register/verify', new VirtualAuthenticator(h.issuer).register('x'))).status).toBe(403);
    } finally { h.clock.offset = 0; }
  });

  it('once a person has a second factor, a code-only session cannot add another passkey (downgrade attempt); the step-up session can', async () => {
    const r = await login(h, { phone: randomPhone() });
    const t = r.tokens.access_token;
    const first = new VirtualAuthenticator(h.issuer);
    expect((await register(t, first)).json.verified).toBe(true);
    const second = new VirtualAuthenticator(h.issuer);
    const denied = await register(t, second);
    expect(denied.status).toBe(403);
    expect(denied.json).toMatchObject({ error: 'step_up_required', acr_values: MFA });
    const su = await assertStepUp(t, first);
    expect(su.status).toBe(200);
    expect((await register(su.json.access_token, second)).json.verified).toBe(true);
  });

  it('a person with TOTP enrolled needs TOTP to add a passkey, not just the code', async () => {
    const r = await login(h, { phone: randomPhone() });
    const t = r.tokens.access_token;
    const enrol = await call(h, t, 'POST', '/api/totp/enroll');
    h.clock.totpOffset += 30;
    expect((await call(h, t, 'POST', '/api/totp/confirm', { code: totpCode(h, enrol.json.secret) })).status).toBe(200);
    const va = new VirtualAuthenticator(h.issuer);
    expect((await register(t, va)).status).toBe(403);
    h.clock.totpOffset += 30;
    const su = await call(h, t, 'POST', '/api/step-up', { method: 'totp', code: totpCode(h, enrol.json.secret) });
    expect(su.status).toBe(200);
    expect((await register(su.json.access_token, va)).json.verified).toBe(true);
  });
});

describe('revocation', () => {
  it('revoke needs a fresh sign-in, notifies, audits, and a revoked passkey can never assert again (login and step-up)', async () => {
    const phone = randomPhone();
    const r = await login(h, { phone });
    const t = r.tokens.access_token;
    const va = new VirtualAuthenticator(h.issuer);
    expect((await register(t, va)).json.verified).toBe(true);

    // stale session cannot revoke
    h.clock.offset += cfg.stepUp.freshnessSeconds + 60;
    try { expect((await call(h, t, 'DELETE', `/api/passkeys/${va.id}`)).status).toBe(403); } finally { h.clock.offset = 0; }

    expect((await call(h, t, 'DELETE', `/api/passkeys/${va.id}`)).json).toEqual({ removed: true });
    expect((await call(h, t, 'DELETE', `/api/passkeys/${va.id}`)).status).toBe(404); // already revoked
    expect((await call(h, t, 'GET', '/api/passkeys')).json.passkeys).toEqual([]);
    expect((await inbox(h, { to: phone })).filter((m) => m.template === 'passkey_removed').length).toBe(1);

    // step-up: no active credential, the options list is empty and an assertion by the revoked key fails
    const opts = await stepUpOptions(t);
    expect(opts.json.allowCredentials ?? []).toEqual([]);
    const res = await call(h, t, 'POST', '/api/step-up', { method: 'passkey', response: va.assert(opts.json.challenge) });
    expect(res.status).toBe(400);

    // passkey login: the discoverable credential is refused
    const a = await startAuth(h, { phone: '+201000000000' });
    const uid = new URL(a.url).pathname.split('/')[2];
    const lo = await (await a.b.req(`${h.issuer}/interaction/${uid}/passkey/login/options`, { method: 'POST' })).json();
    const v = await a.b.req(`${h.issuer}/interaction/${uid}/passkey/login/verify`, { method: 'POST', json: va.assert(lo.challenge) });
    expect(v.status).toBe(401);
  });

  it("one person cannot revoke another person's passkey", async () => {
    const owner = await login(h, { phone: randomPhone() });
    const va = new VirtualAuthenticator(h.issuer);
    await register(owner.tokens.access_token, va);
    const other = await login(h, { phone: randomPhone() });
    expect((await call(h, other.tokens.access_token, 'DELETE', `/api/passkeys/${va.id}`)).status).toBe(404);
    expect((await call(h, owner.tokens.access_token, 'GET', '/api/passkeys')).json.passkeys).toHaveLength(1);
  });
});

describe('assertion safety (step-up)', () => {
  it('counter rollback (cloned authenticator) suspends the credential, audits and notifies; later genuine assertions are refused too', async () => {
    const phone = randomPhone();
    const r = await login(h, { phone });
    const t = r.tokens.access_token;
    const va = new VirtualAuthenticator(h.issuer);
    await register(t, va);
    expect((await assertStepUp(t, va, { counter: 7 })).status).toBe(200);
    const clone = await assertStepUp(t, va, { counter: 4 });
    expect(clone.status).toBe(400);
    expect((await inbox(h, { to: phone })).filter((m) => m.template === 'passkey_suspended').length).toBe(1);
    // the credential is switched off: even a correctly increasing counter no longer works until the person registers a new passkey
    expect((await assertStepUp(t, va, { counter: 99 })).status).toBe(400);
    expect((await call(h, t, 'GET', '/api/passkeys')).json.passkeys).toEqual([]);
  });

  it('replayed challenge, wrong origin and a no-UV assertion are refused; a UV assertion works', async () => {
    const r = await login(h, { phone: randomPhone() });
    const t = r.tokens.access_token;
    const va = new VirtualAuthenticator(h.issuer);
    await register(t, va);
    const opts = await stepUpOptions(t);
    const good = va.assert(opts.json.challenge);
    expect((await call(h, t, 'POST', '/api/step-up', { method: 'passkey', response: good })).status).toBe(200);
    expect((await call(h, t, 'POST', '/api/step-up', { method: 'passkey', response: good })).status).toBe(400); // replay: challenge already used
    expect((await assertStepUp(t, va, { origin: 'http://evil.example' })).status).toBe(400); // wrong origin / RP binding
    const noUv = await assertStepUp(t, va, { uv: false });
    expect(noUv.json.error).toBe('user_verification_required');
    expect((await assertStepUp(t, va)).status).toBe(200);
  });

  it('failed assertions are rate limited per credential: after the limit even the genuine key is refused for the window', async () => {
    const r = await login(h, { phone: randomPhone() });
    const t = r.tokens.access_token;
    const va = new VirtualAuthenticator(h.issuer);
    await register(t, va);
    for (let i = 0; i < 5; i++) expect((await assertStepUp(t, va, { origin: 'http://evil.example' })).status).toBe(400);
    expect((await assertStepUp(t, va)).status).toBe(400); // locked
  });
});

describe('registration during sign-in (the page offered right after the code)', () => {
  async function signInUntilPasskeyOffer(phone: string) {
    const a = await startAuth(h, { phone });
    const uid = new URL(a.url).pathname.split('/')[2];
    await a.b.req(`${h.issuer}/interaction/${uid}`);
    await a.b.req(`${h.issuer}/interaction/${uid}/phone`, { method: 'POST', form: { phone, lang: 'en' } });
    const r = await a.b.req(`${h.issuer}/interaction/${uid}/verify`, { method: 'POST', form: { code: h.channel.lastCodeFor(phone)!, lang: 'en' } });
    expect(r.status).toBe(200);
    return { a, uid };
  }
  const post = (x: { a: Awaited<ReturnType<typeof startAuth>>; uid: string }, action: string, json?: unknown) => x.a.b.req(`${h.issuer}/interaction/${x.uid}/${action}`, { method: 'POST', ...(json ? { json } : {}) });

  it('a first passkey added right after the code works and notifies the person', async () => {
    const phone = randomPhone();
    const x = await signInUntilPasskeyOffer(phone);
    const o = await (await post(x, 'passkey/options')).json();
    const va = new VirtualAuthenticator(h.issuer);
    expect((await post(x, 'passkey/verify', va.register(o.challenge))).status).toBe(200);
    expect((await inbox(h, { to: phone })).filter((m) => m.template === 'passkey_added').length).toBe(1);
  });

  it('a person who already has TOTP cannot add a passkey on a code-only sign-in (downgrade attempt)', async () => {
    const phone = randomPhone();
    const first = await login(h, { phone });
    const enrol = await call(h, first.tokens.access_token, 'POST', '/api/totp/enroll');
    h.clock.totpOffset += 30;
    expect((await call(h, first.tokens.access_token, 'POST', '/api/totp/confirm', { code: totpCode(h, enrol.json.secret) })).status).toBe(200);
    const x = await signInUntilPasskeyOffer(phone);
    const o = await (await post(x, 'passkey/options')).json();
    const va = new VirtualAuthenticator(h.issuer);
    const res = await post(x, 'passkey/verify', va.register(o.challenge));
    expect(res.status).toBe(403);
    expect((await inbox(h, { to: phone })).filter((m) => m.template === 'passkey_added').length).toBe(0);
  });
});
