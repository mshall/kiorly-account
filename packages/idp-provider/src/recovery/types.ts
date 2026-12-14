/**
 * FINAL-GAP-07 / IDP-10 / IDP-L / CLOSE-014 — administrative lockout prevention.
 *
 * Recovery principals have independent strong auth and are time-bounded /
 * approval-bound — never a permanent IdP backdoor. Out-of-band recovery uses
 * already-authorized infrastructure management (tofu/AWS/Huawei runbooks), not
 * a second identity plane invented here.
 */
import type { IdpOperatingMode } from '../types.js';

export const ADMIN_RECOVERY_POLICY_VERSION = 'idp-admin-recovery-v1' as const;

/** Strong authenticators accepted for recovery principals (independent of the transitioning IdP). */
export type RecoveryAuthenticatorKind =
  | 'hardware_webauthn'
  | 'totp_privileged'
  | 'infra_console_session';

/**
 * Out-of-band recovery boundary: operators regain admin access through
 * already-authorized infrastructure management — not a standing IdP master key.
 */
export const OUT_OF_BAND_RECOVERY_BOUNDARY = {
  kind: 'authorized_infrastructure_management' as const,
  channels: ['opentofu_state', 'cloud_console_break_glass', 'passport_db_restore'] as const,
  permanentBackdoorForbidden: true,
  notes: [
    'Recovery never mints a standing IdP master credential.',
    'Infrastructure channels require founder-authorized cloud/IAM seats already in HOLDERS.',
    'Passport DB restore + mode rollback planning (IDP-11) remain the application path.',
  ],
};

export interface RecoveryPrincipal {
  /** Canonical Passport sub of an approved recovery operator. */
  passportSub: string;
  /** Display label for audits (never PHI). */
  label: string;
  /** Independent strong authenticator — must not rely solely on the IdP under transition. */
  authenticators: readonly RecoveryAuthenticatorKind[];
  /** Roles that may authorize recovery workflows (platform_owner / identity_provider_steward). */
  roles: readonly string[];
  /** Optional expiry of this principal grant (ISO). Null = until revoked via config revision. */
  expiresAt: string | null;
  /** Approval that seated this principal (IDPAPR-* or MAPR-* style ref). */
  approvalRef: string;
  /** When true, principal may run isolated drills only — not live recovery. */
  drillOnly?: boolean;
}

export interface AdminRecoveryConfig {
  policyVersion: typeof ADMIN_RECOVERY_POLICY_VERSION;
  /** Cognito remains default; cutover stays OFF until separately approved. */
  cognitoDefaultPreserved: true;
  keycloakCutover: 'off';
  liveRealUserMigration: false;
  /** Approved recovery principals with independent strong auth. */
  principals: RecoveryPrincipal[];
  /** Minimum number of non-drill principals with usable authenticators. */
  minLivePrincipals: number;
  /** Out-of-band boundary declaration. */
  outOfBandBoundary: typeof OUT_OF_BAND_RECOVERY_BOUNDARY;
  /** How often drills must succeed before a non-COGNITO_ONLY transition (days). */
  maxDrillAgeDays: number;
  /** Last successful drill (ISO) — null until a drill is recorded. */
  lastSuccessfulDrillAt: string | null;
}

export type PreflightCheckId =
  | 'recovery_principals_accessible'
  | 'authenticators_usable'
  | 'authority_valid'
  | 'recovery_drill_fresh'
  | 'previous_config_recoverable'
  | 'identity_mappings_intact'
  | 'signing_keys_and_clients'
  | 'session_invalidation_ready'
  | 'rollback_feasible';

export type PreflightCheckStatus = 'pass' | 'fail' | 'blocked';

export interface PreflightCheckResult {
  id: PreflightCheckId;
  status: PreflightCheckStatus;
  detail: string;
}

export interface TransitionPreflightInput {
  from: IdpOperatingMode;
  to: IdpOperatingMode;
  recovery: AdminRecoveryConfig;
  /** Prior config revision id / digest available for restore. */
  previousConfigRecoverable: boolean;
  /** Canonical identity bindings present for dual-home / rollback. */
  identityMappingsIntact: boolean;
  /** JWKS / client registry snapshot available. */
  signingKeysAndClientsReady: boolean;
  /** Session revoke / back-channel fan-out path available. */
  sessionInvalidationReady: boolean;
  /** IDP-11 rollback snapshot or plan present. */
  rollbackFeasible: boolean;
  /** Wall clock for expiry / drill freshness. */
  now?: Date;
  /** Isolated rehearsal only — never real-user production migration. */
  isolatedEnv: boolean;
  /** Synthetic identities only. */
  syntheticOnly: true;
}

export interface TransitionPreflightReport {
  ok: boolean;
  from: IdpOperatingMode;
  to: IdpOperatingMode;
  policyVersion: typeof ADMIN_RECOVERY_POLICY_VERSION;
  checks: PreflightCheckResult[];
  blockedCodes: string[];
  liveCutoverClaimed: false;
  realUserMigration: false;
}

export type RecoveryWorkflowKind = 'preflight' | 'drill' | 'administrative_recovery' | 'break_glass_rollback';

export interface RecoveryWorkflowActor {
  passportSub: string;
  roles: readonly string[];
  /**
   * Independent authenticator for this request — FINAL-SEC-01: must be server-derived
   * (token AMR / verified WebAuthn assertion / consumed infra attestation). Never from client body.
   */
  assertedAuthenticator: RecoveryAuthenticatorKind | null;
  /** Fresh MFA/step-up from server-verified acr/amr/auth_time — never from client body. */
  stepUpFresh: boolean;
}

export type RecoveryAuthz =
  | { ok: true; principal: RecoveryPrincipal }
  | { ok: false; code: string; message: string };

export interface FailedTransitionRecoveryInput {
  /** Mode observed after the failed synthetic transition. */
  failedMode: IdpOperatingMode;
  /** Mode to restore (typically COGNITO_ONLY or previous snapshot mode). */
  restoreMode: IdpOperatingMode;
  recovery: AdminRecoveryConfig;
  actor: RecoveryWorkflowActor;
  previousConfigRecoverable: boolean;
  rollbackFeasible: boolean;
  isolatedEnv: boolean;
  syntheticOnly: true;
  now?: Date;
  reason: string;
}

export interface FailedTransitionRecoveryResult {
  ok: boolean;
  code?: string;
  from: IdpOperatingMode;
  to: IdpOperatingMode;
  breakGlass: boolean;
  outOfBandBoundary: typeof OUT_OF_BAND_RECOVERY_BOUNDARY.kind;
  liveCutoverClaimed: false;
  audit: {
    type: 'idp.recovery.administrative';
    reason: string;
    principalSub: string;
    authenticator: RecoveryAuthenticatorKind | null;
  };
}

export interface RecoveryDrillResult {
  ok: boolean;
  drillId: string;
  at: string;
  checks: PreflightCheckResult[];
  liveCutoverClaimed: false;
}
