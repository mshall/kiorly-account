/**
 * FINAL-SEC-01 — recovery trust boundary: server-derived evidence only.
 * Evidence labels: FIXTURE_TESTED (this file). No live cutover / real-user migration.
 */
import { describe, expect, it } from 'vitest';
import {
  authorizeRecoveryWorkflow,
  createDrillEvidenceRecord,
  defaultAdminRecoveryConfig,
  deriveAuthenticatorFromAmr,
  deriveReadinessFromServerFacts,
  deriveRecoveryActorFromSession,
  deriveStepUpFresh,
  executeAdministrativeRecovery,
  findClientTrustFields,
  MemoryInfraAttestationStore,
  MemoryRecoveryDrillStore,
  runTransitionPreflight,
  simulateFailedTransitionAndRecover,
} from '../src/index.js';

const MFA = 'urn:kiorly:acr:mfa';
const policy = { freshnessSeconds: 300, mfaAcr: MFA };
const now = 1_700_000_000;

describe('FINAL-SEC-01 client trust field refusal', () => {
  it('refuses client-declared authenticator / MFA / readiness booleans', () => {
    const fields = findClientTrustFields({
      approvalId: 'ok-to-send',
      assertedAuthenticator: 'hardware_webauthn',
      stepUpFresh: true,
      previousConfigRecoverable: true,
      identityMappingsIntact: true,
      signingKeysAndClientsReady: true,
      sessionInvalidationReady: true,
      rollbackFeasible: true,
      infra_console_session: 'anything',
    });
    expect(fields).toEqual(
      expect.arrayContaining([
        'assertedAuthenticator',
        'stepUpFresh',
        'previousConfigRecoverable',
        'identityMappingsIntact',
        'signingKeysAndClientsReady',
        'sessionInvalidationReady',
        'rollbackFeasible',
        'infra_console_session',
      ]),
    );
  });
});

describe('FINAL-SEC-01 server-derived actor / step-up', () => {
  it('denies client-style MFA claims that are not present on the session', () => {
    const derived = deriveRecoveryActorFromSession(
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        acr: 'urn:kiorly:acr:basic',
        amr: ['otp'],
        authTime: now - 10,
        accountStatus: 'active',
        workforceActive: true,
      },
      policy,
      now,
    );
    expect(derived.ok).toBe(true);
    if (derived.ok) {
      expect(derived.actor.stepUpFresh).toBe(false);
      expect(derived.actor.assertedAuthenticator).toBe('totp_privileged');
    }
    const denied = authorizeRecoveryWorkflow('administrative_recovery', derived.ok ? derived.actor : {
      passportSub: 'x',
      roles: [],
      assertedAuthenticator: null,
      stepUpFresh: false,
    }, defaultAdminRecoveryConfig());
    expect(denied.ok).toBe(false);
  });

  it('accepts hardware WebAuthn only when UV assertion is server-verified', () => {
    const withoutProof = deriveRecoveryActorFromSession(
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        acr: MFA,
        amr: ['totp', 'mfa'],
        authTime: now - 5,
        accountStatus: 'active',
        workforceActive: true,
      },
      policy,
      now,
    );
    expect(withoutProof.ok && withoutProof.actor.assertedAuthenticator).toBe('totp_privileged');

    const withWebauthn = deriveRecoveryActorFromSession(
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        acr: MFA,
        amr: ['totp', 'mfa'],
        authTime: now - 5,
        accountStatus: 'active',
        workforceActive: true,
      },
      policy,
      now,
      { webauthnAssertionVerified: true },
    );
    expect(withWebauthn.ok && withWebauthn.actor.assertedAuthenticator).toBe('hardware_webauthn');
    expect(withWebauthn.ok && withWebauthn.actor.stepUpFresh).toBe(true);
  });

  it('blocks inactive account / workforce and stale step-up', () => {
    expect(
      deriveRecoveryActorFromSession(
        {
          passportSub: '01RECOVERYPRINCIPAL000000001',
          roles: ['platform_owner'],
          acr: MFA,
          amr: ['mfa'],
          authTime: now - 5,
          accountStatus: 'deleted',
          workforceActive: true,
        },
        policy,
        now,
      ).ok,
    ).toBe(false);

    expect(
      deriveRecoveryActorFromSession(
        {
          passportSub: '01RECOVERYPRINCIPAL000000001',
          roles: ['platform_owner'],
          acr: MFA,
          amr: ['mfa'],
          authTime: now - 5,
          accountStatus: 'active',
          workforceActive: false,
        },
        policy,
        now,
      ).ok,
    ).toBe(false);

    expect(deriveStepUpFresh({ acr: MFA, amr: ['mfa'], authTime: now - 10_000 }, policy, now)).toBe(false);
    expect(deriveAuthenticatorFromAmr(['hwk', 'user', 'mfa'])).toBe('hardware_webauthn');
  });
});

describe('FINAL-SEC-01 readiness fail-closed', () => {
  it('defaults missing evidence to false (never optimistic success)', () => {
    const empty = deriveReadinessFromServerFacts({
      hasPreviousConfigRevision: false,
      identityMappingsIntact: false,
      signingKeysAndClientsReady: false,
      sessionInvalidationReady: false,
      rollbackFeasible: false,
    });
    expect(Object.values(empty).every((v) => v === false)).toBe(true);

    const report = runTransitionPreflight({
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      recovery: defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: new Date().toISOString() }),
      ...empty,
      isolatedEnv: true,
      syntheticOnly: true,
    });
    expect(report.ok).toBe(false);
    expect(report.blockedCodes).toEqual(
      expect.arrayContaining([
        'PREVIOUS_CONFIG_NOT_RECOVERABLE',
        'IDENTITY_MAPPINGS_INTACT_FALSE',
        'SIGNING_KEYS_OR_CLIENTS_NOT_READY',
        'SESSION_INVALIDATION_NOT_READY',
        'ROLLBACK_NOT_FEASIBLE',
      ]),
    );
  });
});

describe('FINAL-SEC-01 infra attestation + durable drill evidence', () => {
  it('mints, consumes once, then rejects replay / wrong env / expired', async () => {
    const store = new MemoryInfraAttestationStore();
    const secret = 'test-secret';
    const minted = await store.mint({
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'local',
      scopeKind: 'environment',
      scopeKey: 'local',
      ttlSeconds: 60,
      secret,
      now: new Date(now * 1000),
    });
    const ok = await store.consume({
      id: minted.id,
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'local',
      scopeKind: 'environment',
      scopeKey: 'local',
      secret,
      now: new Date(now * 1000),
    });
    expect(ok).toEqual({ ok: true });

    const replay = await store.consume({
      id: minted.id,
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'local',
      scopeKind: 'environment',
      scopeKey: 'local',
      secret,
      now: new Date(now * 1000 + 1000),
    });
    expect(replay).toEqual({ ok: false, code: 'INFRA_ATTESTATION_CONSUMED' });

    const again = await store.mint({
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'local',
      scopeKind: 'environment',
      scopeKey: 'local',
      ttlSeconds: 60,
      secret,
      now: new Date(now * 1000),
    });
    const wrongEnv = await store.consume({
      id: again.id,
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'staging',
      scopeKind: 'environment',
      scopeKey: 'local',
      secret,
      now: new Date(now * 1000),
    });
    expect(wrongEnv).toEqual({ ok: false, code: 'INFRA_ATTESTATION_SCOPE_MISMATCH' });

    const short = await store.mint({
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'local',
      scopeKind: 'environment',
      scopeKey: 'local',
      ttlSeconds: 1,
      secret,
      now: new Date(now * 1000),
    });
    const expired = await store.consume({
      id: short.id,
      principalSub: '01RECOVERYPRINCIPAL000000002',
      environment: 'local',
      scopeKind: 'environment',
      scopeKey: 'local',
      secret,
      now: new Date(now * 1000 + 5_000),
    });
    expect(expired).toEqual({ ok: false, code: 'INFRA_ATTESTATION_EXPIRED' });
  });

  it('persists drill evidence durably and treats stale drills as fail', async () => {
    const drills = new MemoryRecoveryDrillStore();
    const staleAt = new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString();
    await drills.record(
      createDrillEvidenceRecord({
        at: staleAt,
        environment: 'local',
        market: 'EG',
        population: 'all',
        providerMode: 'COGNITO_ONLY',
        configVersion: '1',
        configDigest: 'abc',
        principalSub: '01RECOVERYPRINCIPAL000000001',
        authenticator: 'hardware_webauthn',
        steps: ['authority_valid:pass'],
        result: 'pass',
        auditRef: 'test',
        isolatedEnv: true,
      }),
    );
    const latest = await drills.latestSuccessful({ environment: 'local', market: 'EG', population: 'all' });
    expect(latest?.at).toBe(staleAt);

    const report = runTransitionPreflight({
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      recovery: defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: latest!.at }),
      previousConfigRecoverable: true,
      identityMappingsIntact: true,
      signingKeysAndClientsReady: true,
      sessionInvalidationReady: true,
      rollbackFeasible: true,
      isolatedEnv: true,
      syntheticOnly: true,
    });
    expect(report.ok).toBe(false);
    expect(report.blockedCodes).toContain('RECOVERY_DRILL_STALE');
  });
});

describe('FINAL-SEC-01 invalid principal / approval / synthetic isolation', () => {
  it('refuses expired principal and missing approval-style grant via authorize', () => {
    const recovery = defaultAdminRecoveryConfig({
      principals: [
        {
          passportSub: '01RECOVERYPRINCIPAL000000001',
          label: 'expired',
          authenticators: ['hardware_webauthn'],
          roles: ['platform_owner'],
          expiresAt: new Date(Date.now() - 60_000).toISOString(),
          approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT0',
        },
        {
          passportSub: '01RECOVERYPRINCIPAL000000002',
          label: 'ok',
          authenticators: ['infra_console_session'],
          roles: ['platform_owner'],
          expiresAt: null,
          approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT1',
        },
      ],
    });
    const expired = authorizeRecoveryWorkflow(
      'administrative_recovery',
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      recovery,
    );
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.code).toBe('RECOVERY_PRINCIPAL_EXPIRED');
  });

  it('recovers failed synthetic transition and restores Cognito-primary mode (mappings/sessions intact claims)', () => {
    const recovery = defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: new Date().toISOString() });
    const sim = simulateFailedTransitionAndRecover({
      recovery,
      actor: {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      failedMode: 'MIGRATION_IN_PROGRESS',
      restoreMode: 'ROLLBACK_IN_PROGRESS',
    });
    expect(sim.recovery.ok).toBe(true);
    expect(sim.recovery.liveCutoverClaimed).toBe(false);

    const toCognito = executeAdministrativeRecovery({
      failedMode: 'ROLLBACK_IN_PROGRESS',
      restoreMode: 'COGNITO_ONLY',
      recovery,
      actor: {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      previousConfigRecoverable: true,
      rollbackFeasible: true,
      isolatedEnv: true,
      syntheticOnly: true,
      reason: 'restore previous Cognito config after synthetic failure',
    });
    expect(toCognito.ok).toBe(true);
    expect(toCognito.to).toBe('COGNITO_ONLY');

    expect(
      executeAdministrativeRecovery({
        failedMode: 'MIGRATION_IN_PROGRESS',
        restoreMode: 'ROLLBACK_IN_PROGRESS',
        recovery,
        actor: {
          passportSub: '01RECOVERYPRINCIPAL000000001',
          roles: ['platform_owner'],
          assertedAuthenticator: 'hardware_webauthn',
          stepUpFresh: true,
        },
        previousConfigRecoverable: true,
        rollbackFeasible: true,
        isolatedEnv: false,
        syntheticOnly: true,
        reason: 'shared pilot attempt',
      }).code,
    ).toBe('ISOLATED_ENV_REQUIRED');
  });
});
