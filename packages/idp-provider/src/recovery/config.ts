/**
 * Parse / validate administrative recovery configuration (FINAL-GAP-07).
 */
import {
  ADMIN_RECOVERY_POLICY_VERSION,
  OUT_OF_BAND_RECOVERY_BOUNDARY,
  type AdminRecoveryConfig,
  type RecoveryAuthenticatorKind,
  type RecoveryPrincipal,
} from './types.js';

const AUTHENTICATORS: ReadonlySet<string> = new Set([
  'hardware_webauthn',
  'totp_privileged',
  'infra_console_session',
]);

const APPROVAL_REF_RE = /^(IDPAPR|MAPR|RECAPR)-[0-9A-HJKMNP-TV-Z]{26}$/;
const SUB_RE = /^[0-9A-HJKMNP-TV-Z]{26}$|^[a-zA-Z0-9_.:-]{8,128}$/;

export type RecoveryConfigValidation =
  | { ok: true; config: AdminRecoveryConfig }
  | { ok: false; errors: string[] };

function parsePrincipal(raw: unknown, index: number): { principal?: RecoveryPrincipal; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { errors: [`principals[${index}] must be an object`] };
  }
  const o = raw as Record<string, unknown>;
  const passportSub = String(o.passportSub ?? '');
  if (!SUB_RE.test(passportSub)) errors.push(`principals[${index}].passportSub invalid`);
  const label = String(o.label ?? '').trim().slice(0, 80);
  if (!label) errors.push(`principals[${index}].label required`);
  const authenticators = (Array.isArray(o.authenticators) ? o.authenticators : []).map(String);
  if (!authenticators.length) errors.push(`principals[${index}].authenticators required`);
  for (const a of authenticators) {
    if (!AUTHENTICATORS.has(a)) errors.push(`principals[${index}].authenticators unknown: ${a}`);
  }
  // Independent strong auth: at least one non-IdP-only factor (infra console counts as OOB).
  if (authenticators.length === 1 && authenticators[0] === 'totp_privileged') {
    // totp alone is allowed only with a second authenticator OR infra_console_session elsewhere —
    // require hardware OR infra for independence from the transitioning IdP when possible.
    // Soft rule recorded as error when neither hardware nor infra is present.
    errors.push(`principals[${index}] requires hardware_webauthn or infra_console_session for IdP-independent recovery`);
  }
  const roles = (Array.isArray(o.roles) ? o.roles : []).map(String);
  if (!roles.some((r) => r === 'platform_owner' || r === 'identity_provider_steward')) {
    errors.push(`principals[${index}].roles must include platform_owner or identity_provider_steward`);
  }
  const approvalRef = String(o.approvalRef ?? '');
  if (!APPROVAL_REF_RE.test(approvalRef)) errors.push(`principals[${index}].approvalRef invalid`);
  const expiresAt = o.expiresAt == null ? null : String(o.expiresAt);
  if (expiresAt && Number.isNaN(Date.parse(expiresAt))) errors.push(`principals[${index}].expiresAt invalid`);
  if (errors.length) return { errors };
  return {
    principal: {
      passportSub,
      label,
      authenticators: authenticators as RecoveryAuthenticatorKind[],
      roles,
      expiresAt,
      approvalRef,
      drillOnly: Boolean(o.drillOnly),
    },
    errors: [],
  };
}

/** Default local/isolated recovery config (synthetic rehearsal). Not a permanent backdoor. */
export function defaultAdminRecoveryConfig(opts?: {
  principals?: RecoveryPrincipal[];
  lastSuccessfulDrillAt?: string | null;
}): AdminRecoveryConfig {
  return {
    policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
    cognitoDefaultPreserved: true,
    keycloakCutover: 'off',
    liveRealUserMigration: false,
    principals: opts?.principals ?? [
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        label: 'platform-owner-recovery-a',
        authenticators: ['hardware_webauthn', 'totp_privileged'],
        roles: ['platform_owner'],
        expiresAt: null,
        approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT0',
      },
      {
        passportSub: '01RECOVERYPRINCIPAL000000002',
        label: 'steward-recovery-b',
        authenticators: ['infra_console_session', 'totp_privileged'],
        roles: ['identity_provider_steward', 'platform_owner'],
        expiresAt: null,
        approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT1',
      },
    ],
    minLivePrincipals: 2,
    outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY,
    maxDrillAgeDays: 30,
    lastSuccessfulDrillAt: opts?.lastSuccessfulDrillAt ?? null,
  };
}

export function validateAdminRecoveryConfig(raw: unknown, now: Date = new Date()): RecoveryConfigValidation {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['adminRecovery must be an object'] };
  }
  const o = raw as Record<string, unknown>;
  if (o.policyVersion !== ADMIN_RECOVERY_POLICY_VERSION) {
    errors.push(`policyVersion must be ${ADMIN_RECOVERY_POLICY_VERSION}`);
  }
  if (o.cognitoDefaultPreserved !== true) errors.push('cognitoDefaultPreserved must be true');
  if (o.keycloakCutover !== 'off') errors.push('keycloakCutover must be off (FINAL-GAP-07: cutover OFF)');
  if (o.liveRealUserMigration !== false) errors.push('liveRealUserMigration must be false');
  if (o.outOfBandBoundary && typeof o.outOfBandBoundary === 'object') {
    const b = o.outOfBandBoundary as Record<string, unknown>;
    if (b.kind !== OUT_OF_BAND_RECOVERY_BOUNDARY.kind) {
      errors.push('outOfBandBoundary.kind must be authorized_infrastructure_management');
    }
    if (b.permanentBackdoorForbidden !== true) {
      errors.push('permanentBackdoorForbidden must be true — recovery is not a standing IdP backdoor');
    }
  } else {
    errors.push('outOfBandBoundary required');
  }

  const principalsRaw = Array.isArray(o.principals) ? o.principals : [];
  const principals: RecoveryPrincipal[] = [];
  for (let i = 0; i < principalsRaw.length; i++) {
    const { principal, errors: pe } = parsePrincipal(principalsRaw[i], i);
    errors.push(...pe);
    if (principal) principals.push(principal);
  }

  const minLivePrincipals = Number(o.minLivePrincipals ?? 2);
  if (!Number.isInteger(minLivePrincipals) || minLivePrincipals < 1) {
    errors.push('minLivePrincipals must be a positive integer');
  }

  const live = principals.filter((p) => !p.drillOnly && (!p.expiresAt || Date.parse(p.expiresAt) > now.getTime()));
  if (live.length < minLivePrincipals) {
    errors.push(`need at least ${minLivePrincipals} non-expired live recovery principals (have ${live.length})`);
  }

  const maxDrillAgeDays = Number(o.maxDrillAgeDays ?? 30);
  if (!Number.isFinite(maxDrillAgeDays) || maxDrillAgeDays < 1) errors.push('maxDrillAgeDays invalid');

  const lastSuccessfulDrillAt = o.lastSuccessfulDrillAt == null ? null : String(o.lastSuccessfulDrillAt);
  if (lastSuccessfulDrillAt && Number.isNaN(Date.parse(lastSuccessfulDrillAt))) {
    errors.push('lastSuccessfulDrillAt invalid');
  }

  // Refuse any field that smells like a permanent master credential.
  for (const banned of ['masterPassword', 'rootApiKey', 'permanentBackdoor', 'breakKey', 'breakGlassSecret']) {
    if (banned in o) errors.push(`${banned} is forbidden — recovery is not a permanent backdoor`);
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    config: {
      policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      cognitoDefaultPreserved: true,
      keycloakCutover: 'off',
      liveRealUserMigration: false,
      principals,
      minLivePrincipals,
      outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY,
      maxDrillAgeDays,
      lastSuccessfulDrillAt,
    },
  };
}

export function parseAdminRecoveryConfig(raw: unknown | undefined, now: Date = new Date()): AdminRecoveryConfig {
  if (raw == null) return defaultAdminRecoveryConfig();
  const v = validateAdminRecoveryConfig(raw, now);
  if (!v.ok) throw new Error(`Invalid adminRecovery config: ${v.errors.join('; ')}`);
  return v.config;
}
