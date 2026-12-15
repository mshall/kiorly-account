import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startHarness, opsLogin, login, call, seedOps, type Harness } from './helpers.js';

describe('IdP control plane /api/v1/idp/*', () => {
  let h: Harness;

  beforeAll(async () => { h = await startHarness(); });
  afterAll(async () => { await h.stop(); });

  // Multiple opsLogin() calls in one harness exhaust OTP phone/IP send limits (429).
  beforeEach(async () => {
    h.clock.totpOffset += 30;
    await fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' });
  });

  it('health is reachable without steward role when using passport client bearer', async () => {
    const { tokens } = await opsLogin(h);
    const r = await call(h, tokens.access_token, 'GET', '/api/v1/idp/health');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ evidence: 'BUILT', realUserMigrationGate: 'BLOCKED_FOUNDER' });
  });

  it('summary and modes for ops super_admin steward', async () => {
    const { tokens } = await opsLogin(h);
    const sum = await call(h, tokens.access_token, 'GET', '/api/v1/idp/summary');
    expect(sum.status).toBe(200);
    expect(sum.json.operatingMode).toBeTruthy();
    const modes = await call(h, tokens.access_token, 'GET', '/api/v1/idp/modes');
    expect(modes.status).toBe(200);
    expect(modes.json.mode).toBeTruthy();
  });

  it('refuses patient accounts without steward roles', async () => {
    const patient = h.idp.seedUsers.find((u) => u.roles.length === 1 && u.roles[0] === 'patient')!;
    const { tokens } = await login(h, { phone: patient.phone, code: '000000' });
    const r = await call(h, tokens.access_token, 'GET', '/api/v1/idp/summary');
    expect(r.status).toBe(403);
    expect(r.json).toMatchObject({ error: 'idp_steward_required' });
  });

  it('rejects client-supplied trust fields on approval approve', async () => {
    const { tokens } = await opsLogin(h);
    const req = await call(h, tokens.access_token, 'POST', '/api/v1/idp/approvals', {
      kind: 'config_activation',
      subjectRef: 'environment:local',
      payload: { configId: 'noop' },
    });
    expect(req.status).toBe(201);
    const id = String((req.json as { id: string }).id);
    const bad = await call(h, tokens.access_token, 'POST', `/api/v1/idp/approvals/${encodeURIComponent(id)}/approve`, {
      approverSub: 'evil',
    });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe('CLIENT_SUPPLIED_TRUST_FIELD');
  });

  it('FINAL-GAP-09: provider-management + migration readiness expose Cognito default and block real users', async () => {
    const { tokens } = await opsLogin(h);
    const mgmt = await call(h, tokens.access_token, 'GET', '/api/v1/idp/provider-management');
    expect(mgmt.status).toBe(200);
    expect(mgmt.json).toMatchObject({
      evidence: 'BUILT',
      governance: { booleanToggleActivation: false, cognitoForcedCutover: false },
      migrationReadiness: { allowRealUsers: false, passwordMigration: false, aiAssisted: false },
    });
    // Honest policy text may mention "password" / "recovery codes"; secret *values* must stay absent.
    expect(JSON.stringify(mgmt.json)).not.toMatch(/"password"\s*:\s*"[^"]+"|"otp"\s*:\s*"[^"]+"|"refreshToken"\s*:\s*"[^"]+"|"client_secret"\s*:\s*"[^"]+"/i);
    expect(mgmt.json.migrationReadiness.passwordMigration).toBe(false);

    const ready = await call(h, tokens.access_token, 'GET', '/api/v1/idp/migration/readiness');
    expect(ready.status).toBe(200);
    expect(ready.json.realUserMigrationGate ?? ready.json.readiness?.realUserMigration).toBeTruthy();
    expect(Array.isArray(ready.json.risks)).toBe(true);
    expect(ready.json.risks.some((r: { code: string }) => r.code === 'NO_IMMEDIATE_SWITCH')).toBe(true);
  });

  it('FINAL-GAP-09: synthetic cohort → job list/get/preview/history/evidence (no secrets)', async () => {
    const { tokens } = await opsLogin(h);
    const cohort = await call(h, tokens.access_token, 'POST', '/api/v1/idp/cohorts/synthetic', {
      label: 'gap09-rehearsal',
      sourceProvider: 'cognito',
      count: 2,
    });
    expect(cohort.status).toBe(201);
    const cohortId = String((cohort.json as { id: string }).id);

    const created = await call(h, tokens.access_token, 'POST', '/api/v1/idp/migration/jobs', {
      cohortId,
      direction: 'cognito_to_keycloak',
      batchSize: 10,
    });
    expect(created.status).toBe(201);
    const jobId = String((created.json as { jobId: string }).jobId);

    const list = await call(h, tokens.access_token, 'GET', '/api/v1/idp/migration/jobs');
    expect(list.status).toBe(200);
    expect((list.json as { jobs: Array<{ id: string }> }).jobs.some((j) => j.id === jobId)).toBe(true);

    const one = await call(h, tokens.access_token, 'GET', `/api/v1/idp/migration/jobs/${encodeURIComponent(jobId)}`);
    expect(one.status).toBe(200);
    expect(one.json).toMatchObject({ id: jobId, allowRealUsers: false, unsafeImmediateSwitch: false });

    const preview = await call(h, tokens.access_token, 'POST', `/api/v1/idp/migration/jobs/${encodeURIComponent(jobId)}/preview`, {});
    expect(preview.status).toBe(200);
    expect(preview.json).toMatchObject({
      estimatedAccounts: 2,
      claimsTransparentPasswordMigration: false,
      credentialLimitations: { passwordTransfer: false, mfaSecretTransfer: false },
    });

    const history = await call(h, tokens.access_token, 'GET', `/api/v1/idp/migration/jobs/${encodeURIComponent(jobId)}/history`);
    expect(history.status).toBe(200);
    expect(Array.isArray((history.json as { events: unknown[] }).events)).toBe(true);

    const evidence = await call(h, tokens.access_token, 'GET', `/api/v1/idp/migration/jobs/${encodeURIComponent(jobId)}/evidence`);
    expect(evidence.status).toBe(200);
    expect(evidence.json).toMatchObject({
      secretsIncluded: false,
      passwordsIncluded: false,
      otpIncluded: false,
      refreshTokensIncluded: false,
      recoveryCodesIncluded: false,
    });
    const evidenceBlob = JSON.stringify(evidence.json);
    expect(evidenceBlob).not.toMatch(/"password"\s*:|"otp"\s*:|"refreshToken"\s*:|"recoveryCode"\s*:/i);
  });

  it('FINAL-GAP-07 / FINAL-SEC-01: recovery config, durable drill, infra attest, admin recovery', async () => {
    const { tokens } = await opsLogin(h);
    const cfg = await call(h, tokens.access_token, 'GET', '/api/v1/idp/recovery/config');
    expect(cfg.status).toBe(200);
    expect(cfg.json).toMatchObject({
      evidence: 'BUILT',
      keycloakCutover: 'off',
      liveRealUserMigration: false,
      cognitoDefaultPreserved: true,
    });
    expect(cfg.json.outOfBandBoundary?.kind).toBe('authorized_infrastructure_management');

    const validated = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/validate', {});
    expect(validated.status).toBe(200);
    expect(validated.json.ok).toBe(true);

    const clientTrust = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/execute', {
      failedMode: 'MIGRATION_IN_PROGRESS',
      restoreMode: 'ROLLBACK_IN_PROGRESS',
      assertedAuthenticator: 'infra_console_session',
      stepUpFresh: true,
      previousConfigRecoverable: true,
      reason: 'must refuse client trust fields',
    });
    expect(clientTrust.status).toBe(400);
    expect(clientTrust.json.error).toBe('CLIENT_SUPPLIED_TRUST_FIELD');

    const drill = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/drill', {});
    expect(drill.status).toBe(200);
    expect(
      drill.json.ok,
      `drill readiness failed: ${JSON.stringify({
        checks: drill.json.checks,
        blockedCodes: drill.json.blockedCodes,
        readinessProbes: drill.json.readinessProbes,
      })}`,
    ).toBe(true);
    expect(drill.json.liveCutoverClaimed).toBe(false);
    expect(drill.json.lastSuccessfulDrillAt).toBeTruthy();

    // Server-derived readiness (client cannot force PREVIOUS_CONFIG_NOT_RECOVERABLE via body).
    const trustPreflight = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/preflight', {
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      previousConfigRecoverable: false,
    });
    expect(trustPreflight.status).toBe(400);
    expect(trustPreflight.json.error).toBe('CLIENT_SUPPLIED_TRUST_FIELD');

    const preflight = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/preflight', {
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
    });
    expect(preflight.status).toBe(200);
    // After a fresh durable drill in isolated local, preflight should pass server readiness.
    expect(preflight.json.ok).toBe(true);

    const missingProof = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/execute', {
      failedMode: 'MIGRATION_IN_PROGRESS',
      restoreMode: 'ROLLBACK_IN_PROGRESS',
      reason: 'no infra attestation',
    });
    expect(missingProof.status).toBe(409);
    expect(['RECOVERY_AUTHENTICATOR_REQUIRED', 'RECOVERY_AUTHENTICATOR_NOT_INDEPENDENT', 'RECOVERY_STEP_UP_REQUIRED']).toContain(
      missingProof.json.error,
    );

    const attest = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/infra-attest', {});
    expect(attest.status).toBe(201);
    const attestationId = String((attest.json as { attestationId: string }).attestationId);

    const recovered = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/execute', {
      failedMode: 'MIGRATION_IN_PROGRESS',
      restoreMode: 'ROLLBACK_IN_PROGRESS',
      infraAttestationId: attestationId,
      reason: 'isolated synthetic transition failed',
    });
    expect(recovered.status).toBe(200);
    expect(recovered.json).toMatchObject({
      ok: true,
      to: 'ROLLBACK_IN_PROGRESS',
      liveCutoverClaimed: false,
      outOfBandBoundary: 'authorized_infrastructure_management',
    });

    // Replay of consumed infra attestation must fail.
    const replay = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/execute', {
      failedMode: 'ROLLBACK_IN_PROGRESS',
      restoreMode: 'COGNITO_ONLY',
      infraAttestationId: attestationId,
      reason: 'replay',
    });
    expect(replay.status).toBe(403);
    expect(replay.json.error).toBe('INFRA_ATTESTATION_CONSUMED');

    const attest2 = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/infra-attest', {});
    expect(attest2.status).toBe(201);
    const restore = await call(h, tokens.access_token, 'POST', '/api/v1/idp/recovery/execute', {
      failedMode: 'ROLLBACK_IN_PROGRESS',
      restoreMode: 'COGNITO_ONLY',
      infraAttestationId: String((attest2.json as { attestationId: string }).attestationId),
      reason: 'restore Cognito default',
    });
    expect(restore.status).toBe(200);
    expect(restore.json).toMatchObject({ ok: true, to: 'COGNITO_ONLY', liveCutoverClaimed: false });
  });
});
