/**
 * Trusted approvals for IdP control-plane changes (CLOSE-009/010).
 *
 * Every consequential change (provider activation, config rollback, operating-mode change, migration execute, migration rollback,
 * break-glass review) executes only against a server-side approval record: the requester and approver are the authenticated
 * Passport subjects of two different requests, the approver re-submits the payload digest they reviewed, and the record is bound
 * to environment, identity realm, policy version and expiry, and consumed at most once. A client never supplies who it is,
 * who approved, or an approval object — such fields are refused outright.
 */
import { createHash } from 'node:crypto';
import { IDENTITY_PROVIDER_PERMISSIONS, type IdentityProviderPermission } from '../permissions.js';

export type IdpApprovalKind =
  | 'config_activation'
  | 'config_rollback'
  | 'mode_transition'
  | 'migration_execute'
  | 'migration_rollback'
  | 'break_glass_review'
  | 'admin_recovery';

export const IDP_APPROVAL_KINDS: readonly IdpApprovalKind[] = [
  'config_activation', 'config_rollback', 'mode_transition', 'migration_execute', 'migration_rollback', 'break_glass_review', 'admin_recovery',
];

export const IDP_APPROVAL_POLICY = {
  version: 'idp-cp-approval-v1',
  ttlSeconds: 24 * 3600,
  selfApprovalAllowed: false,
  /** Approvers must hold one of these roles themselves (legacy super_admin alone may request but not approve). */
  approverRoles: ['platform_owner', 'identity_provider_steward'] as readonly string[],
  /** Break-glass recovery may only be initiated by a platform owner. */
  breakGlassRoles: ['platform_owner'] as readonly string[],
  founderOnlyEnvironments: ['pilot', 'prod', 'production'] as readonly string[],
} as const;

/** Permission the requester AND the approver must hold for each kind. */
export const IDP_APPROVAL_PERMISSION: Record<IdpApprovalKind, IdentityProviderPermission> = {
  config_activation: IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE,
  config_rollback: IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK,
  mode_transition: IDENTITY_PROVIDER_PERMISSIONS.MODE_TRANSITION,
  migration_execute: IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY,
  migration_rollback: IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK,
  break_glass_review: IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK,
  admin_recovery: IDENTITY_PROVIDER_PERMISSIONS.RECOVERY,
};

export const IDP_APPROVAL_ID_PATTERN = /^IDPAPR-[0-9A-HJKMNP-TV-Z]{26}$/;
export const PAYLOAD_DIGEST_PATTERN = /^[0-9a-f]{64}$/;

export function actorMayApproveIdpChange(roles: readonly string[]): boolean {
  return roles.some((r) => IDP_APPROVAL_POLICY.approverRoles.includes(r));
}

export function isFounderOnlyIdpEnvironment(environment: string): boolean {
  return IDP_APPROVAL_POLICY.founderOnlyEnvironments.includes(environment);
}

/** Stable JSON: object keys sorted recursively, arrays kept in order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function payloadDigest(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex');
}

/**
 * Body fields that claim identity or authority. The server derives actor, maker, checker and approval state itself, so any of
 * these in a request body is refused (CLIENT_SUPPLIED_TRUST_FIELD) rather than silently ignored.
 */
export const CLIENT_TRUST_FIELDS = [
  'actor', 'actorSub', 'actorId', 'actorRoles', 'principal', 'operator', 'operatorSub',
  'maker', 'makerSub', 'checker', 'checkerSub', 'approver', 'approverSub',
  'requestedBy', 'approvedBy', 'approvedAt', 'executedBy', 'executedAt', 'decidedBy',
  'approval', 'approvalRecord', 'approvalStatus', 'trustedApproval', 'founderApproval', 'founderApprovalRef',
  'roles', 'permissions', 'isRealUser', 'allowRealUsers', 'breakGlass',
  // FINAL-SEC-01: recovery readiness / authenticator / step-up are server-derived only.
  'assertedAuthenticator', 'stepUpFresh', 'previousConfigRecoverable', 'identityMappingsIntact',
  'signingKeysAndClientsReady', 'sessionInvalidationReady', 'rollbackFeasible',
  'recoveryPrincipal', 'authenticator', 'assurance', 'authMethod', 'mfaVerified',
  'infra_console_session', 'infraConsoleSession', 'webauthnVerified', 'challengeVerified',
] as const;

const TRUST_SET = new Set<string>(CLIENT_TRUST_FIELDS.map((f) => f.toLowerCase()));

/** Trust-claiming field paths present in a body (top level and one nested object level). */
export function findClientTrustFields(body: unknown): string[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (TRUST_SET.has(k.toLowerCase())) out.push(k);
    else if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const k2 of Object.keys(v as Record<string, unknown>)) if (TRUST_SET.has(k2.toLowerCase())) out.push(`${k}.${k2}`);
    }
  }
  return out;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

export interface IdpApprovalRecord {
  id: string;
  kind: IdpApprovalKind;
  subjectRef: string;
  payloadDigest: string;
  requestedBy: string;
  approvedBy: string | null;
  status: ApprovalStatus;
  executionStatus: 'not_executed' | 'executed';
  targetEnvironment: string;
  identityRealm: string;
  policyVersion: string;
  expiresAt: Date;
}

export type ApprovalCheck = { ok: true } | { ok: false; status: number; code: string; message: string };

const refuse = (status: number, code: string, message: string): ApprovalCheck => ({ ok: false, status, code, message });

/**
 * Pure execution gate: the record must be approved, unconsumed, unexpired, bound to this environment / realm / policy, approved by
 * someone other than the requester, and its digest must equal the digest of the payload the server recomputes now.
 */
export function checkIdpApprovalForExecution(
  rec: IdpApprovalRecord,
  expect: { kind: IdpApprovalKind; subjectRef: string; currentPayloadDigest: string; environment: string; identityRealm: string; now: Date },
): ApprovalCheck {
  if (rec.kind !== expect.kind || rec.subjectRef !== expect.subjectRef) return refuse(409, 'APPROVAL_SUBJECT_MISMATCH', 'approval was issued for another change');
  if (rec.status === 'revoked') return refuse(409, 'APPROVAL_REVOKED', 'approval was revoked');
  if (rec.status === 'rejected') return refuse(409, 'APPROVAL_REJECTED', 'approval was rejected');
  if (rec.executionStatus === 'executed') return refuse(409, 'APPROVAL_CONSUMED', 'approval was already executed');
  if (rec.status !== 'approved') return refuse(409, 'APPROVAL_NOT_APPROVED', 'approval is still pending a second person');
  if (rec.targetEnvironment !== expect.environment) return refuse(403, 'APPROVAL_ENVIRONMENT_MISMATCH', 'approval was issued for another environment');
  if (rec.identityRealm !== expect.identityRealm) return refuse(403, 'APPROVAL_REALM_MISMATCH', 'approval was issued for another identity realm');
  if (rec.policyVersion !== IDP_APPROVAL_POLICY.version) return refuse(409, 'APPROVAL_POLICY_STALE', 'approval was issued under another policy version');
  if (rec.expiresAt.getTime() <= expect.now.getTime()) return refuse(409, 'APPROVAL_EXPIRED', 'approval has expired');
  if (!rec.approvedBy) return refuse(403, 'APPROVER_UNAUTHORIZED', 'approval has no approver');
  if (rec.approvedBy === rec.requestedBy) return refuse(403, 'SELF_APPROVAL_FORBIDDEN', 'the requester cannot approve their own change');
  if (rec.payloadDigest !== expect.currentPayloadDigest) return refuse(409, 'PAYLOAD_CHANGED_SINCE_APPROVAL', 'the change differs from what was approved; request a new approval');
  return { ok: true };
}
