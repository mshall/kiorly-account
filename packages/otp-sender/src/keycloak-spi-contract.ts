/**
 * HTTP contract for Passport-mediated Keycloak phone OTP (FINAL-GAP-08 / FINAL-SEC-04).
 *
 * Authoritative path: Passport owns challenge state, delivery, abuse controls,
 * ownership proofs, Passport session completion, and explicit Keycloak binding
 * proposals via KeycloakPhoneOtpEngine + KeycloakPhoneOtpCompletion.
 *
 * Supported SPI surface: TypeScript `PassportPhoneOtpSpiClient` (and any future
 * Keycloak Authenticator JAR that calls this same contract). Uncompiled Java
 * stubs are NOT runtime auth and are not shipped.
 *
 * Do NOT activate against shared-env consumers while Cognito remains the default
 * operating mode (`KEYCLOAK_PHONE_OTP_BRIDGE` stays off).
 */

import type { OtpLocale } from './channels.js';
import type { OtpErrorCode } from './i18n-errors.js';

export const KEYCLOAK_PHONE_OTP_SPI_PROTOCOL = 'kiorly.passport.phone-otp.v1' as const;

/** Paths the SPI posts to on Passport (relative to Passport base URL). */
export const KEYCLOAK_PHONE_OTP_SPI_PATHS = {
  request: '/api/v1/idp/keycloak/phone-otp/request',
  resend: '/api/v1/idp/keycloak/phone-otp/resend',
  verify: '/api/v1/idp/keycloak/phone-otp/verify',
  ownership: '/api/v1/idp/keycloak/phone-otp/ownership/verify',
  /** FINAL-SEC-04: ownership → Passport session + explicit Keycloak binding + product access. */
  complete: '/api/v1/idp/keycloak/phone-otp/complete',
} as const;

export interface SpiRequestBody {
  protocol: typeof KEYCLOAK_PHONE_OTP_SPI_PROTOCOL;
  phone: string;
  ip: string;
  locale: OtpLocale;
  realm: string;
  purpose?: 'signin' | 'recovery' | 'ownership';
}

export interface SpiResendBody {
  protocol: typeof KEYCLOAK_PHONE_OTP_SPI_PROTOCOL;
  challengeId: string;
  sessionToken: string;
  ip: string;
}

export interface SpiVerifyBody {
  protocol: typeof KEYCLOAK_PHONE_OTP_SPI_PROTOCOL;
  challengeId: string;
  sessionToken: string;
  /** Clear OTP — transported only over the SPI→Passport hop; never logged. */
  code: string;
}

export interface SpiErrorBody {
  ok: false;
  reason: OtpErrorCode;
  message: { en: string; ar: string };
  retryAfterSeconds?: number;
  attemptsLeft?: number;
}

export function isSpiProtocol(v: unknown): v is typeof KEYCLOAK_PHONE_OTP_SPI_PROTOCOL {
  return v === KEYCLOAK_PHONE_OTP_SPI_PROTOCOL;
}

/**
 * Packaging / activation checklist (FINAL-SEC-04).
 * Cognito stays default; this does not activate Keycloak consumer traffic.
 * Live messaging + production Keycloak infra remain BLOCKED_FOUNDER.
 */
export const KEYCLOAK_PHONE_OTP_SPI_PACKAGING = {
  /** Authoritative runtime path before Keycloak consumer activation. */
  authoritativePath: 'passport_mediated' as const,
  keycloakVersionPin: '26.8.4',
  delivery: 'passport_mediated',
  messaging: 'synthetic_default_hub_flag_gated',
  privilegedMfaWeakeningForbidden: true,
  cognitoRemainsDefault: true,
  /** Java Authenticator JAR is not the runtime path and is not compiled/shipped. */
  javaSpiCompiledInThisDrop: false,
  javaSpiProvidesRuntimeAuth: false,
  /** TypeScript SPI client + Passport bridge are the supported SPI surface. */
  typescriptSpiClient: true,
  completeJourneyEndpoint: true,
} as const;
