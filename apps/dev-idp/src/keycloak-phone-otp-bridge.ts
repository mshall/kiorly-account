/**
 * FINAL-GAP-08 — Passport HTTP bridge for Keycloak phone OTP (Passport-mediated).
 *
 * Thin Keycloak authenticator SPI posts here; Passport owns KA-02 controls via
 * `@kiorly/otp-sender` KeycloakPhoneOtpEngine. Cognito remains the default IdP.
 * Bridge stays OFF unless KEYCLOAK_PHONE_OTP_BRIDGE=1 (or activated:true in tests).
 * Live Messaging Hub stays behind account.otp_via_hub — synthetic delivery only here.
 *
 * Does NOT weaken privileged / workforce MFA (consumer realm only).
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import {
  KeycloakPhoneOtpEngine,
  MemoryKeycloakPhoneOtpStore,
  SyntheticOtpChannel,
  KEYCLOAK_PHONE_OTP_SPI_PATHS,
  KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
  isSpiProtocol,
  type OwnershipProof,
  type KeycloakOtpAuditRecord,
} from '@kiorly/otp-sender';
import type { Audit } from './audit.js';
import { clientIp, readBody, send } from './http.js';

export interface KeycloakPhoneOtpBridgeOptions {
  audit: Audit;
  /** Default false — Cognito remains consumer default. */
  activated?: boolean;
  sessionSecret?: string;
  /** Shared SPI attestation secret (header X-Kiorly-Keycloak-Otp-Key). */
  spiKey?: string;
  trustProxy?: boolean;
  now?: () => number;
}

function safeKeyEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export class KeycloakPhoneOtpBridge {
  readonly engine: KeycloakPhoneOtpEngine;
  readonly channel: SyntheticOtpChannel;
  readonly store: MemoryKeycloakPhoneOtpStore;
  readonly paths = KEYCLOAK_PHONE_OTP_SPI_PATHS;
  private readonly spiKey: string;

  constructor(private readonly opts: KeycloakPhoneOtpBridgeOptions) {
    this.store = new MemoryKeycloakPhoneOtpStore();
    this.channel = new SyntheticOtpChannel();
    this.spiKey =
      opts.spiKey ??
      process.env.KEYCLOAK_PHONE_OTP_SPI_KEY ??
      (process.env.NODE_ENV === 'production' ? '' : 'dev-only-keycloak-phone-otp-spi-key');
    const secret =
      opts.sessionSecret ??
      process.env.KEYCLOAK_PHONE_OTP_SESSION_SECRET ??
      (process.env.NODE_ENV === 'production' ? '' : 'dev-only-keycloak-phone-otp-session-secret');
    this.engine = new KeycloakPhoneOtpEngine({
      store: this.store,
      channel: this.channel,
      sessionSecret: secret || 'missing-session-secret-refuse',
      activated: opts.activated ?? process.env.KEYCLOAK_PHONE_OTP_BRIDGE === '1',
      allowLiveMessaging: false,
      now: opts.now,
      bypass: {
        nodeEnv: process.env.NODE_ENV,
        testNumbers: (process.env.KX_OTP_TEST_NUMBERS ?? '+201000000001,+201000000002')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
      audit: (rec) => this.forwardAudit(rec),
    });
  }

  private async forwardAudit(rec: KeycloakOtpAuditRecord): Promise<void> {
    await this.opts.audit.record(rec.type, null, rec.data);
  }

  private assertSpiKey(req: IncomingMessage): boolean {
    if (!this.spiKey) return false;
    const got = String(req.headers['x-kiorly-keycloak-otp-key'] ?? '');
    return safeKeyEqual(got, this.spiKey);
  }

  /** Mount under /api/v1/idp/keycloak/phone-otp/* — returns true when handled. */
  async handle(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    const base = '/api/v1/idp/keycloak/phone-otp';
    if (!path.startsWith(base)) return false;
    if (req.method !== 'POST') {
      send(res, 405, { error: 'method_not_allowed' });
      return true;
    }
    if (!this.assertSpiKey(req)) {
      send(res, 401, { error: 'invalid_spi_key' });
      return true;
    }

    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as Record<string, unknown>;
    } catch {
      send(res, 400, { error: 'invalid_json' });
      return true;
    }

    if (!isSpiProtocol(body.protocol)) {
      send(res, 400, { error: 'invalid_protocol', expected: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL });
      return true;
    }

    const ip = String(body.ip ?? clientIp(req, this.opts.trustProxy === true));

    if (path === this.paths.request || path === `${base}/request`) {
      const r = await this.engine.request({
        phone: String(body.phone ?? ''),
        ip,
        locale: body.locale === 'ar' ? 'ar' : 'en',
        realm: String(body.realm ?? ''),
        purpose:
          body.purpose === 'recovery' || body.purpose === 'ownership' ? body.purpose : 'signin',
      });
      send(res, r.ok ? 200 : statusFor(r.reason), r);
      return true;
    }

    if (path === this.paths.resend || path === `${base}/resend`) {
      const r = await this.engine.resend({
        challengeId: String(body.challengeId ?? ''),
        sessionToken: String(body.sessionToken ?? ''),
        ip,
      });
      send(res, r.ok ? 200 : statusFor(r.reason), r);
      return true;
    }

    if (path === this.paths.verify || path === `${base}/verify`) {
      const r = await this.engine.verify({
        challengeId: String(body.challengeId ?? ''),
        sessionToken: String(body.sessionToken ?? ''),
        code: String(body.code ?? ''),
      });
      send(res, r.ok ? 200 : statusFor(r.reason), r);
      return true;
    }

    if (path === this.paths.ownership || path === `${base}/ownership/verify`) {
      const proof = body.ownership as OwnershipProof | undefined;
      if (!proof || typeof proof !== 'object') {
        send(res, 400, { ok: false, reason: 'session_invalid' });
        return true;
      }
      const ok = this.engine.verifyOwnershipProof(proof);
      send(res, ok ? 200 : 400, { ok, phoneVerified: ok ? true : undefined });
      return true;
    }

    send(res, 404, { error: 'not_found' });
    return true;
  }
}

function statusFor(reason: string): number {
  if (
    reason === 'invalid_phone' ||
    reason === 'invalid' ||
    reason === 'wrong' ||
    reason === 'no_challenge' ||
    reason === 'session_invalid' ||
    reason === 'already_used' ||
    reason === 'expired'
  ) {
    return 400;
  }
  if (reason === 'send_failed') return 502;
  if (reason === 'delivery_gated' || reason === 'realm_not_allowed') return 403;
  return 429;
}
