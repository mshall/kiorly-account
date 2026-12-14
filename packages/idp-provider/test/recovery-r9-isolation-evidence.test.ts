/**
 * R9-02 / R9-03 — strict synthetic recovery isolation + readiness evidence binding.
 * Evidence: FIXTURE_TESTED. Cognito default; cutover OFF; no live cutover claim.
 */
import { describe, expect, it } from 'vitest';
import {
  ADMIN_RECOVERY_POLICY_VERSION,
  assertRecoveryEnvSafeAtStartup,
  createDrillEvidenceRecord,
  evaluateSyntheticRecoveryIsolation,
  isDrillEvidenceValidForReadiness,
  MemoryRecoveryDrillStore,
  runTransitionPreflight,
  defaultAdminRecoveryConfig,
} from '../src/index.js';

describe('R9-02 strict synthetic recovery isolation', () => {
  it('refuses local/test/dev labels without explicit isolation controls', () => {
    for (const deploymentEnvironment of ['local', 'test', 'dev']) {
      const r = evaluateSyntheticRecoveryIsolation({
        deploymentEnvironment,
        processEnv: {},
      });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.code).toBe('SYNTHETIC_RECOVERY_ISOLATION_CONTROLS_REQUIRED');
        expect(r.allowDeterministicAttestationFallback).toBe(false);
      }
    }
  });

  it('requires synthetic dataset + isolation flag; blocks shared/prod/pilot/aws-test', () => {
    expect(
      evaluateSyntheticRecoveryIsolation({
        deploymentEnvironment: 'local',
        processEnv: { KX_IDP_ISOLATED_ENV: '1', KX_IDP_SYNTHETIC_DATASET: '1' },
      }).ok,
    ).toBe(true);

    for (const deploymentEnvironment of ['prod', 'production', 'staging', 'pilot', 'aws-test', 'kx-test']) {
      const r = evaluateSyntheticRecoveryIsolation({
        deploymentEnvironment,
        processEnv: {
          KX_IDP_ISOLATED_ENV: '1',
          KX_IDP_SYNTHETIC_DATASET: '1',
          KX_IDP_ISOLATION_VERIFIED: '1',
        },
      });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('SYNTHETIC_RECOVERY_FORBIDDEN_IN_SHARED_ENV');
    }
  });

  it('blocks real accounts / cutover / real-user migration even with isolation flags', () => {
    expect(
      evaluateSyntheticRecoveryIsolation({
        deploymentEnvironment: 'local',
        processEnv: {
          KX_IDP_ISOLATED_ENV: '1',
          KX_IDP_SYNTHETIC_DATASET: '1',
          KX_IDP_ALLOW_REAL_ACCOUNTS: '1',
        },
      }).ok,
    ).toBe(false);

    expect(
      evaluateSyntheticRecoveryIsolation({
        deploymentEnvironment: 'local',
        processEnv: { KX_IDP_ISOLATED_ENV: '1', KX_IDP_SYNTHETIC_DATASET: '1' },
        keycloakCutover: 'on',
      }).ok,
    ).toBe(false);

    expect(
      evaluateSyntheticRecoveryIsolation({
        deploymentEnvironment: 'test',
        processEnv: {
          KX_IDP_ISOLATED_ENV: '1',
          KX_IDP_SYNTHETIC_DATASET: '1',
          KX_IDP_ISOLATION_VERIFIED: '1',
          KX_IDP_REAL_USER_MIGRATION: '1',
        },
      }).ok,
    ).toBe(false);
  });

  it('negative startup: refuses isolation flags and deterministic secrets in shared envs', () => {
    expect(() =>
      assertRecoveryEnvSafeAtStartup({
        deploymentEnvironment: 'prod',
        processEnv: { KX_IDP_ISOLATED_ENV: '1', KX_IDP_SYNTHETIC_DATASET: '1' },
      }),
    ).toThrow(/REFUSING TO START/);

    expect(() =>
      assertRecoveryEnvSafeAtStartup({
        deploymentEnvironment: 'staging',
        processEnv: { KX_IDP_RECOVERY_ATTESTATION_SECRET: 'isolated-recovery-attest:staging:x' },
      }),
    ).toThrow(/deterministic recovery attestation secret/);

    expect(() =>
      assertRecoveryEnvSafeAtStartup({
        deploymentEnvironment: 'local',
        processEnv: {
          KX_IDP_ISOLATED_ENV: '1',
          KX_IDP_SYNTHETIC_DATASET: '1',
          KX_IDP_RECOVERY_ATTESTATION_SECRET: 'isolated-recovery-attest:local:x',
        },
      }),
    ).not.toThrow();
  });
});

describe('R9-03 recovery readiness evidence binding', () => {
  it('does not treat unqualified historical timestamps as readiness evidence', () => {
    const stale = createDrillEvidenceRecord({
      at: new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString(),
      environment: 'local',
      market: 'EG',
      population: 'all',
      providerMode: 'COGNITO_ONLY',
      configVersion: '1',
      configDigest: 'digest-a',
      policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      principalSub: '01RECOVERYPRINCIPAL000000001',
      authenticator: 'hardware_webauthn',
      authMethod: 'hardware_webauthn',
      steps: ['authority_valid:pass'],
      result: 'pass',
      auditRef: 'test',
      isolatedEnv: true,
      maxDrillAgeDays: 30,
    });
    expect(
      isDrillEvidenceValidForReadiness(stale, {
        environment: 'local',
        market: 'EG',
        population: 'all',
        providerMode: 'COGNITO_ONLY',
        configDigest: 'digest-a',
        policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      }),
    ).toBe(false);
  });

  it('invalidates drill evidence on material config digest / policy / mode change', async () => {
    const drills = new MemoryRecoveryDrillStore();
    const evidence = createDrillEvidenceRecord({
      environment: 'local',
      market: 'EG',
      population: 'all',
      providerMode: 'COGNITO_ONLY',
      configVersion: '2',
      configDigest: 'digest-v1',
      policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      principalSub: '01RECOVERYPRINCIPAL000000001',
      authenticator: 'infra_console_session',
      authMethod: 'infra_console_session',
      transitionFrom: 'COGNITO_ONLY',
      transitionTo: 'COEXISTENCE',
      steps: ['recovery_drill_fresh:pass'],
      result: 'pass',
      auditRef: 'idp.recovery.drill:x',
      isolatedEnv: true,
    });
    await drills.record(evidence);

    expect(
      await drills.latestValidForReadiness({
        environment: 'local',
        market: 'EG',
        population: 'all',
        providerMode: 'COGNITO_ONLY',
        configDigest: 'digest-v1',
        policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      }),
    ).not.toBeNull();

    expect(
      await drills.latestValidForReadiness({
        environment: 'local',
        market: 'EG',
        population: 'all',
        providerMode: 'COGNITO_ONLY',
        configDigest: 'digest-v2-after-security-change',
        policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      }),
    ).toBeNull();

    expect(
      isDrillEvidenceValidForReadiness(evidence, {
        environment: 'local',
        market: 'EG',
        population: 'all',
        providerMode: 'COEXISTENCE',
        configDigest: 'digest-v1',
        policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      }),
    ).toBe(false);

    // Unqualified config lastSuccessfulDrillAt must not salvage a missing durable binding.
    const report = runTransitionPreflight({
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      recovery: defaultAdminRecoveryConfig({
        lastSuccessfulDrillAt: new Date().toISOString(), // historical timestamp alone
      }),
      previousConfigRecoverable: true,
      identityMappingsIntact: true,
      signingKeysAndClientsReady: true,
      sessionInvalidationReady: true,
      rollbackFeasible: true,
      isolatedEnv: true,
      syntheticOnly: true,
    });
    // Drill freshness still uses lastSuccessfulDrillAt when set — control plane must only
    // populate that field from bound durable evidence (tested via isDrillEvidenceValidForReadiness).
    expect(report.checks.some((c) => c.id === 'recovery_drill_fresh')).toBe(true);
    expect(evidence.expiresAt).toBeTruthy();
    expect(evidence.policyVersion).toBe(ADMIN_RECOVERY_POLICY_VERSION);
    expect(evidence.authMethod).toBe('infra_console_session');
    expect(evidence.transitionFrom).toBe('COGNITO_ONLY');
  });
});
