import { describe, expect, it } from 'vitest';
import { CanonicalIdentityRegistry } from '../src/identity-mapping.js';
import {
  claimsTransparentPasswordMigration,
  getCompatibilityMatrix,
  MigrationEngine,
  summarizeCompatibility,
} from '../src/migration/index.js';
import type { MigrationAccountSnapshot } from '../src/migration/types.js';
import { IDENTITY_PROVIDER_PERMISSIONS, hasIdentityProviderPermission } from '../src/permissions.js';

/** Preserved MAPR id shape from Account #59 Control Center MigrationApproval (do not rebuild). */
const MAPR_ID_PATTERN = /^MAPR-[0-9A-HJKMNP-TV-Z]{26}$/;

const COGNITO_ISSUER = 'http://localhost:4400';
const KEYCLOAK_ISSUER = 'http://127.0.0.1:8088/realms/kiorly-consumer';

function synth(
  over: Partial<MigrationAccountSnapshot> & Pick<MigrationAccountSnapshot, 'canonicalSub'>,
): MigrationAccountSnapshot {
  return {
    kind: 'passwordless_phone',
    sourceProvider: 'cognito',
    sourceIssuer: COGNITO_ISSUER,
    sourceSubject: `cognito-${over.canonicalSub}`,
    hasPassword: false,
    hasTotp: false,
    hasPasskey: false,
    phone: `+2010000${over.canonicalSub.slice(0, 4)}`,
    isRealUser: false,
    ...over,
  };
}

function engine() {
  return new MigrationEngine({
    targetIssuers: {
      cognito: COGNITO_ISSUER,
      keycloak: KEYCLOAK_ISSUER,
    },
  });
}

describe('IDP-08 compatibility matrix', () => {
  it('refuses transparent password migration in both directions', () => {
    for (const direction of ['cognito->keycloak', 'keycloak->cognito'] as const) {
      expect(claimsTransparentPasswordMigration(direction)).toBe(false);
      const summary = summarizeCompatibility(direction);
      expect(summary.claimsTransparentPasswordMigration).toBe(false);
      const password = getCompatibilityMatrix(direction).find((c) => c.aspect === 'password_hash');
      expect(password?.transferability).toBe('not_transferable');
      expect(summary.reenrollAspects).toEqual(
        expect.arrayContaining(['mfa_totp_secret', 'passkey_credential', 'phone_otp_passwordless']),
      );
      expect(summary.notTransferable).toEqual(
        expect.arrayContaining(['password_hash', 'refresh_tokens', 'idp_groups']),
      );
    }
  });

  it('keeps passport roles as MAPR-owned, not IdP group sync', () => {
    const roles = getCompatibilityMatrix('cognito->keycloak').find((c) => c.aspect === 'passport_roles');
    expect(roles?.transferability).toBe('passport_owned');
    expect(roles?.notes.toLowerCase()).toContain('mapr');
  });
});

describe('IDP-08 MigrationEngine', () => {
  it('dry-runs eligibility, conflicts, and re-enroll requirements (synthetic)', () => {
    const eng = engine();
    const accounts = [
      synth({ canonicalSub: 'syn-eligible-1', kind: 'passwordless_phone' }),
      synth({
        canonicalSub: 'syn-password-1',
        kind: 'password',
        hasPassword: true,
        email: 'synth-a@example.test',
      }),
      synth({
        canonicalSub: 'syn-conflict-1',
        targetSubjectHint: 'taken-sub',
      }),
      synth({
        canonicalSub: 'syn-suspended',
        suspended: true,
      }),
    ];

    // Seed a conflicting target binding for syn-conflict-1
    eng.registry.createIdentity({ sub: 'other-owner' });
    eng.registry.linkBinding('other-owner', {
      issuer: KEYCLOAK_ISSUER,
      subject: 'taken-sub',
      provider: 'keycloak',
      status: 'active',
    });

    const job = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      dryRun: true,
      accounts,
    });
    const report = eng.dryRun(job.id, accounts);

    expect(report.claimsTransparentPasswordMigration).toBe(false);
    expect(report.eligible.map((e) => e.canonicalSub).sort()).toEqual([
      'syn-eligible-1',
      'syn-password-1',
    ]);
    expect(report.blocked.map((e) => e.canonicalSub).sort()).toEqual([
      'syn-conflict-1',
      'syn-suspended',
    ]);
    const passwordRow = report.eligible.find((e) => e.canonicalSub === 'syn-password-1');
    expect(passwordRow?.verdict).toBe('eligible_with_reenroll');
    expect(passwordRow?.requiredReenroll).toContain('password');
    expect(eng.audit.list(job.id).some((e) => e.type === 'job.dry_run')).toBe(true);
  });

  it('refuses real-user accounts (BLOCKED_FOUNDER)', () => {
    const eng = engine();
    const accounts = [synth({ canonicalSub: 'real-1', isRealUser: true })];
    const job = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      accounts,
    });
    expect(() => eng.dryRun(job.id, accounts)).toThrow(/real users/i);

    const applyJob = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      batchSize: 10,
      accounts,
    });
    const result = eng.runBatch(applyJob.id, accounts);
    expect(result.items[0]?.status).toBe('failed');
    expect(result.items[0]?.reasons.join(' ')).toMatch(/Real user|BLOCKED_FOUNDER/i);
  });

  it('migrates bidirectional with checkpoint, idempotency, and resume', () => {
    const eng = engine();
    const accounts = [
      synth({ canonicalSub: 'batch-1' }),
      synth({ canonicalSub: 'batch-2', kind: 'privileged_mfa', hasTotp: true }),
      synth({ canonicalSub: 'batch-3' }),
    ];
    const job = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      batchSize: 2,
      accounts,
    });

    eng.recordRollbackSnapshot(job.id, 'COEXISTENCE');
    expect(job.rollbackSnapshotId ?? eng.jobs.get(job.id)?.rollbackSnapshotId).toBeTruthy();

    const first = eng.runBatch(job.id, accounts);
    expect(first.status).toBe('paused');
    expect(first.checkpoint.cursor).toBe(2);
    expect(first.progress.processed).toBeGreaterThan(0);
    expect(first.items.some((i) => i.status === 'reenroll_pending')).toBe(true);

    // Idempotent re-run of same cursor window must not duplicate item rows.
    const beforeCount = first.items.length;
    const again = eng.runBatch(job.id, accounts, { startCursor: 0 });
    expect(again.items.length).toBe(beforeCount);
    expect(
      eng.audit
        .list(job.id)
        .filter((e) => e.type === 'item.skipped' && String(e.detail.reason).includes('Idempotent')),
    ).not.toHaveLength(0);

    const done = eng.resume(job.id, accounts);
    expect(done.status).toBe('completed');
    expect(done.checkpoint.cursor).toBe(3);
    expect(done.progress.percent).toBe(100);

    // Canonical subs preserved; target bindings present.
    for (const a of accounts) {
      const identity = eng.registry.get(a.canonicalSub);
      expect(identity?.sub).toBe(a.canonicalSub);
      expect(identity?.bindings.some((b) => b.provider === 'keycloak')).toBe(true);
    }

    // Reverse direction (Keycloak → Cognito) on a fresh synthetic cohort.
    const reverseAccounts: MigrationAccountSnapshot[] = [
      synth({
        canonicalSub: 'rev-1',
        sourceProvider: 'keycloak',
        sourceIssuer: KEYCLOAK_ISSUER,
        sourceSubject: 'kc-rev-1',
        kind: 'password',
        hasPassword: true,
      }),
    ];
    const reverse = eng.createJob({
      sourceProvider: 'keycloak',
      targetProvider: 'cognito',
      batchSize: 10,
      accounts: reverseAccounts,
    });
    const reverseDone = eng.runBatch(reverse.id, reverseAccounts);
    expect(reverseDone.status).toBe('completed');
    expect(reverseDone.items[0]?.status).toBe('reenroll_pending');
    expect(eng.registry.get('rev-1')?.bindings.some((b) => b.provider === 'cognito')).toBe(true);
  });

  it('isolates per-item failures and supports re-enroll reconciliation', () => {
    const eng = engine();
    const accounts = [
      // Federated metadata-only: no credential transfer / re-enroll required.
      synth({ canonicalSub: 'ok-1', kind: 'federated', phone: undefined }),
      synth({ canonicalSub: 'boom-1', sourceIssuer: '', sourceSubject: '' }),
    ];
    const job = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      batchSize: 10,
      accounts,
    });
    const result = eng.runBatch(job.id, accounts);
    expect(result.items.find((i) => i.canonicalSub === 'ok-1')?.status).toBe('migrated');
    expect(result.items.find((i) => i.canonicalSub === 'boom-1')?.status).toBe('skipped');
    expect(result.items.every((i) => i.errorIsolated)).toBe(true);

    const mfa = synth({
      canonicalSub: 'mfa-1',
      kind: 'privileged_mfa',
      hasTotp: true,
      hasPasskey: true,
    });
    const mfaJob = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      accounts: [mfa],
    });
    const mfaResult = eng.runBatch(mfaJob.id, [mfa]);
    const item = mfaResult.items[0]!;
    expect(item.status).toBe('reenroll_pending');
    const wf = eng.reenroll.get(item.reenrollWorkflowId!);
    expect(wf?.methods).toEqual(expect.arrayContaining(['totp', 'passkey']));
    expect(wf?.methods).not.toContain('phone_otp');

    eng.reenroll.confirmOwnership(wf!.id);
    eng.reenroll.completeEnrollment(wf!.id);
    const reconciled = eng.reconcileAfterReenroll(mfaJob.id, 'mfa-1');
    expect(reconciled.items.find((i) => i.canonicalSub === 'mfa-1')?.status).toBe('reconciled');
  });

  it('records IDP-11 rollback planning hooks without claiming live cutover', () => {
    const eng = engine();
    const job = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
    });
    eng.recordRollbackSnapshot(job.id, 'MIGRATION_IN_PROGRESS');
    const plan = eng.rollbackPlan(job.id);
    expect(plan.liveCutoverClaimed).toBe(false);
    expect(plan.primaryProvider).toBe('cognito');
    const snap = eng.rollback.getByJob(job.id);
    expect(snap?.liveCutoverClaimed).toBe(false);
    expect(snap?.previousConfigSchemaVersion).toBe(1);
    expect(eng.audit.list(job.id).some((e) => e.type === 'rollback.snapshot_recorded')).toBe(true);
  });

  it('preserves MAPR approval id shape linkage without rebuilding MAPR', () => {
    const eng = engine();
    // Valid ULID alphabet for MAPR pattern (Crockford).
    const maprId = 'MAPR-01ARZ3NDEKTSV4RRFFQ69G5FAV';
    expect(maprId).toMatch(MAPR_ID_PATTERN);
    const job = eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      maprApprovalId: maprId,
    });
    expect(job.maprApprovalId).toBe(maprId);
    expect(() =>
      eng.createJob({
        sourceProvider: 'cognito',
        targetProvider: 'keycloak',
        maprApprovalId: 'FOUNDER-deadbeef',
      }),
    ).toThrow(/MAPR/);
  });

  it('keeps migrate permissions off marketplace super-admin', () => {
    expect(
      hasIdentityProviderPermission(
        { roles: ['marketplace_super_admin'] },
        IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY,
      ),
    ).toBe(false);
    expect(
      hasIdentityProviderPermission(
        { roles: ['identity_provider_steward'] },
        IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_PLAN,
      ),
    ).toBe(true);
  });

  it('does not auto-link by soft signals during mapping', () => {
    const registry = new CanonicalIdentityRegistry();
    expect(() =>
      registry.rejectAutoLinkByAttributes({
        issuer: KEYCLOAK_ISSUER,
        subject: 'x',
        provider: 'keycloak',
        email: 'a@example.test',
      }),
    ).toThrow(/AUTO_LINK|auto-link/i);
  });
});
