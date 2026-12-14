/**
 * FINAL-SEC-04 — TypeScript SPI client for Passport-mediated Keycloak phone OTP.
 *
 * Authoritative SPI side of the contract: HTTP-calls Passport
 * `/api/v1/idp/keycloak/phone-otp/*` with protocol `kiorly.passport.phone-otp.v1`.
 *
 * This replaces unfinished Java Authenticator stubs as the supported SPI surface
 * for isolated runs and CI. A future Keycloak JAR may call the same contract;
 * uncompiled Java stubs do not provide runtime auth.
 */

import {
  KEYCLOAK_PHONE_OTP_SPI_PATHS,
  KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
  type SpiRequestBody,
  type SpiResendBody,
  type SpiVerifyBody,
} from './keycloak-spi-contract.js';
import type { OtpLocale } from './channels.js';
import type { OwnershipProof } from './keycloak-phone-otp.js';

export interface SpiClientOptions {
  /** Passport base URL, e.g. http://127.0.0.1:4400 */
  passportBaseUrl: string;
  /** Shared attestation secret (header X-Kiorly-Keycloak-Otp-Key). */
  spiKey: string;
  fetchImpl?: typeof fetch;
}

export type SpiClientResponse<T = Record<string, unknown>> = {
  status: number;
  body: T;
};

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * Thin HTTP client matching the Keycloak authenticator SPI contract.
 * Used by isolated K04 runs; never logs OTP values.
 */
export class PassportPhoneOtpSpiClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: SpiClientOptions) {
    if (!opts.spiKey) throw new Error('PassportPhoneOtpSpiClient requires spiKey');
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private async post<T>(path: string, body: unknown): Promise<SpiClientResponse<T>> {
    const res = await this.fetchImpl(joinUrl(this.opts.passportBaseUrl, path), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-kiorly-keycloak-otp-key': this.opts.spiKey,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: T;
    try {
      parsed = JSON.parse(text || '{}') as T;
    } catch {
      parsed = { error: 'invalid_json', raw: text } as T;
    }
    return { status: res.status, body: parsed };
  }

  request(args: {
    phone: string;
    ip: string;
    locale: OtpLocale;
    realm: string;
    purpose?: 'signin' | 'recovery' | 'ownership';
  }): Promise<SpiClientResponse> {
    const body: SpiRequestBody = {
      protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
      phone: args.phone,
      ip: args.ip,
      locale: args.locale,
      realm: args.realm,
      purpose: args.purpose,
    };
    return this.post(KEYCLOAK_PHONE_OTP_SPI_PATHS.request, body);
  }

  resend(args: { challengeId: string; sessionToken: string; ip: string }): Promise<SpiClientResponse> {
    const body: SpiResendBody = {
      protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
      challengeId: args.challengeId,
      sessionToken: args.sessionToken,
      ip: args.ip,
    };
    return this.post(KEYCLOAK_PHONE_OTP_SPI_PATHS.resend, body);
  }

  verify(args: {
    challengeId: string;
    sessionToken: string;
    code: string;
  }): Promise<SpiClientResponse> {
    const body: SpiVerifyBody = {
      protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
      challengeId: args.challengeId,
      sessionToken: args.sessionToken,
      code: args.code,
    };
    return this.post(KEYCLOAK_PHONE_OTP_SPI_PATHS.verify, body);
  }

  verifyOwnership(ownership: OwnershipProof): Promise<SpiClientResponse> {
    return this.post(KEYCLOAK_PHONE_OTP_SPI_PATHS.ownership, {
      protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
      ownership,
    });
  }

  /**
   * Completes Keycloak-backed handoff after verified ownership (Passport session ticket).
   * Path is registered on the Passport bridge in FINAL-SEC-04.
   */
  complete(args: {
    ownership: OwnershipProof;
    clientId: string;
    keycloakSubject?: string;
    canonicalSub?: string;
  }): Promise<SpiClientResponse> {
    return this.post(KEYCLOAK_PHONE_OTP_SPI_PATHS.complete, {
      protocol: KEYCLOAK_PHONE_OTP_SPI_PROTOCOL,
      ownership: args.ownership,
      clientId: args.clientId,
      keycloakSubject: args.keycloakSubject,
      canonicalSub: args.canonicalSub,
    });
  }
}
