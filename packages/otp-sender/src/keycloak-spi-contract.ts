/**
 * HTTP contract for a thin Keycloak authenticator SPI that delegates phone OTP
 * to Passport (FINAL-GAP-08). The Java SPI is packaging-only here — Passport owns
 * challenge state, delivery, and abuse controls via KeycloakPhoneOtpEngine.
 *
 * Do NOT compile or deploy the SPI against shared-env consumers while Cognito
 * remains the default operating mode.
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
 * SPI packaging checklist (K04 remains NOT RUN for live OTP until synthetic local-verify).
 * Cognito stays default; this does not activate Keycloak consumer traffic.
 */
export const KEYCLOAK_PHONE_OTP_SPI_PACKAGING = {
  keycloakVersionPin: '26.8.2',
  delivery: 'passport_mediated',
  messaging: 'synthetic_default_hub_flag_gated',
  privilegedMfaWeakeningForbidden: true,
  cognitoRemainsDefault: true,
  javaSpiCompiledInThisDrop: false,
} as const;
