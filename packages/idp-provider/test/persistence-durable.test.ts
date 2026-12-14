import { describe, expect, it } from 'vitest';
import { MigrationEngine } from '../src/migration/engine.js';
import { createPassportIdpPersistence } from '../src/persistence/create.js';
import { MemorySqlExecutor } from '../src/persistence/memory-sql.js';
import { REAL_USER_LIFECYCLE_GATE } from '../src/lifecycle/types.js';

const COGNITO_ISSUER = 'http://localhost:4400';
const KEYCLOAK_ISSUER = 'http://127.0.0.1:8088/realms/kiorly-consumer';

describe('Passport DB durable IdP persistence', () => {
  it('persists registry, lifecycle, and migration job checkpoint across store instances', async () => {
    const db = new MemorySqlExecutor();
    const persistence = await createPassportIdpPersistence(db);

    await persistence.registry.createIdentity({ sub: 'syn-persist-1', market: 'EG' });
    await persistence.registry.linkBinding('syn-persist-1', {
      issuer: COGNITO_ISSUER,
      subject: 'synth-cognito-syn-persist-1',
      provider: 'cognito',
      status: 'active',
    });

    const eng = new MigrationEngine({
      registry: persistence.registry,
      jobs: persistence.jobs,
      audit: persistence.audit,
      reenroll: persistence.reenroll,
      rollback: persistence.rollback,
      lifecycle: persistence.lifecycle,
      targetIssuers: { cognito: COGNITO_ISSUER, keycloak: KEYCLOAK_ISSUER },
    });

    const accounts = [
      {
        canonicalSub: 'syn-persist-1',
        kind: 'federated' as const,
        sourceProvider: 'cognito' as const,
        sourceIssuer: COGNITO_ISSUER,
        sourceSubject: 'synth-cognito-syn-persist-1',
        hasPassword: false,
        hasTotp: false,
        hasPasskey: false,
        isRealUser: false,
      },
      {
        canonicalSub: 'syn-persist-2',
        kind: 'federated' as const,
        sourceProvider: 'cognito' as const,
        sourceIssuer: COGNITO_ISSUER,
        sourceSubject: 'synth-cognito-syn-persist-2',
        hasPassword: false,
        hasTotp: false,
        hasPasskey: false,
        isRealUser: false,
      },
    ];

    const job = await eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      batchSize: 1,
      accounts,
    });
    await eng.recordRollbackSnapshot(job.id, 'COEXISTENCE');
    const paused = await eng.runBatch(job.id, accounts);
    expect(paused.status).toBe('paused');
    expect(paused.checkpoint.cursor).toBe(1);

    // New store instances on same DB — durable resume.
    const again = await createPassportIdpPersistence(db, { ensureSchema: false });
    const eng2 = new MigrationEngine({
      registry: again.registry,
      jobs: again.jobs,
      audit: again.audit,
      reenroll: again.reenroll,
      rollback: again.rollback,
      lifecycle: again.lifecycle,
      targetIssuers: { cognito: COGNITO_ISSUER, keycloak: KEYCLOAK_ISSUER },
    });
    const resumed = await eng2.resume(job.id, accounts);
    expect(resumed.status).toBe('completed');
    expect(resumed.checkpoint.cursor).toBe(2);
    expect((await again.registry.get('syn-persist-1'))?.bindings.some((b) => b.provider === 'keycloak')).toBe(
      true,
    );
    expect((await again.rollback.getByJob(job.id))?.liveCutoverClaimed).toBe(false);
  });

  it('refuses real-user lifecycle writes (BLOCKED_FOUNDER)', async () => {
    const db = new MemorySqlExecutor();
    const persistence = await createPassportIdpPersistence(db);
    await persistence.registry.createIdentity({ sub: 'syn-life-1' });
    await expect(
      persistence.lifecycle.apply({
        canonicalSub: 'syn-life-1',
        provider: 'cognito',
        providerSubject: 'synth-cognito-syn-life-1',
        action: 'suspend',
        isRealUser: true,
      }),
    ).rejects.toThrow(new RegExp(REAL_USER_LIFECYCLE_GATE));
  });
});
