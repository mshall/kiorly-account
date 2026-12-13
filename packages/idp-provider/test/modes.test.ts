import { describe, expect, it } from 'vitest';
import {
  ALLOWED_MODE_TRANSITIONS,
  assertModeTransition,
  DEFAULT_IDP_OPERATING_MODE,
  getAuthRoutingPolicy,
  isValidModeTransition,
  parseOperatingMode,
  resolvePrimaryProvider,
} from '../src/modes.js';
import { IdpModeTransitionError } from '../src/types.js';

describe('IDP-04 operating modes', () => {
  it('defaults to COGNITO_ONLY (Cognito continuation)', () => {
    expect(DEFAULT_IDP_OPERATING_MODE).toBe('COGNITO_ONLY');
    expect(parseOperatingMode(undefined)).toBe('COGNITO_ONLY');
    expect(resolvePrimaryProvider('COGNITO_ONLY')).toBe('cognito');
    expect(getAuthRoutingPolicy().primary).toBe('cognito');
  });

  it('never enables silent failover', () => {
    for (const mode of [
      'COGNITO_ONLY',
      'KEYCLOAK_ONLY',
      'COEXISTENCE',
      'MIGRATION_IN_PROGRESS',
      'ROLLBACK_IN_PROGRESS',
    ] as const) {
      expect(getAuthRoutingPolicy(mode).silentFailoverOnAuthFailure).toBe(false);
    }
  });

  it('rejects invalid mode transitions (no direct cutover)', () => {
    expect(isValidModeTransition('COGNITO_ONLY', 'KEYCLOAK_ONLY')).toBe(false);
    expect(isValidModeTransition('COGNITO_ONLY', 'MIGRATION_IN_PROGRESS')).toBe(false);
    expect(isValidModeTransition('KEYCLOAK_ONLY', 'COGNITO_ONLY')).toBe(false);
    expect(() => assertModeTransition('COGNITO_ONLY', 'KEYCLOAK_ONLY')).toThrow(IdpModeTransitionError);
  });

  it('allows documented coexistence and migration paths', () => {
    expect(isValidModeTransition('COGNITO_ONLY', 'COEXISTENCE')).toBe(true);
    expect(isValidModeTransition('COEXISTENCE', 'MIGRATION_IN_PROGRESS')).toBe(true);
    expect(isValidModeTransition('MIGRATION_IN_PROGRESS', 'KEYCLOAK_ONLY')).toBe(true);
    expect(isValidModeTransition('MIGRATION_IN_PROGRESS', 'ROLLBACK_IN_PROGRESS')).toBe(true);
    expect(isValidModeTransition('ROLLBACK_IN_PROGRESS', 'COGNITO_ONLY')).toBe(true);
    expect(ALLOWED_MODE_TRANSITIONS.length).toBeGreaterThan(5);
  });

  it('keeps Cognito primary during coexistence and migration', () => {
    expect(resolvePrimaryProvider('COEXISTENCE')).toBe('cognito');
    expect(resolvePrimaryProvider('MIGRATION_IN_PROGRESS')).toBe('cognito');
    expect(resolvePrimaryProvider('ROLLBACK_IN_PROGRESS')).toBe('cognito');
  });
});
