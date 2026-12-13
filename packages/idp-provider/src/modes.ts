/**
 * Operating modes and allowed transitions (IDP-04).
 * Default: COGNITO_ONLY — Cognito continues until an explicitly approved migration.
 * No silent failover on auth failure in any mode.
 */
import {
  DEFAULT_IDP_OPERATING_MODE,
  IdpModeTransitionError,
  type IdpBackendKind,
  type IdpOperatingMode,
} from './types.js';

export { DEFAULT_IDP_OPERATING_MODE };

/** Directed edges of allowed mode changes (operator-driven; never auto). */
export const ALLOWED_MODE_TRANSITIONS: ReadonlyArray<readonly [IdpOperatingMode, IdpOperatingMode]> = [
  ['COGNITO_ONLY', 'COEXISTENCE'],
  ['COEXISTENCE', 'MIGRATION_IN_PROGRESS'],
  ['COEXISTENCE', 'COGNITO_ONLY'],
  ['COEXISTENCE', 'KEYCLOAK_ONLY'], // only when migration completed offline with founder approval evidence
  ['MIGRATION_IN_PROGRESS', 'KEYCLOAK_ONLY'],
  ['MIGRATION_IN_PROGRESS', 'ROLLBACK_IN_PROGRESS'],
  ['MIGRATION_IN_PROGRESS', 'COEXISTENCE'], // pause migration without rollback machinery
  ['ROLLBACK_IN_PROGRESS', 'COEXISTENCE'],
  ['ROLLBACK_IN_PROGRESS', 'COGNITO_ONLY'],
  ['KEYCLOAK_ONLY', 'ROLLBACK_IN_PROGRESS'],
  ['KEYCLOAK_ONLY', 'COEXISTENCE'],
] as const;

const EDGE_SET = new Set(ALLOWED_MODE_TRANSITIONS.map(([a, b]) => `${a}->${b}`));

export function isValidModeTransition(from: IdpOperatingMode, to: IdpOperatingMode): boolean {
  if (from === to) return true;
  return EDGE_SET.has(`${from}->${to}`);
}

export function assertModeTransition(from: IdpOperatingMode, to: IdpOperatingMode): void {
  if (!isValidModeTransition(from, to)) {
    throw new IdpModeTransitionError(
      from,
      to,
      `Rejected transition ${from} -> ${to}. Direct cutovers and silent failovers are not allowed.`,
    );
  }
}

export function resolvePrimaryProvider(mode: IdpOperatingMode): IdpBackendKind {
  switch (mode) {
    case 'COGNITO_ONLY':
    case 'ROLLBACK_IN_PROGRESS':
      return 'cognito';
    case 'KEYCLOAK_ONLY':
      return 'keycloak';
    case 'COEXISTENCE':
    case 'MIGRATION_IN_PROGRESS':
      return 'cognito'; // Cognito remains primary until KEYCLOAK_ONLY is explicitly set
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function resolveSecondaryProvider(mode: IdpOperatingMode): IdpBackendKind | null {
  switch (mode) {
    case 'COGNITO_ONLY':
    case 'KEYCLOAK_ONLY':
      return null;
    case 'COEXISTENCE':
    case 'MIGRATION_IN_PROGRESS':
      return 'keycloak';
    case 'ROLLBACK_IN_PROGRESS':
      // Primary is Cognito during rollback; Keycloak remains secondary until drained.
      return 'keycloak';
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

/**
 * Auth routing policy. Failures must surface to the caller — never silently hop providers.
 */
export interface AuthRoutingPolicy {
  mode: IdpOperatingMode;
  primary: IdpBackendKind;
  secondary: IdpBackendKind | null;
  /** Always false in Wave 1 — founder decision: no silent failover. */
  silentFailoverOnAuthFailure: false;
  /** When true, secondary may be used only for explicitly dual-homed cohorts. */
  dualHomedAllowed: boolean;
}

export function getAuthRoutingPolicy(mode: IdpOperatingMode = DEFAULT_IDP_OPERATING_MODE): AuthRoutingPolicy {
  return {
    mode,
    primary: resolvePrimaryProvider(mode),
    secondary: resolveSecondaryProvider(mode),
    silentFailoverOnAuthFailure: false,
    dualHomedAllowed: mode === 'COEXISTENCE' || mode === 'MIGRATION_IN_PROGRESS' || mode === 'ROLLBACK_IN_PROGRESS',
  };
}

export function parseOperatingMode(raw: string | undefined | null): IdpOperatingMode {
  const value = (raw ?? DEFAULT_IDP_OPERATING_MODE).trim().toUpperCase();
  const allowed: IdpOperatingMode[] = [
    'COGNITO_ONLY',
    'KEYCLOAK_ONLY',
    'COEXISTENCE',
    'MIGRATION_IN_PROGRESS',
    'ROLLBACK_IN_PROGRESS',
  ];
  if (!allowed.includes(value as IdpOperatingMode)) {
    throw new Error(`Unknown IdP operating mode: ${raw}`);
  }
  return value as IdpOperatingMode;
}
