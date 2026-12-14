/**
 * IDP-08 bidirectional migration engine types.
 *
 * Synthetic / rehearsal only until founder-approved live cohorts exist.
 * Never assumes plaintext passwords, hash export, or MFA secret transfer.
 */
import type { CanonicalSubjectId, IdpBackendKind, IdpOperatingMode } from '../types.js';

export type MigrationDirection = `${IdpBackendKind}->${IdpBackendKind}`;

export type MigrationAspect =
  | 'canonical_subject'
  | 'external_binding'
  | 'password_hash'
  | 'mfa_totp_secret'
  | 'passkey_credential'
  | 'phone_otp_passwordless'
  | 'email_attribute'
  | 'phone_attribute'
  | 'display_name_attribute'
  | 'idp_groups'
  | 'passport_roles'
  | 'active_sessions'
  | 'refresh_tokens';

export type MigrationTransferability =
  | 'preserved' // already provider-independent; no copy needed
  | 'transferable' // safe metadata copy / dual-write
  | 're_enroll_required' // cannot transfer; verified ownership + re-enrollment
  | 'not_transferable' // refuse claim of transparent migration
  | 'passport_owned' // Passport is system of record (e.g. roles via MAPR)
  | 'revoke_only'; // sessions/tokens are invalidated, never copied

export interface CompatibilityCell {
  aspect: MigrationAspect;
  transferability: MigrationTransferability;
  /** Honest engineering note — never claim transparent password/MFA migration. */
  notes: string;
}

export type MigrationAccountKind = 'passwordless_phone' | 'password' | 'federated' | 'privileged_mfa';

/** Synthetic account snapshot used by the engine (never real PHI). */
export interface MigrationAccountSnapshot {
  canonicalSub: CanonicalSubjectId;
  kind: MigrationAccountKind;
  sourceProvider: IdpBackendKind;
  sourceIssuer: string;
  sourceSubject: string;
  /** Soft signals only — never sufficient to auto-link. */
  email?: string;
  phone?: string;
  displayName?: string;
  hasPassword: boolean;
  hasTotp: boolean;
  hasPasskey: boolean;
  /** Target already has a conflicting binding. */
  targetSubjectHint?: string;
  suspended?: boolean;
  /** When true, engine must refuse (production guard). */
  isRealUser?: boolean;
}

export type EligibilityVerdict =
  | 'eligible'
  | 'eligible_with_reenroll'
  | 'blocked_conflict'
  | 'blocked_real_user'
  | 'blocked_suspended'
  | 'blocked_same_provider'
  | 'blocked_policy';

export interface EligibilityResult {
  canonicalSub: CanonicalSubjectId;
  verdict: EligibilityVerdict;
  eligible: boolean;
  reasons: string[];
  sourceProvider: IdpBackendKind;
  targetProvider: IdpBackendKind;
  requiredReenroll: Array<'password' | 'totp' | 'passkey' | 'phone_otp'>;
  conflicts: MigrationConflict[];
}

export type MigrationConflictCode =
  | 'TARGET_BINDING_EXISTS'
  | 'CANONICAL_ALREADY_DUAL_HOMED'
  | 'SOFT_SIGNAL_COLLISION'
  | 'REAL_USER_REFUSED'
  | 'SUSPENDED_ACCOUNT'
  | 'MISSING_SOURCE_BINDING'
  | 'DIRECTION_UNSUPPORTED';

export interface MigrationConflict {
  code: MigrationConflictCode;
  canonicalSub: CanonicalSubjectId;
  detail: string;
}

export type MigrationJobStatus =
  | 'draft'
  | 'dry_run'
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type MigrationItemStatus =
  | 'pending'
  | 'skipped'
  | 'migrated'
  | 'reenroll_pending'
  | 'failed'
  | 'reconciled';

export interface MigrationCheckpoint {
  cursor: number;
  completedCanonicalSubs: CanonicalSubjectId[];
  failedCanonicalSubs: CanonicalSubjectId[];
  updatedAt: string;
}

export interface MigrationProgress {
  total: number;
  processed: number;
  migrated: number;
  reenrollPending: number;
  skipped: number;
  failed: number;
  percent: number;
}

export interface MigrationItemResult {
  canonicalSub: CanonicalSubjectId;
  status: MigrationItemStatus;
  idempotencyKey: string;
  reasons: string[];
  targetSubject?: string;
  reenrollWorkflowId?: string;
  errorIsolated: boolean;
}

export interface MigrationAuditEvent {
  seq: number;
  at: string;
  jobId: string;
  type:
    | 'job.created'
    | 'job.dry_run'
    | 'job.started'
    | 'job.checkpoint'
    | 'job.paused'
    | 'job.resumed'
    | 'job.completed'
    | 'job.failed'
    | 'job.cancelled'
    | 'item.migrated'
    | 'item.skipped'
    | 'item.failed'
    | 'item.reenroll_required'
    | 'item.reconciled'
    | 'rollback.snapshot_recorded';
  canonicalSub?: CanonicalSubjectId;
  detail: Record<string, string | number | boolean | null>;
}

export interface RollbackConfigSnapshot {
  snapshotId: string;
  recordedAt: string;
  previousOperatingMode: IdpOperatingMode;
  previousPrimaryProvider: IdpBackendKind;
  previousConfigSchemaVersion: number;
  previousTrustedIssuers: string[];
  jobId: string;
  /** Honest: recording a snapshot is not a live cutover or live rollback. */
  liveCutoverClaimed: false;
}

export interface ReenrollWorkflow {
  id: string;
  canonicalSub: CanonicalSubjectId;
  targetProvider: IdpBackendKind;
  methods: Array<'password' | 'totp' | 'passkey' | 'phone_otp'>;
  ownershipVerified: boolean;
  status: 'pending_ownership' | 'pending_enrollment' | 'completed' | 'expired' | 'cancelled';
  createdAt: string;
  expiresAt: string;
}

export interface MigrationJob {
  id: string;
  direction: MigrationDirection;
  sourceProvider: IdpBackendKind;
  targetProvider: IdpBackendKind;
  status: MigrationJobStatus;
  dryRun: boolean;
  /** Production safety: engine refuses isRealUser accounts. */
  allowRealUsers: false;
  batchSize: number;
  checkpoint: MigrationCheckpoint;
  progress: MigrationProgress;
  createdAt: string;
  updatedAt: string;
  /** Optional MAPR-style approval id for apply (role migration remains separate). */
  maprApprovalId?: string;
  rollbackSnapshotId?: string;
  items: MigrationItemResult[];
}

export interface DryRunReport {
  jobId: string;
  direction: MigrationDirection;
  eligible: EligibilityResult[];
  blocked: EligibilityResult[];
  conflicts: MigrationConflict[];
  compatibilitySummary: CompatibilityCell[];
  claimsTransparentPasswordMigration: false;
}
