/**
 * FINAL-SEC-04 / IDP-B K04 — Isolated end-to-end Keycloak phone OTP journey.
 *
 * Authoritative path: Passport-mediated (OTP Engine + Messaging Hub synthetic channel
 * + TypeScript SPI client + canonical identity + Keycloak-shaped access token +
 * Passport session ticket + product access). Does not require a compiled Java SPI
 * or live Keycloak. Live messaging and production Keycloak infra stay BLOCKED_FOUNDER.
 *
 * Journey:
 * phone → normalize → OTP request → approved synthetic delivery → verify →
 * verified phone ownership → canonical identity → Keycloak-backed auth JWT →
 * Passport session → authorized product access.
 */

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK, type JWTVerifyGetKey } from 'jose';
import {
  KeycloakPhoneOtpCompletion,
  KeycloakPhoneOtpEngine,
  MemoryKeycloakPhoneOtpStore,
  PassportPhoneOtpSpiClient,
  SyntheticOtpChannel,
  normalizePhone,
  randomSessionSecret,
  type KeycloakOtpAuditRecord,
  type OwnershipProof,
} from '@kiorly/otp-sender';
import { CanonicalIdentityRegistry, IdentityLinkError } from '../identity-mapping.js';
import { createKeycloakAdapter } from '../adapters/keycloak.js';

export const ISOLATED_KEYCLOAK_ISSUER = 'http://127.0.0.1:8088/realms/kiorly-consumer';

export type JourneyStepId =
  | 'normalize'
  | 'otp_request'
  | 'delivery_approved'
  | 'otp_verify'
  | 'ownership'
  | 'canonical_identity'
  | 'keycloak_backed_auth'
  | 'passport_session'
  | 'product_access';

export interface JourneyStepEvidence {
  step: JourneyStepId;
  ok: boolean;
  detail?: Record<string, unknown>;
}

export interface KeycloakPhoneOtpE2EResult {
  ok: boolean;
  evidenceLabel: 'LOCAL_ISOLATED_RUN' | 'FIXTURE_TESTED';
  authoritativePath: 'passport_mediated';
  steps: JourneyStepEvidence[];
  phoneE164?: string;
  canonicalSub?: string;
  keycloakSubject?: string;
  keycloakAccessToken?: string;
  passportSessionSid?: string;
  productClientId?: string;
  audit: KeycloakOtpAuditRecord[];
  blockedFounder: Array<'live_messaging_activation' | 'production_keycloak_infra_approval'>;
  /** Never includes OTP / secrets. */
  summary: string;
}

export interface RunKeycloakPhoneOtpE2EOpts {
  phone: string;
  ip?: string;
  locale?: 'ar' | 'en';
  realm?: string;
  clientId?: string;
  /** Optional pre-created canonical sub. */
  canonicalSub?: string;
  /** When true, attempt auto-link by phone alone and expect refusal. */
  assertNoAutoLinkByPhone?: boolean;
  /** International calling-code cases (E.164 already international). */
  defaultCountryCallingCode?: string;
  evidenceLabel?: 'LOCAL_ISOLATED_RUN' | 'FIXTURE_TESTED';
}

type IsolatedKeys = {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  jwk: JWK;
  getKey: JWTVerifyGetKey;
};

async function mintIsolatedKeys(): Promise<IsolatedKeys> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  jwk.alg = 'RS256';
  jwk.use = 'sig';
  jwk.kid = 'k04-isolated-phone-otp';
  return {
    privateKey,
    publicKey,
    jwk,
    getKey: createLocalJWKSet({ keys: [jwk] }),
  };
}

async function mintKeycloakAccessToken(args: {
  privateKey: CryptoKey;
  issuer: string;
  subject: string;
  phone: string;
  clientId: string;
  audience?: string;
}): Promise<string> {
  return new SignJWT({
    client_id: args.clientId,
    token_use: 'access',
    phone_number: args.phone,
    phone_number_verified: true,
    amr: ['otp'],
    acr: 'urn:kiorly:acr:phone_otp',
    preferred_username: args.phone,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'k04-isolated-phone-otp' })
    .setIssuer(args.issuer)
    .setSubject(args.subject)
    .setAudience(args.audience ?? 'kiorly-api')
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(args.privateKey);
}

/**
 * Run the isolated Passport-mediated Keycloak phone OTP journey (synthetic delivery only).
 */
export async function runKeycloakPhoneOtpE2EJourney(
  opts: RunKeycloakPhoneOtpE2EOpts,
): Promise<KeycloakPhoneOtpE2EResult> {
  const audit: KeycloakOtpAuditRecord[] = [];
  const steps: JourneyStepEvidence[] = [];
  const ip = opts.ip ?? '203.0.113.40';
  const locale = opts.locale ?? 'en';
  const realm = opts.realm ?? 'kiorly-consumer';
  const clientId = opts.clientId ?? 'kiorly-home';
  const sessionSecret = randomSessionSecret();
  const store = new MemoryKeycloakPhoneOtpStore();
  const channel = new SyntheticOtpChannel();
  const engine = new KeycloakPhoneOtpEngine({
    store,
    channel,
    sessionSecret,
    activated: true,
    allowLiveMessaging: false,
    audit: (r) => {
      audit.push(r);
    },
  });
  const completion = new KeycloakPhoneOtpCompletion({
    sessionSecret,
    verifyOwnershipProof: (p) => engine.verifyOwnershipProof(p),
  });
  const registry = new CanonicalIdentityRegistry();
  const adapter = createKeycloakAdapter({ issuer: ISOLATED_KEYCLOAK_ISSUER, realm });
  adapter.assertPhoneOtpRequiresSpi();
  const bridgeMeta = adapter.phoneOtpBridge();

  const blockedFounder: KeycloakPhoneOtpE2EResult['blockedFounder'] = [
    'live_messaging_activation',
    'production_keycloak_infra_approval',
  ];

  // 1) Normalize
  const norm = normalizePhone(opts.phone, {
    defaultCountryCallingCode: opts.defaultCountryCallingCode ?? '20',
  });
  steps.push({
    step: 'normalize',
    ok: norm.ok,
    detail: norm.ok
      ? { e164: norm.e164, countryCallingCode: norm.countryCallingCode }
      : { reason: 'invalid_phone' },
  });
  if (!norm.ok) {
    return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'normalize failed');
  }

  // 2–4) OTP request + synthetic delivery + verify
  const req = await engine.request({
    phone: opts.phone,
    ip,
    locale,
    realm,
    purpose: 'signin',
  });
  steps.push({
    step: 'otp_request',
    ok: req.ok,
    detail: req.ok
      ? { challengeId: req.challengeId, maskedPhone: req.maskedPhone, accountHint: req.accountHint }
      : { reason: !req.ok ? req.reason : undefined },
  });
  if (!req.ok) {
    return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'otp request failed');
  }

  const code = channel.lastCodeFor(norm.e164);
  const delivered = typeof code === 'string' && /^\d{4,10}$/.test(code);
  steps.push({
    step: 'delivery_approved',
    ok: delivered,
    detail: { channel: channel.name, synthetic: true, liveMessaging: false },
  });
  if (!delivered) {
    return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'synthetic delivery missing');
  }

  const verified = await engine.verify({
    challengeId: req.challengeId,
    sessionToken: req.session.token,
    code: code!,
  });
  steps.push({
    step: 'otp_verify',
    ok: verified.ok,
    detail: verified.ok
      ? { phoneVerified: true, sessionConsumed: verified.sessionConsumed }
      : { reason: !verified.ok ? verified.reason : undefined },
  });
  if (!verified.ok) {
    return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'otp verify failed');
  }

  const ownership: OwnershipProof = verified.ownership;
  steps.push({
    step: 'ownership',
    ok: engine.verifyOwnershipProof(ownership) && ownership.phoneVerified === true,
    detail: { phone: ownership.phone, realm: ownership.realm, challengeId: ownership.challengeId },
  });

  // 5) Canonical identity + explicit Keycloak binding (no auto-link by phone)
  if (opts.assertNoAutoLinkByPhone !== false) {
    try {
      registry.rejectAutoLinkByAttributes({
        issuer: ISOLATED_KEYCLOAK_ISSUER,
        subject: 'would-auto-link',
        provider: 'keycloak',
        phone: ownership.phone,
      });
      steps.push({ step: 'canonical_identity', ok: false, detail: { reason: 'auto_link_not_rejected' } });
      return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'auto-link was not refused');
    } catch (e) {
      if (!(e instanceof IdentityLinkError) || e.code !== 'AUTO_LINK_FORBIDDEN') {
        steps.push({ step: 'canonical_identity', ok: false, detail: { reason: 'unexpected_auto_link_error' } });
        return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'auto-link error unexpected');
      }
    }
  }

  const identity = registry.createIdentity({
    sub: opts.canonicalSub,
    market: norm.countryCallingCode === '20' ? 'EG' : undefined,
  });
  const keycloakSubject = `kc-otp-${ownership.challengeId.slice(0, 8)}`;
  registry.linkBinding(identity.sub, {
    issuer: ISOLATED_KEYCLOAK_ISSUER,
    subject: keycloakSubject,
    provider: 'keycloak',
    status: 'active',
  });
  steps.push({
    step: 'canonical_identity',
    ok: true,
    detail: {
      canonicalSub: identity.sub,
      binding: { issuer: ISOLATED_KEYCLOAK_ISSUER, subject: keycloakSubject },
      autoLinkForbidden: true,
    },
  });

  // 6) Keycloak-backed auth (isolated RS256 JWT; hosted KC remains BLOCKED_FOUNDER)
  const keys = await mintIsolatedKeys();
  const keycloakAccessToken = await mintKeycloakAccessToken({
    privateKey: keys.privateKey,
    issuer: ISOLATED_KEYCLOAK_ISSUER,
    subject: keycloakSubject,
    phone: ownership.phone,
    clientId,
  });
  steps.push({
    step: 'keycloak_backed_auth',
    ok: typeof keycloakAccessToken === 'string' && keycloakAccessToken.split('.').length === 3,
    detail: {
      issuer: ISOLATED_KEYCLOAK_ISSUER,
      subject: keycloakSubject,
      amr: ['otp'],
      bridgeMode: bridgeMeta.mode,
      activatedByDefault: bridgeMeta.activatedByDefault,
    },
  });

  // 7–8) Passport session + product access
  const done = completion.complete({
    ownership,
    clientId,
    canonicalSub: identity.sub,
    keycloakIssuer: ISOLATED_KEYCLOAK_ISSUER,
    keycloakSubject,
  });
  if (!done.ok) {
    steps.push({ step: 'passport_session', ok: false, detail: { reason: done.reason } });
    steps.push({ step: 'product_access', ok: false, detail: { reason: done.reason } });
    return fail(steps, audit, blockedFounder, opts.evidenceLabel, 'completion failed');
  }

  const ticketOk = completion.verifyPassportSessionTicket(
    done.passportSession.ticket,
    done.passportSession.sid,
  );
  steps.push({
    step: 'passport_session',
    ok: ticketOk,
    detail: {
      sid: done.passportSession.sid,
      amr: done.passportSession.amr,
      acr: done.passportSession.acr,
      clientId: done.passportSession.clientId,
    },
  });
  steps.push({
    step: 'product_access',
    ok: done.productAccess.ok && done.productAccess.authorized,
    detail: {
      clientId: done.productAccess.clientId,
      audience: done.productAccess.audience,
      scopes: done.productAccess.scopes,
    },
  });

  const allOk = steps.every((s) => s.ok);
  return {
    ok: allOk,
    evidenceLabel: opts.evidenceLabel ?? 'LOCAL_ISOLATED_RUN',
    authoritativePath: 'passport_mediated',
    steps,
    phoneE164: ownership.phone,
    canonicalSub: identity.sub,
    keycloakSubject,
    keycloakAccessToken,
    passportSessionSid: done.passportSession.sid,
    productClientId: clientId,
    audit,
    blockedFounder,
    summary: allOk
      ? 'Passport-mediated Keycloak phone OTP E2E isolated run PASS (synthetic delivery; live messaging + prod KC infra BLOCKED_FOUNDER)'
      : 'Passport-mediated Keycloak phone OTP E2E isolated run FAIL',
  };
}

function fail(
  steps: JourneyStepEvidence[],
  audit: KeycloakOtpAuditRecord[],
  blockedFounder: KeycloakPhoneOtpE2EResult['blockedFounder'],
  evidenceLabel: RunKeycloakPhoneOtpE2EOpts['evidenceLabel'],
  summary: string,
): KeycloakPhoneOtpE2EResult {
  return {
    ok: false,
    evidenceLabel: evidenceLabel ?? 'LOCAL_ISOLATED_RUN',
    authoritativePath: 'passport_mediated',
    steps,
    audit,
    blockedFounder,
    summary,
  };
}

/** Evidence that the TypeScript SPI client is the supported SPI surface (not Java stubs). */
export function spiSurfaceEvidence(): {
  authoritativePath: 'passport_mediated';
  typescriptSpiClient: typeof PassportPhoneOtpSpiClient;
  javaSpiProvidesRuntimeAuth: false;
} {
  return {
    authoritativePath: 'passport_mediated',
    typescriptSpiClient: PassportPhoneOtpSpiClient,
    javaSpiProvidesRuntimeAuth: false,
  };
}
