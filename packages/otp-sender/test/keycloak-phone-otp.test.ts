import { describe, expect, it, beforeEach } from 'vitest';
import {
  KeycloakPhoneOtpEngine,
  MemoryKeycloakPhoneOtpStore,
  DEFAULT_KEYCLOAK_PHONE_OTP_POLICY,
  PRIVILEGED_MFA_REALMS,
  randomSessionSecret,
  SyntheticOtpChannel,
  normalizePhone,
  otpErrorMessage,
  KEYCLOAK_PHONE_OTP_SPI_PACKAGING,
  KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
  isSpiProtocol,
  createOtpHandlers,
  LogChannel,
  maskPhone,
} from '../src/index.js';

const phoneLocal = '01000000001';
const phoneE164 = '+201000000001';
const ip = '203.0.113.10';

describe('phone normalization (Egypt)', () => {
  it('normalises local, national and E.164 forms with country code 20', () => {
    for (const raw of [phoneLocal, '1000000001', phoneE164, '00201000000001', '+20 100-000-0001']) {
      const r = normalizePhone(raw, { defaultCountryCallingCode: '20' });
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.e164).toBe(phoneE164);
        expect(r.countryCallingCode).toBe('20');
      }
    }
  });

  it('westernises Arabic-Indic digits', () => {
    const r = normalizePhone('٠١٠٠٠٠٠٠٠٠١');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.e164).toBe(phoneE164);
  });

  it('rejects empty / garbage', () => {
    expect(normalizePhone('').ok).toBe(false);
    expect(normalizePhone('abc').ok).toBe(false);
  });
});

describe('AR/EN errors', () => {
  it('returns locale copy without OTP values', () => {
    expect(otpErrorMessage('en', 'wrong', 3)).toContain('3');
    expect(otpErrorMessage('ar', 'wrong', 3)).toContain('3');
    expect(otpErrorMessage('en', 'locked')).not.toMatch(/\d{6}/);
    expect(otpErrorMessage('ar', 'invalid_phone')).toMatch(/هاتف|دولي/);
  });
});

describe('KeycloakPhoneOtpEngine (Passport-mediated, Cognito KA-02 parity)', () => {
  let store: MemoryKeycloakPhoneOtpStore;
  let channel: SyntheticOtpChannel;
  let audit: Array<{ type: string; data: Record<string, unknown> }>;
  let engine: KeycloakPhoneOtpEngine;

  beforeEach(() => {
    store = new MemoryKeycloakPhoneOtpStore();
    channel = new SyntheticOtpChannel();
    audit = [];
    engine = new KeycloakPhoneOtpEngine({
      store,
      channel,
      sessionSecret: randomSessionSecret(),
      activated: true,
      allowLiveMessaging: false,
      bypass: { nodeEnv: 'test', testNumbers: [phoneE164] },
      audit: (r) => {
        audit.push({ type: r.type, data: r.data });
      },
    });
  });

  it('refuses construction that allow-lists privileged MFA realms', () => {
    expect(
      () =>
        new KeycloakPhoneOtpEngine({
          store,
          channel,
          sessionSecret: randomSessionSecret(),
          activated: true,
          policy: { allowedRealms: ['kiorly-privileged'] },
        }),
    ).toThrow(/privileged MFA realm/);
  });

  it('stays inactive by default (Cognito remains consumer default)', async () => {
    const off = new KeycloakPhoneOtpEngine({
      store,
      channel,
      sessionSecret: randomSessionSecret(),
      activated: false,
    });
    const r = await off.request({ phone: phoneLocal, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('delivery_gated');
  });

  it('request → verify: phone ownership, single-use, secure session', async () => {
    const req = await engine.request({ phone: phoneLocal, ip, locale: 'ar', realm: 'kiorly-consumer' });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    expect(req.maskedPhone).toBe(maskPhone(phoneE164));
    expect(req.accountHint).toBe('accepted');
    expect(req.resendAfterSeconds).toBe(DEFAULT_KEYCLOAK_PHONE_OTP_POLICY.resendCooldownSeconds);

    const code = channel.lastCodeFor(phoneE164)!;
    expect(code).toMatch(/^\d{6}$/);

    const badSession = await engine.verify({
      challengeId: req.challengeId,
      sessionToken: 'tampered',
      code,
    });
    expect(badSession.ok).toBe(false);

    const ok = await engine.verify({
      challengeId: req.challengeId,
      sessionToken: req.session.token,
      code,
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.phone).toBe(phoneE164);
    expect(ok.phoneVerified).toBe(true);
    expect(ok.ownership.phoneVerified).toBe(true);
    expect(engine.verifyOwnershipProof(ok.ownership)).toBe(true);

    const reuse = await engine.verify({
      challengeId: req.challengeId,
      sessionToken: req.session.token,
      code,
    });
    expect(reuse.ok).toBe(false);
    if (!reuse.ok) expect(reuse.reason).toBe('already_used');
  });

  it('enforces expiry on the challenge and session', async () => {
    let now = Date.now();
    const secret = randomSessionSecret();
    const timed = new KeycloakPhoneOtpEngine({
      store,
      channel,
      sessionSecret: secret,
      activated: true,
      now: () => now,
      policy: { ttlSeconds: 60 },
      bypass: { nodeEnv: 'test', testNumbers: [phoneE164] },
    });
    const req = await timed.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    const code = channel.lastCodeFor(phoneE164)!;
    // Expire the stored challenge while keeping a freshly minted session for the same id.
    const ch = await store.getChallenge(req.challengeId);
    expect(ch).toBeTruthy();
    ch!.expiresAt = now - 1;
    await store.saveChallenge(ch!);
    const session = timed.mintSession(req.challengeId, now + 60_000);
    const v = await timed.verify({ challengeId: req.challengeId, sessionToken: session.token, code });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toBe('expired');
  });

  it('enforces resend cooldown and rotates code (single-use of old)', async () => {
    const secret = randomSessionSecret();
    const store2 = new MemoryKeycloakPhoneOtpStore();
    const ch2 = new SyntheticOtpChannel();
    let t = Date.now();
    const e2 = new KeycloakPhoneOtpEngine({
      store: store2,
      channel: ch2,
      sessionSecret: secret,
      activated: true,
      now: () => t,
      bypass: { nodeEnv: 'test', testNumbers: [phoneE164] },
    });
    const r2 = await e2.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    const oldCode = ch2.lastCodeFor(phoneE164)!;

    const early = await e2.resend({
      challengeId: r2.challengeId,
      sessionToken: r2.session.token,
      ip,
    });
    expect(early.ok).toBe(false);
    if (!early.ok) expect(early.reason).toBe('resend_cooldown');

    t += DEFAULT_KEYCLOAK_PHONE_OTP_POLICY.resendCooldownSeconds * 1000 + 5;
    const r3 = await e2.resend({ challengeId: r2.challengeId, sessionToken: r2.session.token, ip });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    const newCode = ch2.lastCodeFor(phoneE164)!;
    expect(newCode).not.toBe(oldCode);
    const oldTry = await e2.verify({
      challengeId: r2.challengeId,
      sessionToken: r3.session.token,
      code: oldCode,
    });
    expect(oldTry.ok).toBe(false);
    const newTry = await e2.verify({
      challengeId: r2.challengeId,
      sessionToken: r3.session.token,
      code: newCode,
    });
    expect(newTry.ok).toBe(true);
  });

  it('enforces attempt limits and lockout', async () => {
    const req = await engine.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    for (let i = 0; i < 5; i++) {
      const r = await engine.verify({
        challengeId: req.challengeId,
        sessionToken: req.session.token,
        code: '111111',
      });
      expect(r.ok).toBe(false);
      if (i < 4 && !r.ok) expect(r.reason).toBe('wrong');
      if (i === 4 && !r.ok) expect(r.reason).toBe('locked');
    }
  });

  it('enforces per-phone send rate limits', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await engine.request({
        phone: phoneE164,
        ip: `203.0.113.${i + 1}`,
        locale: 'en',
        realm: 'kiorly-consumer',
      });
      expect(r.ok).toBe(true);
    }
    const sixth = await engine.request({
      phone: phoneE164,
      ip: '203.0.113.99',
      locale: 'en',
      realm: 'kiorly-consumer',
    });
    expect(sixth.ok).toBe(false);
    if (!sixth.ok) expect(sixth.reason).toBe('phone_rate_limited');
  });

  it('refuses privileged realms and keeps workforce MFA boundaries', async () => {
    for (const realm of PRIVILEGED_MFA_REALMS) {
      const r = await engine.request({ phone: phoneE164, ip, locale: 'en', realm });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('realm_not_allowed');
    }
  });

  it('gates live messaging channels', async () => {
    const live = new LogChannel(() => {});
    // LogChannel is allowed as synthetic-class for tests; use a fake live name.
    const fakeLive = { name: 'hub', send: async () => {} };
    const gated = new KeycloakPhoneOtpEngine({
      store,
      channel: fakeLive,
      sessionSecret: randomSessionSecret(),
      activated: true,
      allowLiveMessaging: false,
    });
    const r = await gated.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('delivery_gated');
    expect(live.name).toBe('log');
  });

  it('audit records never contain OTP / secrets', async () => {
    const req = await engine.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    await engine.verify({
      challengeId: req.challengeId,
      sessionToken: req.session.token,
      code: channel.lastCodeFor(phoneE164)!,
    });
    const blob = JSON.stringify(audit);
    expect(blob).not.toMatch(/"code"/);
    expect(blob).not.toContain(channel.lastCodeFor(phoneE164) ?? '___');
    expect(blob).not.toMatch(/sessionSecret|proofToken|"hash"|"salt"/);
    expect(audit.some((a) => a.type === 'otp.request')).toBe(true);
    expect(audit.some((a) => a.type === 'otp.ownership.verified')).toBe(true);
  });

  it('enumeration resistance: success shape does not reveal account existence', async () => {
    const a = await engine.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    const b = await engine.request({
      phone: '+201099999999',
      ip: '203.0.113.50',
      locale: 'en',
      realm: 'kiorly-consumer',
    });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
      expect(a.accountHint).toBe(b.accountHint);
    }
  });

  it('canonical linking requires verified ownership proof and stays explicit', async () => {
    const req = await engine.request({
      phone: phoneE164,
      ip,
      locale: 'en',
      realm: 'kiorly-consumer',
      purpose: 'ownership',
    });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    const v = await engine.verify({
      challengeId: req.challengeId,
      sessionToken: req.session.token,
      code: channel.lastCodeFor(phoneE164)!,
    });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const link = engine.prepareCanonicalLink(v.ownership, {
      issuer: 'http://127.0.0.1:8088/realms/kiorly-consumer',
      subject: 'kc-sub-1',
      canonicalSub: 'passport-sub-1',
    });
    expect(link.ok).toBe(true);
    if (!link.ok) return;
    expect(link.link.autoLinkForbidden).toBe(true);
    expect(link.link.phoneVerified).toBe(true);
    expect(link.link.mode).toBe('explicit');
  });

  it('recovery purpose starts audited recovery without weakening MFA realms', async () => {
    const req = await engine.request({
      phone: phoneE164,
      ip,
      locale: 'en',
      realm: 'kiorly-consumer',
      purpose: 'recovery',
    });
    expect(req.ok).toBe(true);
    expect(audit.some((a) => a.type === 'otp.recovery.started')).toBe(true);
  });

  it('accepts 000000 only for seeded test numbers outside production', async () => {
    const req = await engine.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    const ok = await engine.verify({
      challengeId: req.challengeId,
      sessionToken: req.session.token,
      code: '000000',
    });
    expect(ok.ok).toBe(true);

    const prodStore = new MemoryKeycloakPhoneOtpStore();
    const prodCh = new SyntheticOtpChannel();
    const prod = new KeycloakPhoneOtpEngine({
      store: prodStore,
      channel: prodCh,
      sessionSecret: randomSessionSecret(),
      activated: true,
      bypass: { nodeEnv: 'production', testNumbers: [phoneE164] },
    });
    const r2 = await prod.request({ phone: phoneE164, ip, locale: 'en', realm: 'kiorly-consumer' });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    const bad = await prod.verify({
      challengeId: r2.challengeId,
      sessionToken: r2.session.token,
      code: '000000',
    });
    expect(bad.ok).toBe(false);
  });
});

describe('SPI packaging contract', () => {
  it('documents Passport-mediated as authoritative (Java stubs are not runtime auth)', () => {
    expect(isSpiProtocol(KEYCLOAK_PHONE_OTP_SPI_PROTOCOL)).toBe(true);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.authoritativePath).toBe('passport_mediated');
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.cognitoRemainsDefault).toBe(true);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.javaSpiCompiledInThisDrop).toBe(false);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.javaSpiProvidesRuntimeAuth).toBe(false);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.typescriptSpiClient).toBe(true);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.completeJourneyEndpoint).toBe(true);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.privilegedMfaWeakeningForbidden).toBe(true);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.messaging).toBe('synthetic_default_hub_flag_gated');
  });
});

describe('Cognito handlers still provide the reference challenge semantics', () => {
  it('define/create/verify remain available for Cognito default path', async () => {
    const channel = new LogChannel(() => {});
    const h = createOtpHandlers({ channel, bypass: { nodeEnv: 'test', testNumbers: [phoneE164] } });
    const defined = await h.defineAuthChallenge({
      request: { userAttributes: { phone_number: phoneE164 }, session: [] },
      response: {},
    });
    expect(defined.response.challengeName).toBe('CUSTOM_CHALLENGE');
  });
});
