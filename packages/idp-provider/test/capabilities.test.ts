import { describe, expect, it } from 'vitest';
import {
  ALL_CAPABILITIES,
  assertCapabilityParityIsNotClaimed,
  getCapabilities,
  getCapability,
  isCapabilityUsable,
  PROVIDER_CAPABILITY_MATRIX,
} from '../src/capabilities.js';
import { CognitoAdapter } from '../src/adapters/cognito.js';
import { KeycloakAdapter } from '../src/adapters/keycloak.js';

describe('IDP-01 provider capability matrix', () => {
  it('lists the same capability keys for both providers', () => {
    expect(PROVIDER_CAPABILITY_MATRIX.cognito.map((c) => c.capability)).toEqual(ALL_CAPABILITIES);
    expect(PROVIDER_CAPABILITY_MATRIX.keycloak.map((c) => c.capability)).toEqual(ALL_CAPABILITIES);
  });

  it('does not pretend Cognito/Keycloak parity on known gaps', () => {
    expect(getCapability('cognito', 'backchannel_logout_native').support).toBe('unsupported');
    expect(getCapability('keycloak', 'backchannel_logout_native').support).toBe('native');
    expect(getCapability('cognito', 'phone_otp_custom_auth').support).toBe('native');
    expect(getCapability('keycloak', 'phone_otp_custom_auth').support).toBe('compensating');
    expect(() => assertCapabilityParityIsNotClaimed()).not.toThrow();
  });

  it('marks compensating session features usable but not native on Cognito', () => {
    expect(getCapability('cognito', 'session_revocation').support).toBe('compensating');
    expect(isCapabilityUsable('cognito', 'session_revocation')).toBe(true);
    expect(isCapabilityUsable('cognito', 'backchannel_logout_native')).toBe(false);
  });

  it('adapters advertise the published matrix', () => {
    const cognito = new CognitoAdapter({ issuer: 'https://account.example.com' });
    const keycloak = new KeycloakAdapter({
      issuer: 'https://account.example.com/realms/kiorly-consumer',
    });
    expect(cognito.discoverCapabilities()).toEqual(getCapabilities('cognito'));
    expect(keycloak.discoverCapabilities()).toEqual(getCapabilities('keycloak'));
    cognito.assertNoNativeBackchannelLogout();
    keycloak.assertPhoneOtpRequiresSpi();
    expect(keycloak.phoneOtpBridge()).toMatchObject({
      mode: 'passport_mediated',
      authoritativePath: 'passport_mediated',
      activatedByDefault: false,
      deliveryDefault: 'synthetic',
      privilegedMfaWeakened: false,
      javaSpiProvidesRuntimeAuth: false,
      typescriptSpiClient: true,
    });
  });
});
