/**
 * FINAL-SEC-04 — Post-verify completion for Passport-mediated Keycloak phone OTP.
 *
 * After ownership is proven: mint a Passport session ticket, record explicit
 * Keycloak binding proposal (no auto-link by phone), and authorize a product client.
 * Live Keycloak consumer activation stays OFF; this closes the functional journey
 * for isolated / fixture evidence without unfinished Java SPI.
 */

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { OwnershipProof } from './keycloak-phone-otp.js';
import { otpErrorMessage, type OtpErrorCode } from './i18n-errors.js';

export type ProductAccessDecision =
  | {
      ok: true;
      clientId: string;
      audience: string;
      scopes: readonly string[];
      authorized: true;
    }
  | {
      ok: false;
      reason: 'client_not_allowed' | 'session_invalid';
      message: { en: string; ar: string };
    };

export interface PassportSessionTicket {
  sid: string;
  canonicalSub: string;
  phone: string;
  phoneVerified: true;
  realm: string;
  clientId: string;
  amr: readonly string[];
  acr: string;
  issuedAt: number;
  expiresAt: number;
  /** Opaque HMAC ticket — never log. */
  ticket: string;
}

export interface KeycloakBindingProposal {
  mode: 'explicit';
  autoLinkForbidden: true;
  provider: 'keycloak';
  issuer: string;
  subject: string;
  phoneVerified: true;
  phone: string;
  proofChallengeId: string;
}

export interface CompleteSignInInput {
  ownership: OwnershipProof;
  /** Product OIDC client id requesting access. */
  clientId: string;
  /** Canonical Passport subject (created upstream or supplied). */
  canonicalSub: string;
  /** Keycloak realm issuer (shape only until hosted KC is approved). */
  keycloakIssuer: string;
  /** Keycloak user subject for the explicit binding. */
  keycloakSubject: string;
  /** Allowed product clients for this isolated / consumer path. */
  allowedClients?: readonly string[];
  /** Default audience for product APIs. */
  audience?: string;
  scopes?: readonly string[];
  /** Session TTL seconds (default 15 min access-aligned). */
  sessionTtlSeconds?: number;
  now?: number;
}

export interface CompleteSignInResult {
  ok: true;
  phone: string;
  phoneVerified: true;
  canonicalSub: string;
  passportSession: PassportSessionTicket;
  keycloakBinding: KeycloakBindingProposal;
  productAccess: Extract<ProductAccessDecision, { ok: true }>;
}

function messages(code: OtpErrorCode): { en: string; ar: string } {
  return { en: otpErrorMessage('en', code), ar: otpErrorMessage('ar', code) };
}

function b64url(buf: Buffer): string {
  return buf.toString('base64url');
}

function safeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

const DEFAULT_CONSUMER_CLIENTS = [
  'kiorly-home',
  'kiorly-clinic',
  'kiorly-pharmacy-web',
  'kiorly-lab-web',
  'kiorly',
] as const;

/**
 * Completes the post-OTP journey without auto-linking by phone alone.
 */
export class KeycloakPhoneOtpCompletion {
  constructor(
    private readonly deps: {
      sessionSecret: string;
      /** Ownership proof verifier from KeycloakPhoneOtpEngine. */
      verifyOwnershipProof: (proof: OwnershipProof) => boolean;
      now?: () => number;
    },
  ) {
    if (!deps.sessionSecret || deps.sessionSecret.length < 16) {
      throw new Error('KeycloakPhoneOtpCompletion requires sessionSecret (>=16 chars)');
    }
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  mintPassportSession(args: {
    canonicalSub: string;
    ownership: OwnershipProof;
    clientId: string;
    ttlSeconds: number;
  }): PassportSessionTicket {
    const issuedAt = this.now();
    const expiresAt = issuedAt + args.ttlSeconds * 1000;
    const sid = randomUUID();
    const payload = [
      sid,
      args.canonicalSub,
      args.ownership.phone,
      args.ownership.realm,
      args.clientId,
      String(issuedAt),
      String(expiresAt),
    ].join('|');
    const sig = createHmac('sha256', this.deps.sessionSecret).update(`psess:${payload}`).digest();
    return {
      sid,
      canonicalSub: args.canonicalSub,
      phone: args.ownership.phone,
      phoneVerified: true,
      realm: args.ownership.realm,
      clientId: args.clientId,
      amr: ['otp'],
      acr: 'urn:kiorly:acr:phone_otp',
      issuedAt,
      expiresAt,
      ticket: `${b64url(Buffer.from(payload))}.${b64url(sig)}`,
    };
  }

  verifyPassportSessionTicket(ticket: string, expectedSid?: string): boolean {
    const parts = ticket.split('.');
    if (parts.length !== 2) return false;
    let payload: string;
    try {
      payload = Buffer.from(parts[0], 'base64url').toString('utf8');
    } catch {
      return false;
    }
    const [sid, , , , , , expStr] = payload.split('|');
    if (expectedSid && sid !== expectedSid) return false;
    const expiresAt = Number(expStr);
    if (!Number.isFinite(expiresAt) || expiresAt < this.now()) return false;
    const expected = createHmac('sha256', this.deps.sessionSecret).update(`psess:${payload}`).digest('base64url');
    return safeEqualStr(expected, parts[1]);
  }

  authorizeProduct(clientId: string, opts?: {
    allowedClients?: readonly string[];
    audience?: string;
    scopes?: readonly string[];
  }): ProductAccessDecision {
    const allowed = opts?.allowedClients ?? DEFAULT_CONSUMER_CLIENTS;
    if (!allowed.includes(clientId)) {
      return {
        ok: false,
        reason: 'client_not_allowed',
        message: {
          en: 'This application is not authorized for phone OTP sign-in.',
          ar: 'هذا التطبيق غير مصرّح له بتسجيل الدخول برمز الهاتف.',
        },
      };
    }
    return {
      ok: true,
      clientId,
      audience: opts?.audience ?? 'kiorly-api',
      scopes: opts?.scopes ?? ['openid', 'profile', 'phone'],
      authorized: true,
    };
  }

  /**
   * Full post-verify completion: Passport session + explicit Keycloak binding proposal + product access.
   * Never auto-links solely because phones match.
   */
  complete(input: CompleteSignInInput):
    | CompleteSignInResult
    | { ok: false; reason: OtpErrorCode | 'client_not_allowed'; message: { en: string; ar: string } } {
    if (!this.deps.verifyOwnershipProof(input.ownership)) {
      return { ok: false, reason: 'session_invalid', message: messages('session_invalid') };
    }
    if (input.ownership.realm === 'kiorly-workforce' || input.ownership.realm === 'kiorly-privileged') {
      return { ok: false, reason: 'realm_not_allowed', message: messages('realm_not_allowed') };
    }

    const productAccess = this.authorizeProduct(input.clientId, {
      allowedClients: input.allowedClients,
      audience: input.audience,
      scopes: input.scopes,
    });
    if (!productAccess.ok) {
      return {
        ok: false,
        reason: 'client_not_allowed',
        message: productAccess.message,
      };
    }

    const passportSession = this.mintPassportSession({
      canonicalSub: input.canonicalSub,
      ownership: input.ownership,
      clientId: input.clientId,
      ttlSeconds: input.sessionTtlSeconds ?? 900,
    });

    const keycloakBinding: KeycloakBindingProposal = {
      mode: 'explicit',
      autoLinkForbidden: true,
      provider: 'keycloak',
      issuer: input.keycloakIssuer,
      subject: input.keycloakSubject,
      phoneVerified: true,
      phone: input.ownership.phone,
      proofChallengeId: input.ownership.challengeId,
    };

    return {
      ok: true,
      phone: input.ownership.phone,
      phoneVerified: true,
      canonicalSub: input.canonicalSub,
      passportSession,
      keycloakBinding,
      productAccess,
    };
  }
}
