/**
 * Passport-mediated Keycloak phone OTP engine (FINAL-SEC-04 authoritative / KA-02).
 *
 * Cognito parity surface: TypeScript SPI client (or a future Keycloak JAR that
 * calls the same HTTP contract) posts to Passport; Passport owns challenge
 * state, Messaging Hub / synthetic delivery, rate limits, and ownership proofs.
 * Uncompiled Java stubs do not provide runtime auth.
 *
 * Privileged / workforce MFA is NOT replaced — only allow-listed realms
 * (default: kiorly-consumer) may use passwordless phone OTP as primary factor.
 *
 * Cognito remains the default operating IdP; this engine must stay inactive for
 * shared-env consumers until an admin enables Keycloak operating mode.
 */

import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { OtpChannel, OtpLocale } from './channels.js';
import {
  DEFAULT_OTP_POLICY,
  generateCode,
  hashCode,
  isDevBypass,
  maskPhone,
  newSalt,
  verifyCodeHash,
  type DevBypass,
  type OtpPolicy,
} from './core.js';
import { otpErrorMessage, type OtpErrorCode, type OtpErrorLocale } from './i18n-errors.js';
import { normalizePhone } from './phone.js';
import { assertSyntheticDeliveryOnly } from './synthetic-channel.js';

export interface KeycloakPhoneOtpPolicy extends OtpPolicy {
  maxSendsPerPhonePerHour: number;
  maxSendsPerIpPerHour: number;
  lockoutMinutesAfterExhaustedChallenge: number;
  /** Minimum seconds between resends for the same challenge session. */
  resendCooldownSeconds: number;
  /** Egypt launch default. */
  defaultCountryCallingCode: string;
  /**
   * Realms allowed to use passwordless phone OTP as primary factor.
   * Must NOT include privileged workforce MFA realms by default.
   */
  allowedRealms: readonly string[];
}

export const DEFAULT_KEYCLOAK_PHONE_OTP_POLICY: KeycloakPhoneOtpPolicy = {
  ...DEFAULT_OTP_POLICY,
  maxSendsPerPhonePerHour: 5,
  maxSendsPerIpPerHour: 20,
  lockoutMinutesAfterExhaustedChallenge: 15,
  resendCooldownSeconds: 30,
  defaultCountryCallingCode: '20',
  allowedRealms: ['kiorly-consumer'],
};

/** Realms that must keep TOTP / privileged MFA — phone OTP must not weaken them. */
export const PRIVILEGED_MFA_REALMS = ['kiorly-workforce', 'kiorly-privileged'] as const;

export type KeycloakOtpAuditEvent =
  | 'otp.request'
  | 'otp.request.denied'
  | 'otp.resend'
  | 'otp.resend.denied'
  | 'otp.verify.ok'
  | 'otp.verify.failed'
  | 'otp.recovery.started'
  | 'otp.ownership.verified'
  | 'otp.link.prepared';

export interface KeycloakOtpAuditRecord {
  type: KeycloakOtpAuditEvent;
  at: string;
  /** Never the clear OTP. */
  data: Record<string, unknown>;
}

export interface KeycloakPhoneOtpChallenge {
  id: string;
  phone: string;
  salt: string;
  hash: string;
  locale: OtpLocale;
  realm: string;
  ip: string;
  attempts: number;
  locked: boolean;
  expiresAt: number;
  verifiedAt: number | null;
  consumedAt: number | null;
  lastSentAt: number;
  createdAt: number;
  /** Recovery challenges prove ownership without minting a login session alone. */
  purpose: 'signin' | 'recovery' | 'ownership';
}

export interface OwnershipProof {
  phone: string;
  phoneVerified: true;
  verifiedAt: string;
  /** Opaque proof for Passport canonical linking — not a login token. */
  proofToken: string;
  realm: string;
  challengeId: string;
}

export interface SecureOtpSession {
  challengeId: string;
  token: string;
  expiresAt: number;
}

type StoreSendLog = { phone: string; ip: string; at: number };
type StoreLockout = { until: number };

export interface KeycloakPhoneOtpStore {
  getChallenge(id: string): Promise<KeycloakPhoneOtpChallenge | undefined>;
  saveChallenge(ch: KeycloakPhoneOtpChallenge): Promise<void>;
  countSends(col: 'phone' | 'ip', value: string, sinceMs: number): Promise<number>;
  recordSend(phone: string, ip: string, at: number): Promise<void>;
  getLockout(phone: string): Promise<StoreLockout | undefined>;
  setLockout(phone: string, until: number): Promise<void>;
}

/** In-memory store for unit tests / local synthetic runs. */
export class MemoryKeycloakPhoneOtpStore implements KeycloakPhoneOtpStore {
  readonly challenges = new Map<string, KeycloakPhoneOtpChallenge>();
  readonly sends: StoreSendLog[] = [];
  readonly lockouts = new Map<string, StoreLockout>();

  async getChallenge(id: string) {
    return this.challenges.get(id);
  }
  async saveChallenge(ch: KeycloakPhoneOtpChallenge) {
    this.challenges.set(ch.id, { ...ch });
  }
  async countSends(col: 'phone' | 'ip', value: string, sinceMs: number) {
    return this.sends.filter((s) => s[col] === value && s.at >= sinceMs).length;
  }
  async recordSend(phone: string, ip: string, at: number) {
    this.sends.push({ phone, ip, at });
  }
  async getLockout(phone: string) {
    return this.lockouts.get(phone);
  }
  async setLockout(phone: string, until: number) {
    this.lockouts.set(phone, { until });
  }
}

export interface KeycloakPhoneOtpEngineDeps {
  store: KeycloakPhoneOtpStore;
  channel: OtpChannel;
  /** HMAC secret for challenge session tokens — never log. */
  sessionSecret: string;
  policy?: Partial<KeycloakPhoneOtpPolicy>;
  bypass?: DevBypass;
  now?: () => number;
  audit?: (rec: KeycloakOtpAuditRecord) => void | Promise<void>;
  /**
   * When false (default), only synthetic/log channels may deliver.
   * Live Messaging Hub stays behind a separate gate.
   */
  allowLiveMessaging?: boolean;
  /**
   * When false (default), engine refuses to serve consumer traffic —
   * Cognito remains default; Keycloak phone OTP stays opt-in.
   */
  activated?: boolean;
}

export type RequestResult =
  | {
      ok: true;
      challengeId: string;
      session: SecureOtpSession;
      maskedPhone: string;
      expiresInSeconds: number;
      resendAfterSeconds: number;
      /** Enumeration-safe: same shape whether or not an account exists. */
      accountHint: 'accepted';
    }
  | {
      ok: false;
      reason: OtpErrorCode;
      retryAfterSeconds?: number;
      message: { en: string; ar: string };
    };

export type VerifyResult =
  | {
      ok: true;
      phone: string;
      phoneVerified: true;
      ownership: OwnershipProof;
      sessionConsumed: true;
    }
  | {
      ok: false;
      reason: OtpErrorCode;
      attemptsLeft?: number;
      retryAfterSeconds?: number;
      message: { en: string; ar: string };
    };

function messages(code: OtpErrorCode, attemptsLeft?: number): { en: string; ar: string } {
  return {
    en: otpErrorMessage('en', code, attemptsLeft),
    ar: otpErrorMessage('ar', code, attemptsLeft),
  };
}

function deny(reason: OtpErrorCode, extra?: { retryAfterSeconds?: number; attemptsLeft?: number }): Extract<RequestResult, { ok: false }> {
  return {
    ok: false,
    reason,
    retryAfterSeconds: extra?.retryAfterSeconds,
    message: messages(reason, extra?.attemptsLeft),
  };
}

function verifyDeny(
  reason: OtpErrorCode,
  extra?: { retryAfterSeconds?: number; attemptsLeft?: number },
): Extract<VerifyResult, { ok: false }> {
  return {
    ok: false,
    reason,
    attemptsLeft: extra?.attemptsLeft,
    retryAfterSeconds: extra?.retryAfterSeconds,
    message: messages(reason, extra?.attemptsLeft),
  };
}

function b64url(buf: Buffer): string {
  return buf.toString('base64url');
}

function safeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Passport-mediated Keycloak phone OTP with Cognito KA-02 parity controls.
 */
export class KeycloakPhoneOtpEngine {
  private readonly policy: KeycloakPhoneOtpPolicy;
  private readonly now: () => number;

  constructor(private readonly deps: KeycloakPhoneOtpEngineDeps) {
    this.policy = { ...DEFAULT_KEYCLOAK_PHONE_OTP_POLICY, ...deps.policy };
    this.now = deps.now ?? (() => Date.now());
    if (!deps.sessionSecret || deps.sessionSecret.length < 16) {
      throw new Error('KeycloakPhoneOtpEngine requires sessionSecret (>=16 chars)');
    }
    // Refuse accidental privileged-realm allow-lists that would weaken MFA.
    for (const realm of this.policy.allowedRealms) {
      if ((PRIVILEGED_MFA_REALMS as readonly string[]).includes(realm)) {
        throw new Error(`KeycloakPhoneOtpEngine must not allow privileged MFA realm as passwordless primary: ${realm}`);
      }
    }
  }

  /** Whether this bridge is activated for consumer traffic (default OFF). */
  get isActivated(): boolean {
    return this.deps.activated === true;
  }

  private async audit(type: KeycloakOtpAuditEvent, data: Record<string, unknown>): Promise<void> {
    const sanitized = { ...data };
    for (const k of Object.keys(sanitized)) {
      if (/code|otp|secret|hash|salt|token|proof/i.test(k) && k !== 'challengeId' && k !== 'maskedPhone') {
        delete sanitized[k];
      }
    }
    // Never persist clear codes even if a caller slipped them in.
    delete sanitized.code;
    delete sanitized.otp;
    delete sanitized.challengeAnswer;
    await this.deps.audit?.({ type, at: new Date(this.now()).toISOString(), data: sanitized });
  }

  mintSession(challengeId: string, expiresAt: number): SecureOtpSession {
    const payload = `${challengeId}.${expiresAt}`;
    const sig = createHmac('sha256', this.deps.sessionSecret).update(payload).digest();
    return { challengeId, token: `${b64url(Buffer.from(payload))}.${b64url(sig)}`, expiresAt };
  }

  verifySession(token: string, challengeId: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    let payload: string;
    try {
      payload = Buffer.from(parts[0], 'base64url').toString('utf8');
    } catch {
      return false;
    }
    const [id, expStr] = payload.split('.');
    if (id !== challengeId) return false;
    const expiresAt = Number(expStr);
    if (!Number.isFinite(expiresAt) || expiresAt < this.now()) return false;
    const expected = createHmac('sha256', this.deps.sessionSecret).update(payload).digest();
    let got: Buffer;
    try {
      got = Buffer.from(parts[1], 'base64url');
    } catch {
      return false;
    }
    return expected.length === got.length && timingSafeEqual(expected, got);
  }

  private mintOwnershipProof(ch: KeycloakPhoneOtpChallenge): OwnershipProof {
    const verifiedAt = new Date(ch.verifiedAt ?? this.now()).toISOString();
    const body = `${ch.id}|${ch.phone}|${verifiedAt}|${ch.realm}`;
    const proofToken = b64url(
      Buffer.from(
        JSON.stringify({
          v: 1,
          body,
          sig: createHmac('sha256', this.deps.sessionSecret).update(`own:${body}`).digest('base64url'),
        }),
      ),
    );
    return {
      phone: ch.phone,
      phoneVerified: true,
      verifiedAt,
      proofToken,
      realm: ch.realm,
      challengeId: ch.id,
    };
  }

  verifyOwnershipProof(proof: OwnershipProof): boolean {
    try {
      const raw = JSON.parse(Buffer.from(proof.proofToken, 'base64url').toString('utf8')) as {
        v: number;
        body: string;
        sig: string;
      };
      if (raw.v !== 1 || typeof raw.body !== 'string' || typeof raw.sig !== 'string') return false;
      const expected = createHmac('sha256', this.deps.sessionSecret).update(`own:${raw.body}`).digest('base64url');
      if (!safeEqualStr(expected, raw.sig)) return false;
      const [id, phone, verifiedAt, realm] = raw.body.split('|');
      return (
        id === proof.challengeId &&
        phone === proof.phone &&
        verifiedAt === proof.verifiedAt &&
        realm === proof.realm &&
        proof.phoneVerified === true
      );
    } catch {
      return false;
    }
  }

  /**
   * Prepare an explicit canonical-link proposal after verified ownership.
   * Never auto-links by phone alone (IDP-02).
   */
  prepareCanonicalLink(proof: OwnershipProof, opts: { issuer: string; subject: string; canonicalSub: string }) {
    if (!this.verifyOwnershipProof(proof)) {
      return { ok: false as const, reason: 'session_invalid' as const, message: messages('session_invalid') };
    }
    return {
      ok: true as const,
      link: {
        mode: 'explicit' as const,
        autoLinkForbidden: true,
        phoneVerified: true as const,
        phone: proof.phone,
        issuer: opts.issuer,
        subject: opts.subject,
        canonicalSub: opts.canonicalSub,
        proofChallengeId: proof.challengeId,
      },
    };
  }

  async request(args: {
    phone: string;
    ip: string;
    locale: OtpLocale;
    realm: string;
    purpose?: 'signin' | 'recovery' | 'ownership';
  }): Promise<RequestResult> {
    if (!this.isActivated) {
      await this.audit('otp.request.denied', { reason: 'delivery_gated', activated: false });
      return deny('delivery_gated');
    }

    const purpose = args.purpose ?? 'signin';
    if (!this.policy.allowedRealms.includes(args.realm)) {
      await this.audit('otp.request.denied', { reason: 'realm_not_allowed', realm: args.realm });
      return deny('realm_not_allowed');
    }
    if ((PRIVILEGED_MFA_REALMS as readonly string[]).includes(args.realm)) {
      await this.audit('otp.request.denied', { reason: 'realm_not_allowed', realm: args.realm });
      return deny('realm_not_allowed');
    }

    const norm = normalizePhone(args.phone, { defaultCountryCallingCode: this.policy.defaultCountryCallingCode });
    if (!norm.ok) {
      await this.audit('otp.request.denied', { reason: 'invalid_phone' });
      return deny('invalid_phone');
    }
    const phone = norm.e164;

    const lock = await this.deps.store.getLockout(phone);
    if (lock && lock.until > this.now()) {
      const retryAfterSeconds = Math.ceil((lock.until - this.now()) / 1000);
      await this.audit('otp.request.denied', { reason: 'locked', phone: maskPhone(phone), retryAfterSeconds });
      return deny('locked', { retryAfterSeconds });
    }

    const hourAgo = this.now() - 3_600_000;
    if ((await this.deps.store.countSends('phone', phone, hourAgo)) >= this.policy.maxSendsPerPhonePerHour) {
      await this.audit('otp.request.denied', { reason: 'phone_rate_limited', phone: maskPhone(phone) });
      return deny('phone_rate_limited', { retryAfterSeconds: 3600 });
    }
    if ((await this.deps.store.countSends('ip', args.ip, hourAgo)) >= this.policy.maxSendsPerIpPerHour) {
      await this.audit('otp.request.denied', { reason: 'ip_rate_limited' });
      return deny('ip_rate_limited', { retryAfterSeconds: 3600 });
    }

    try {
      assertSyntheticDeliveryOnly(this.deps.channel, { allowLiveMessaging: this.deps.allowLiveMessaging });
    } catch {
      await this.audit('otp.request.denied', { reason: 'delivery_gated' });
      return deny('delivery_gated');
    }

    const code = generateCode(this.policy.codeLength);
    const salt = newSalt();
    const id = randomUUID();
    const expiresAt = this.now() + this.policy.ttlSeconds * 1000;
    const ch: KeycloakPhoneOtpChallenge = {
      id,
      phone,
      salt,
      hash: hashCode(code, salt),
      locale: args.locale,
      realm: args.realm,
      ip: args.ip,
      attempts: 0,
      locked: false,
      expiresAt,
      verifiedAt: null,
      consumedAt: null,
      lastSentAt: this.now(),
      createdAt: this.now(),
      purpose,
    };

    await this.deps.store.recordSend(phone, args.ip, this.now());
    await this.deps.store.saveChallenge(ch);

    try {
      await this.deps.channel.send({
        phone,
        code,
        locale: args.locale,
        ttlMinutes: Math.ceil(this.policy.ttlSeconds / 60),
      });
    } catch {
      await this.audit('otp.request.denied', { reason: 'send_failed', phone: maskPhone(phone), challengeId: id });
      return deny('send_failed');
    }

    const session = this.mintSession(id, expiresAt);
    await this.audit(purpose === 'recovery' ? 'otp.recovery.started' : 'otp.request', {
      phone: maskPhone(phone),
      challengeId: id,
      realm: args.realm,
      purpose,
      countryCallingCode: norm.countryCallingCode,
      accountHint: 'accepted',
    });

    // Enumeration resistance: always the same success shape (no account existence bit).
    return {
      ok: true,
      challengeId: id,
      session,
      maskedPhone: maskPhone(phone),
      expiresInSeconds: this.policy.ttlSeconds,
      resendAfterSeconds: this.policy.resendCooldownSeconds,
      accountHint: 'accepted',
    };
  }

  async resend(args: { challengeId: string; sessionToken: string; ip: string }): Promise<RequestResult> {
    if (!this.isActivated) return deny('delivery_gated');
    if (!this.verifySession(args.sessionToken, args.challengeId)) {
      await this.audit('otp.resend.denied', { reason: 'session_invalid', challengeId: args.challengeId });
      return deny('session_invalid');
    }
    const ch = await this.deps.store.getChallenge(args.challengeId);
    if (!ch || ch.consumedAt) {
      await this.audit('otp.resend.denied', { reason: 'no_challenge', challengeId: args.challengeId });
      return deny('no_challenge');
    }
    if (ch.locked) return deny('locked');
    if (ch.expiresAt < this.now()) return deny('expired');

    const waitMs = this.policy.resendCooldownSeconds * 1000 - (this.now() - ch.lastSentAt);
    if (waitMs > 0) {
      await this.audit('otp.resend.denied', {
        reason: 'resend_cooldown',
        challengeId: ch.id,
        phone: maskPhone(ch.phone),
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      });
      return deny('resend_cooldown', { retryAfterSeconds: Math.ceil(waitMs / 1000) });
    }

    const hourAgo = this.now() - 3_600_000;
    if ((await this.deps.store.countSends('phone', ch.phone, hourAgo)) >= this.policy.maxSendsPerPhonePerHour) {
      return deny('phone_rate_limited', { retryAfterSeconds: 3600 });
    }
    if ((await this.deps.store.countSends('ip', args.ip, hourAgo)) >= this.policy.maxSendsPerIpPerHour) {
      return deny('ip_rate_limited', { retryAfterSeconds: 3600 });
    }

    try {
      assertSyntheticDeliveryOnly(this.deps.channel, { allowLiveMessaging: this.deps.allowLiveMessaging });
    } catch {
      return deny('delivery_gated');
    }

    // Invalidate previous code (single-use of old value) by rotating salt/hash.
    const code = generateCode(this.policy.codeLength);
    const salt = newSalt();
    ch.salt = salt;
    ch.hash = hashCode(code, salt);
    ch.lastSentAt = this.now();
    ch.attempts = 0;
    await this.deps.store.recordSend(ch.phone, args.ip, this.now());
    await this.deps.store.saveChallenge(ch);

    try {
      await this.deps.channel.send({
        phone: ch.phone,
        code,
        locale: ch.locale,
        ttlMinutes: Math.ceil((ch.expiresAt - this.now()) / 60_000) || 1,
      });
    } catch {
      return deny('send_failed');
    }

    const session = this.mintSession(ch.id, ch.expiresAt);
    await this.audit('otp.resend', { phone: maskPhone(ch.phone), challengeId: ch.id, realm: ch.realm });
    return {
      ok: true,
      challengeId: ch.id,
      session,
      maskedPhone: maskPhone(ch.phone),
      expiresInSeconds: Math.max(1, Math.ceil((ch.expiresAt - this.now()) / 1000)),
      resendAfterSeconds: this.policy.resendCooldownSeconds,
      accountHint: 'accepted',
    };
  }

  async verify(args: { challengeId: string; sessionToken: string; code: string }): Promise<VerifyResult> {
    if (!this.isActivated) return verifyDeny('delivery_gated');
    if (!this.verifySession(args.sessionToken, args.challengeId)) {
      await this.audit('otp.verify.failed', { reason: 'session_invalid', challengeId: args.challengeId });
      return verifyDeny('session_invalid');
    }
    const ch = await this.deps.store.getChallenge(args.challengeId);
    if (!ch) {
      await this.audit('otp.verify.failed', { reason: 'no_challenge', challengeId: args.challengeId });
      return verifyDeny('no_challenge');
    }
    if (ch.consumedAt) return verifyDeny('already_used');
    if (ch.locked) return verifyDeny('locked');
    if (ch.expiresAt < this.now()) return verifyDeny('expired');

    const code = westernizeCode(args.code);
    if (!/^\d{4,10}$/.test(code)) {
      return verifyDeny('invalid', { attemptsLeft: this.policy.maxAttemptsPerChallenge - ch.attempts });
    }

    if (ch.attempts >= this.policy.maxAttemptsPerChallenge) {
      ch.locked = true;
      await this.deps.store.saveChallenge(ch);
      return verifyDeny('locked');
    }

    ch.attempts += 1;
    const bypassOk =
      !!this.deps.bypass && isDevBypass(ch.phone, code, this.deps.bypass);
    const good = bypassOk || verifyCodeHash(code, ch.salt, ch.hash);

    if (good) {
      ch.verifiedAt = this.now();
      ch.consumedAt = this.now(); // single-use
      await this.deps.store.saveChallenge(ch);
      const ownership = this.mintOwnershipProof(ch);
      await this.audit('otp.verify.ok', {
        phone: maskPhone(ch.phone),
        challengeId: ch.id,
        realm: ch.realm,
        purpose: ch.purpose,
      });
      await this.audit('otp.ownership.verified', {
        phone: maskPhone(ch.phone),
        challengeId: ch.id,
        realm: ch.realm,
      });
      return {
        ok: true,
        phone: ch.phone,
        phoneVerified: true,
        ownership,
        sessionConsumed: true,
      };
    }

    if (ch.attempts >= this.policy.maxAttemptsPerChallenge) {
      ch.locked = true;
      await this.deps.store.setLockout(
        ch.phone,
        this.now() + this.policy.lockoutMinutesAfterExhaustedChallenge * 60_000,
      );
      await this.deps.store.saveChallenge(ch);
      await this.audit('otp.verify.failed', {
        reason: 'locked',
        phone: maskPhone(ch.phone),
        challengeId: ch.id,
      });
      return verifyDeny('locked');
    }

    await this.deps.store.saveChallenge(ch);
    const attemptsLeft = this.policy.maxAttemptsPerChallenge - ch.attempts;
    await this.audit('otp.verify.failed', {
      reason: 'wrong',
      phone: maskPhone(ch.phone),
      challengeId: ch.id,
      attemptsLeft,
    });
    return verifyDeny('wrong', { attemptsLeft });
  }
}

function westernizeCode(raw: string): string {
  return raw
    .trim()
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
}

/** Dev helper: random session secret for local synthetic tests only. */
export function randomSessionSecret(): string {
  return randomBytes(32).toString('hex');
}

export type { OtpErrorCode, OtpErrorLocale };
