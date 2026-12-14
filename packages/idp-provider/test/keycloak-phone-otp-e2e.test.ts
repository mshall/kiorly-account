import { describe, expect, it } from 'vitest';
import {
  KEYCLOAK_PHONE_OTP_SPI_PACKAGING,
  normalizePhone,
  otpErrorMessage,
} from '@kiorly/otp-sender';
import {
  ISOLATED_KEYCLOAK_ISSUER,
  runKeycloakPhoneOtpE2EJourney,
  spiSurfaceEvidence,
} from '../src/journeys/keycloak-phone-otp-e2e.js';

describe('FINAL-SEC-04 Keycloak phone OTP E2E (Passport-mediated)', () => {
  it('declares Passport-mediated as authoritative (no Java runtime SPI)', () => {
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.authoritativePath).toBe('passport_mediated');
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.javaSpiProvidesRuntimeAuth).toBe(false);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.javaSpiCompiledInThisDrop).toBe(false);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.typescriptSpiClient).toBe(true);
    expect(KEYCLOAK_PHONE_OTP_SPI_PACKAGING.completeJourneyEndpoint).toBe(true);
    expect(spiSurfaceEvidence().javaSpiProvidesRuntimeAuth).toBe(false);
  });

  it('normalises EG local and international E.164 codes', () => {
    const eg = normalizePhone('01000000001');
    expect(eg.ok).toBe(true);
    if (eg.ok) expect(eg.e164).toBe('+201000000001');

    const ae = normalizePhone('+971501234567', { defaultCountryCallingCode: '971' });
    expect(ae.ok).toBe(true);
    if (ae.ok) {
      expect(ae.e164).toBe('+971501234567');
      expect(ae.countryCallingCode).toBe('971');
    }

    const sa = normalizePhone('+966501234567');
    expect(sa.ok).toBe(true);
    if (sa.ok) expect(sa.countryCallingCode).toBe('966');
  });

  it('runs full journey: OTP → ownership → identity → Keycloak JWT → Passport session → product', async () => {
    const result = await runKeycloakPhoneOtpE2EJourney({
      phone: '01000000001',
      locale: 'ar',
      clientId: 'kiorly-home',
      evidenceLabel: 'LOCAL_ISOLATED_RUN',
    });
    expect(result.ok).toBe(true);
    expect(result.authoritativePath).toBe('passport_mediated');
    expect(result.phoneE164).toBe('+201000000001');
    expect(result.canonicalSub).toBeTruthy();
    expect(result.keycloakAccessToken?.split('.').length).toBe(3);
    expect(result.passportSessionSid).toBeTruthy();
    expect(result.productClientId).toBe('kiorly-home');
    expect(result.steps.map((s) => s.step)).toEqual([
      'normalize',
      'otp_request',
      'delivery_approved',
      'otp_verify',
      'ownership',
      'canonical_identity',
      'keycloak_backed_auth',
      'passport_session',
      'product_access',
    ]);
    expect(result.steps.every((s) => s.ok)).toBe(true);
    expect(result.blockedFounder).toEqual([
      'live_messaging_activation',
      'production_keycloak_infra_approval',
    ]);

    const blob = JSON.stringify({ steps: result.steps, audit: result.audit, summary: result.summary });
    expect(blob).not.toMatch(/"code"\s*:/);
    expect(blob).not.toMatch(/"otp"\s*:/);
    expect(blob).not.toMatch(/ticket|proofToken|sessionSecret|privateKey/i);
    expect(ISOLATED_KEYCLOAK_ISSUER).toContain('kiorly-consumer');
  });

  it('refuses privileged realm and unauthorized product client', async () => {
    const priv = await runKeycloakPhoneOtpE2EJourney({
      phone: '+201000000001',
      realm: 'kiorly-privileged',
    });
    expect(priv.ok).toBe(false);
    expect(priv.steps.find((s) => s.step === 'otp_request')?.ok).toBe(false);

    const badClient = await runKeycloakPhoneOtpE2EJourney({
      phone: '+201000000001',
      clientId: 'not-a-registered-product',
    });
    expect(badClient.ok).toBe(false);
    expect(badClient.steps.find((s) => s.step === 'product_access')?.ok).toBe(false);
  });

  it('keeps AR/EN errors without OTP values', () => {
    expect(otpErrorMessage('en', 'wrong', 2)).toContain('2');
    expect(otpErrorMessage('ar', 'expired')).toMatch(/انتهت|صلاحية/);
    expect(otpErrorMessage('en', 'locked')).not.toMatch(/\d{6}/);
  });
});
