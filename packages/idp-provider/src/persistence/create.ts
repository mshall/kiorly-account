/**
 * Factory: Passport DB durable stores for identity / lifecycle / migration.
 */
import { PassportDbIdentityRegistry } from './identity-registry.js';
import { PassportDbIdentityLifecycleStore } from '../lifecycle/store.js';
import {
  PassportDbMigrationAudit,
  PassportDbMigrationJobStore,
  PassportDbReenrollStore,
  PassportDbRollbackStore,
} from './migration-stores.js';
import { ensureIdpControlPlaneSchema } from '../control-plane/sql.js';
import { ensureIdpRecoveryEvidenceSchema } from '../recovery/drill-store.js';
import { ensureIdpOperationalIdentitySchema, type SqlExecutor } from './sql.js';
import type {
  IdentityRegistryPort,
  MigrationAuditPort,
  MigrationJobStorePort,
  ReenrollStorePort,
  RollbackStorePort,
} from './ports.js';
import type { IdentityLifecycleStore } from '../lifecycle/store.js';

export interface DurableIdpPersistence {
  registry: IdentityRegistryPort;
  lifecycle: IdentityLifecycleStore;
  jobs: MigrationJobStorePort;
  audit: MigrationAuditPort;
  reenroll: ReenrollStorePort;
  rollback: RollbackStorePort;
  db: SqlExecutor;
}

export async function createPassportIdpPersistence(
  db: SqlExecutor,
  opts?: { ensureSchema?: boolean },
): Promise<DurableIdpPersistence> {
  if (opts?.ensureSchema !== false) {
    await ensureIdpOperationalIdentitySchema(db);
    await ensureIdpControlPlaneSchema(db);
    await ensureIdpRecoveryEvidenceSchema(db);
  }
  return {
    db,
    registry: new PassportDbIdentityRegistry(db),
    lifecycle: new PassportDbIdentityLifecycleStore(db),
    jobs: new PassportDbMigrationJobStore(db),
    audit: new PassportDbMigrationAudit(db),
    reenroll: new PassportDbReenrollStore(db),
    rollback: new PassportDbRollbackStore(db),
  };
}
