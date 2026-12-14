import { describe, expect, it } from 'vitest';
import {
  checkIdpApprovalForExecution,
  findClientTrustFields,
  payloadDigest,
  validateProviderDraft,
  isValidConfigTransition,
} from '../src/control-plane/index.js';

describe('control-plane approvals (CLOSE-009/010)', () => {
  it('refuses client-supplied trust fields', () => {
    expect(findClientTrustFields({ approvalId: 'x', nested: { approverSub: 'y' } })).toEqual(['nested.approverSub']);
  });

  it('FINAL-SEC-01: refuses recovery readiness and authenticator trust fields', () => {
    expect(
      findClientTrustFields({
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
        rollbackFeasible: true,
      }),
    ).toEqual(expect.arrayContaining(['assertedAuthenticator', 'stepUpFresh', 'rollbackFeasible']));
  });

  it('checks approved unconsumed approval against digest', () => {
    const digest = payloadDigest({ job: 'j1' });
    const check = checkIdpApprovalForExecution(
      {
        id: 'IDPAPR-01',
        kind: 'migration_execute',
        subjectRef: 'job:j1',
        payloadDigest: digest,
        requestedBy: 'sub-a',
        approvedBy: 'sub-b',
        status: 'approved',
        executionStatus: 'not_executed',
        targetEnvironment: 'local',
        identityRealm: 'passport:issuer',
        policyVersion: 'idp-cp-approval-v1',
        expiresAt: new Date(Date.now() + 3600_000),
      },
      { kind: 'migration_execute', subjectRef: 'job:j1', currentPayloadDigest: digest, environment: 'local', identityRealm: 'passport:issuer', now: new Date() },
    );
    expect(check.ok).toBe(true);
  });
});

describe('provider config draft validation (CLOSE-011)', () => {
  it('accepts loopback Keycloak draft in local isolated rehearsal', () => {
    const v = validateProviderDraft(
      {
        kind: 'keycloak',
        issuer: 'http://127.0.0.1:8088/realms/kiorly-consumer',
        poolOrRealm: 'kiorly-consumer',
        audiences: ['kiorex-api'],
        adminApi: { mode: 'keycloak_client_credentials', clientId: 'idp-admin', clientSecretRef: 'env:KX_KEYCLOAK_ADMIN_CLIENT_SECRET' },
      },
      { allowInsecureLoopback: true },
    );
    expect(v.ok).toBe(true);
    expect(v.config?.kind).toBe('keycloak');
  });

  it('rejects draft→active shortcut', () => {
    expect(isValidConfigTransition('DRAFT', 'ACTIVE')).toBe(false);
    expect(isValidConfigTransition('APPROVED', 'ACTIVE')).toBe(true);
  });
});