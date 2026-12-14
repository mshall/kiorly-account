/**
 * R9-02 — Strict synthetic recovery isolation.
 *
 * General deployment labels (`local` / `test` / `dev`) are NOT sufficient.
 * Synthetic recovery requires explicit isolation controls + synthetic dataset
 * + environment verification. Shared/prod/pilot and AWS Test with real accounts
 * are refused. Deterministic attestation-secret fallbacks are only allowed when
 * isolation is fully verified.
 */
export const SYNTHETIC_RECOVERY_ISOLATION_VERSION = 'r9-02-isolation-v1' as const;

/** Deployment labels that may host an isolated synthetic rehearsal when flags are set. */
export const ISOLATION_CANDIDATE_ENVS = ['local', 'test', 'rehearsal', 'dev'] as const;

/** Always refuse synthetic recovery — shared / live populations. */
export const FORBIDDEN_SYNTHETIC_RECOVERY_ENVS = [
  'prod',
  'production',
  'staging',
  'pilot',
  'aws-test',
  'kx-test',
  'shared-test',
] as const;

export interface SyntheticRecoveryIsolationInput {
  deploymentEnvironment: string;
  processEnv: NodeJS.ProcessEnv | Record<string, string | undefined>;
  /** Optional live cutover signal from config (must stay off). */
  keycloakCutover?: 'off' | string;
  /** Optional live real-user migration flag (must stay false). */
  liveRealUserMigration?: boolean;
}

export interface SyntheticRecoveryIsolationControls {
  isolatedEnvFlag: boolean;
  syntheticDatasetFlag: boolean;
  isolationVerifiedFlag: boolean;
  allowRealAccounts: boolean;
  realUserMigrationEnv: boolean;
  realCutoverEnv: boolean;
  deploymentEnvironment: string;
  candidateEnv: boolean;
  forbiddenEnv: boolean;
}

export type SyntheticRecoveryIsolationResult =
  | {
      ok: true;
      version: typeof SYNTHETIC_RECOVERY_ISOLATION_VERSION;
      controls: SyntheticRecoveryIsolationControls;
      /** Only then may a process invent a non-secret deterministic attestation material. */
      allowDeterministicAttestationFallback: true;
    }
  | {
      ok: false;
      version: typeof SYNTHETIC_RECOVERY_ISOLATION_VERSION;
      code: string;
      reasons: string[];
      controls: SyntheticRecoveryIsolationControls;
      allowDeterministicAttestationFallback: false;
    };

function flagOn(env: SyntheticRecoveryIsolationInput['processEnv'], key: string): boolean {
  const v = String(env[key] ?? '')
    .trim()
    .toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

function normalizeEnv(raw: string): string {
  return raw.trim().toLowerCase().replace(/^kx-/, '');
}

export function readSyntheticRecoveryIsolationControls(
  input: SyntheticRecoveryIsolationInput,
): SyntheticRecoveryIsolationControls {
  const rawEnv = (input.deploymentEnvironment || 'local').trim().toLowerCase();
  const deploymentEnvironment = normalizeEnv(rawEnv);
  const env = input.processEnv;
  // Forbid shared AWS Test labels on the pre-strip value (`kx-test`) and post-strip aliases.
  const forbiddenEnv =
    (FORBIDDEN_SYNTHETIC_RECOVERY_ENVS as readonly string[]).includes(rawEnv) ||
    (FORBIDDEN_SYNTHETIC_RECOVERY_ENVS as readonly string[]).includes(deploymentEnvironment) ||
    rawEnv === 'kx-test' ||
    rawEnv === 'aws-test' ||
    rawEnv === 'shared-test';
  return {
    isolatedEnvFlag: flagOn(env, 'KX_IDP_ISOLATED_ENV'),
    syntheticDatasetFlag: flagOn(env, 'KX_IDP_SYNTHETIC_DATASET'),
    isolationVerifiedFlag: flagOn(env, 'KX_IDP_ISOLATION_VERIFIED'),
    allowRealAccounts: flagOn(env, 'KX_IDP_ALLOW_REAL_ACCOUNTS'),
    realUserMigrationEnv: flagOn(env, 'KX_IDP_REAL_USER_MIGRATION') || input.liveRealUserMigration === true,
    realCutoverEnv:
      flagOn(env, 'KX_IDP_KEYCLOAK_CUTOVER') ||
      (typeof input.keycloakCutover === 'string' && input.keycloakCutover !== 'off'),
    deploymentEnvironment: forbiddenEnv ? rawEnv : deploymentEnvironment,
    candidateEnv:
      !forbiddenEnv && (ISOLATION_CANDIDATE_ENVS as readonly string[]).includes(deploymentEnvironment),
    forbiddenEnv,
  };
}

/**
 * Evaluate whether synthetic recovery / drills / infra attest minting may run.
 * Fail-closed: missing any required control → not isolated.
 */
export function evaluateSyntheticRecoveryIsolation(
  input: SyntheticRecoveryIsolationInput,
): SyntheticRecoveryIsolationResult {
  const controls = readSyntheticRecoveryIsolationControls(input);
  const reasons: string[] = [];

  if (controls.forbiddenEnv) {
    reasons.push(`deployment environment '${controls.deploymentEnvironment}' forbids synthetic recovery`);
  }
  if (!controls.candidateEnv) {
    reasons.push(
      `deployment environment '${controls.deploymentEnvironment}' is not an isolation candidate (need one of ${ISOLATION_CANDIDATE_ENVS.join(', ')})`,
    );
  }
  if (!controls.isolatedEnvFlag) {
    reasons.push('KX_IDP_ISOLATED_ENV=1 required (env label alone is insufficient)');
  }
  if (!controls.syntheticDatasetFlag) {
    reasons.push('KX_IDP_SYNTHETIC_DATASET=1 required (synthetic-only population)');
  }
  if (!controls.isolationVerifiedFlag && controls.deploymentEnvironment !== 'local') {
    // local unit/dev boxes may omit the third flag; shared candidates must verify.
    reasons.push('KX_IDP_ISOLATION_VERIFIED=1 required for non-local candidate environments');
  }
  if (controls.allowRealAccounts) {
    reasons.push('KX_IDP_ALLOW_REAL_ACCOUNTS forbids synthetic recovery isolation');
  }
  if (controls.realUserMigrationEnv) {
    reasons.push('real-user migration / cutover flags forbid synthetic recovery');
  }
  if (controls.realCutoverEnv) {
    reasons.push('Keycloak cutover must stay OFF for synthetic recovery');
  }

  if (reasons.length) {
    let code = 'ISOLATED_ENV_REQUIRED';
    if (controls.forbiddenEnv) code = 'SYNTHETIC_RECOVERY_FORBIDDEN_IN_SHARED_ENV';
    else if (controls.allowRealAccounts) code = 'SYNTHETIC_RECOVERY_REAL_ACCOUNTS_FORBIDDEN';
    else if (controls.realUserMigrationEnv || controls.realCutoverEnv) {
      code = 'SYNTHETIC_RECOVERY_CUTOVER_FORBIDDEN';
    } else if (!controls.isolatedEnvFlag || !controls.syntheticDatasetFlag) {
      code = 'SYNTHETIC_RECOVERY_ISOLATION_CONTROLS_REQUIRED';
    }
    return {
      ok: false,
      version: SYNTHETIC_RECOVERY_ISOLATION_VERSION,
      code,
      reasons,
      controls,
      allowDeterministicAttestationFallback: false,
    };
  }

  return {
    ok: true,
    version: SYNTHETIC_RECOVERY_ISOLATION_VERSION,
    controls,
    allowDeterministicAttestationFallback: true,
  };
}

export function isStrictIsolatedRehearsal(input: SyntheticRecoveryIsolationInput): boolean {
  return evaluateSyntheticRecoveryIsolation(input).ok;
}

/**
 * Startup / boot gate: refuse dangerous misconfiguration.
 * - Isolation flags must never be set in forbidden shared/prod envs.
 * - Deterministic attestation fallback material must never appear as an explicit shared-env secret.
 */
export function assertRecoveryEnvSafeAtStartup(input: SyntheticRecoveryIsolationInput): void {
  const controls = readSyntheticRecoveryIsolationControls(input);
  const secret = String(input.processEnv.KX_IDP_RECOVERY_ATTESTATION_SECRET ?? '').trim();

  if (controls.forbiddenEnv && (controls.isolatedEnvFlag || controls.syntheticDatasetFlag)) {
    throw new Error(
      `REFUSING TO START: synthetic recovery isolation flags set in shared environment '${controls.deploymentEnvironment}'`,
    );
  }

  if (controls.forbiddenEnv && secret.startsWith('isolated-recovery-attest:')) {
    throw new Error(
      `REFUSING TO START: deterministic recovery attestation secret is forbidden in '${controls.deploymentEnvironment}'`,
    );
  }

  if (!controls.forbiddenEnv && secret.startsWith('isolated-recovery-attest:')) {
    const iso = evaluateSyntheticRecoveryIsolation(input);
    if (!iso.ok) {
      throw new Error(
        'REFUSING TO START: deterministic recovery attestation secret requires verified synthetic isolation controls',
      );
    }
  }
}
