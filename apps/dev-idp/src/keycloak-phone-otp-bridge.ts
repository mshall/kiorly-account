/**
 * FINAL-GAP-08 / FINAL-SEC-04 / R9-04 — Passport HTTP bridge for Keycloak phone OTP.
 *
 * Authoritative path: Passport-mediated. TypeScript SPI client (or a future
 * Keycloak Authenticator JAR) posts here; Passport owns KA-02 controls via
 * `@kiorly/otp-sender` KeycloakPhoneOtpEngine + KeycloakPhoneOtpCompletion.
 * Uncompiled Java stubs do not provide runtime auth.
 *
 * R9-04: completion does NOT trust client-supplied canonicalSub / keycloakSubject
 * as ownership proof. Subjects are resolved via Passport SoR / identity bindings.
 * Challenge state is durable across instances when a DB is wired; completion is
 * single-use (replay protected). Synthetic delivery OK; live SMS separately gated.
 *
 * Cognito remains the default IdP. Bridge stays OFF unless
 * KEYCLOAK_PHONE_OTP_BRIDGE=1 (or activated:true in tests).
 * Does NOT claim hosted Keycloak K04 PASS from in-memory synthetic alone.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import {
  KeycloakPhoneOtpCompletion,
  KeycloakPhoneOtpEngine,
  MemoryCompletionGuard,
  MemoryKeycloakPhoneOtpStore,
  PassportDbKeycloakPhoneOtpStore,
  SyntheticOtpChannel,
  KEYCLOAK_PHONE_OTP_SPI_PATHS,
  KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
  ensureKeycloakPhoneOtpDurableSchema,
  isSpiProtocol,
  type OwnershipProof,
  type KeycloakOtpAuditRecord,
  type SqlLike,
} from '@kiorly/otp-sender';
import type { Audit } from './audit.js';
import { clientIp, readBody, send } from './http.js';

export type CanonicalIdentityResolution =
  | {
      ok: true;
      canonicalSub: string;
      keycloakSubject: string;
      keycloakIssuer: string;
      source: 'passport_account' | 'identity_registry' | 'server_minted';
    }
  | {
      ok: false;
      reason:
        | 'canonical_sub_mismatch'
        | 'client_canonical_untrusted'
        | 'keycloak_subject_mismatch'
        | 'client_keycloak_subject_untrusted'
        | 'resolution_failed';
      message: { en: string; ar: string };
    };

export interface KeycloakPhoneOtpBridgeOptions {
  audit: Audit;
  /** Default false — Cognito remains consumer default. */
  activated?: boolean;
  sessionSecret?: string;
  /** Shared SPI attestation secret (header X-Kiorly-Keycloak-Otp-Key). */
  spiKey?: string;
  trustProxy?: boolean;
  now?: () => number;
  processEnv?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  /** Optional Passport DB for durable OTP challenge state across instances. */
  db?: SqlLike;
  /**
   * Authoritative server-side identity resolution after verified ownership.
   * Client-supplied canonicalSub/keycloakSubject must not be treated as proof.
   */
  resolveCanonicalIdentity?: (args: {
    phone: string;
    clientCanonicalSub?: string;
    clientKeycloakSubject?: string;
  }) => Promise<CanonicalIdentityResolution>;
}

function safeKeyEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export class KeycloakPhoneOtpBridge {
  readonly engine: KeycloakPhoneOtpEngine;
  readonly completion: KeycloakPhoneOtpCompletion;
  readonly channel: SyntheticOtpChannel;
  readonly store: MemoryKeycloakPhoneOtpStore | PassportDbKeycloakPhoneOtpStore;
  readonly paths = KEYCLOAK_PHONE_OTP_SPI_PATHS;
  private readonly spiKey: string;
  private readonly isolatedKeycloakIssuer: string;
  private readonly completionGuard = new MemoryCompletionGuard();
  private readonly durableStore: PassportDbKeycloakPhoneOtpStore | null;
  private schemaReady: Promise<void> | null = null;
  private readonly resolveCanonicalIdentity?: KeycloakPhoneOtpBridgeOptions['resolveCanonicalIdentity'];
  private readonly now: () => number;

  constructor(private readonly opts: KeycloakPhoneOtpBridgeOptions) {
    const env = opts.processEnv ?? process.env;
    this.channel = new SyntheticOtpChannel();
    this.spiKey =
      opts.spiKey ??
      env.KEYCLOAK_PHONE_OTP_SPI_KEY ??
      (env.NODE_ENV === 'production' ? '' : 'dev-only-keycloak-phone-otp-spi-key');
    const secret =
      opts.sessionSecret ??
      env.KEYCLOAK_PHONE_OTP_SESSION_SECRET ??
      (env.NODE_ENV === 'production' ? '' : 'dev-only-keycloak-phone-otp-session-secret');
    const sessionSecret = secret || 'missing-session-secret-refuse';
    this.now = opts.now ?? (() => Date.now());
    this.resolveCanonicalIdentity = opts.resolveCanonicalIdentity;

    if (opts.db) {
      this.durableStore = new PassportDbKeycloakPhoneOtpStore(opts.db);
      this.store = this.durableStore;
      this.schemaReady = ensureKeycloakPhoneOtpDurableSchema(opts.db).catch(() => undefined);
    } else {
      this.durableStore = null;
      this.store = new MemoryKeycloakPhoneOtpStore();
    }

    this.engine = new KeycloakPhoneOtpEngine({
      store: this.store,
      channel: this.channel,
      sessionSecret,
      activated: opts.activated ?? env.KEYCLOAK_PHONE_OTP_BRIDGE === '1',
      allowLiveMessaging: false,
      now: this.now,
      bypass: {
        nodeEnv: env.NODE_ENV,
        testNumbers: (env.KX_OTP_TEST_NUMBERS ?? '+201000000001,+201000000002')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
      audit: (rec) => this.forwardAudit(rec),
    });
    this.completion = new KeycloakPhoneOtpCompletion({
      sessionSecret,
      verifyOwnershipProof: (p) => this.engine.verifyOwnershipProof(p),
      now: this.now,
    });
    this.isolatedKeycloakIssuer =
      env.KEYCLOAK_ISOLATED_ISSUER?.trim() || 'http://127.0.0.1:8088/realms/kiorly-consumer';
  }

  private async forwardAudit(rec: KeycloakOtpAuditRecord): Promise<void> {
    await this.opts.audit.record(rec.type, null, rec.data);
  }

  private assertSpiKey(req: IncomingMessage): boolean {
    if (!this.spiKey) return false;
    const got = String(req.headers['x-kiorly-keycloak-otp-key'] ?? '');
    return safeKeyEqual(got, this.spiKey);
  }

  private async ensureReady(): Promise<void> {
    if (this.schemaReady) await this.schemaReady;
  }

  /**
   * Replay-safe completion consume. Durable when DB-backed; otherwise process-local guard.
   */
  private async consumeCompletion(challengeId: string): Promise<{ ok: true } | { ok: false; code: string }> {
    if (this.durableStore) {
      return this.durableStore.consumeCompletion(challengeId, this.now());
    }
    return this.completionGuard.consume(challengeId);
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

    await this.ensureReady();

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

    if (path === this.paths.complete || path === `${base}/complete`) {
      if (!this.engine.isActivated) {
        send(res, 403, { ok: false, reason: 'delivery_gated' });
        return true;
      }
      const proof = body.ownership as OwnershipProof | undefined;
      if (!proof || typeof proof !== 'object') {
        send(res, 400, { ok: false, reason: 'session_invalid' });
        return true;
      }
      if (!this.engine.verifyOwnershipProof(proof)) {
        send(res, 400, { ok: false, reason: 'session_invalid' });
        return true;
      }

      // R9-04: client-supplied subjects are hints at most — never ownership proof.
      const clientCanonicalSub =
        typeof body.canonicalSub === 'string' && body.canonicalSub.trim() ? body.canonicalSub.trim() : undefined;
      const clientKeycloakSubject =
        typeof body.keycloakSubject === 'string' && body.keycloakSubject.trim()
          ? body.keycloakSubject.trim()
          : undefined;

      let resolved: CanonicalIdentityResolution;
      if (this.resolveCanonicalIdentity) {
        resolved = await this.resolveCanonicalIdentity({
          phone: proof.phone,
          clientCanonicalSub,
          clientKeycloakSubject,
        });
      } else {
        // Fixture / unit path without SoR: mint server-side only; refuse client-supplied subjects.
        if (clientCanonicalSub || clientKeycloakSubject) {
          resolved = {
            ok: false,
            reason: 'client_canonical_untrusted',
            message: {
              en: 'Client-supplied identity subjects are not accepted without Passport SoR resolution.',
              ar: 'معرّفات الهوية المُرسلة من العميل غير مقبولة دون حل من سجل جواز السفر.',
            },
          };
        } else {
          const canonicalSub = randomUUID();
          resolved = {
            ok: true,
            canonicalSub,
            keycloakSubject: `kc-otp-${canonicalSub.slice(0, 8)}`,
            keycloakIssuer: this.isolatedKeycloakIssuer,
            source: 'server_minted',
          };
        }
      }

      if (!resolved.ok) {
        send(res, 403, {
          ok: false,
          reason: resolved.reason,
          message: resolved.message,
          authoritativePath: 'passport_mediated',
        });
        return true;
      }

      const consumed = await this.consumeCompletion(proof.challengeId);
      if (!consumed.ok) {
        send(res, 400, { ok: false, reason: consumed.code, authoritativePath: 'passport_mediated' });
        return true;
      }

      const clientId = String(body.clientId ?? '');
      const result = this.completion.complete({
        ownership: proof,
        clientId,
        canonicalSub: resolved.canonicalSub,
        keycloakIssuer: resolved.keycloakIssuer,
        keycloakSubject: resolved.keycloakSubject,
      });
      if (!result.ok) {
        send(
          res,
          result.reason === 'client_not_allowed' || result.reason === 'realm_not_allowed' ? 403 : 400,
          result,
        );
        return true;
      }
      // Never echo ticket secrets into audit; record completion shape only.
      await this.opts.audit.record('otp.link.prepared', resolved.canonicalSub, {
        phone: result.phone,
        clientId: result.productAccess.clientId,
        sid: result.passportSession.sid,
        autoLinkForbidden: result.keycloakBinding.autoLinkForbidden,
        provider: 'keycloak',
        identitySource: resolved.source,
        // Honest evidence: this bridge path alone is not hosted Keycloak K04 PASS.
        hostedKeycloakPassClaimed: false,
        evidenceLabel: this.durableStore ? 'FIXTURE_TESTED' : 'LOCAL_ISOLATED_RUN',
      });
      send(res, 200, {
        ok: true,
        authoritativePath: 'passport_mediated',
        phone: result.phone,
        phoneVerified: true,
        canonicalSub: result.canonicalSub,
        identitySource: resolved.source,
        hostedKeycloakPassClaimed: false,
        evidenceLabel: this.durableStore ? 'FIXTURE_TESTED' : 'LOCAL_ISOLATED_RUN',
        passportSession: {
          sid: result.passportSession.sid,
          expiresAt: result.passportSession.expiresAt,
          amr: result.passportSession.amr,
          acr: result.passportSession.acr,
          clientId: result.passportSession.clientId,
          // ticket is returned to the SPI hop only — callers must not log it
          ticket: result.passportSession.ticket,
        },
        keycloakBinding: result.keycloakBinding,
        productAccess: result.productAccess,
      });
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
