/**
 * IDP-11 rollback planning hooks (natural touchpoint for IDP-08).
 *
 * Records previous provider / config version before a migration job proceeds.
 * Does NOT claim live cutover or execute live rollback against production IdPs.
 */
import { randomUUID } from 'node:crypto';
import { MULTI_PROVIDER_CONFIG_SCHEMA_VERSION, type MultiProviderIdpConfig } from '../config.js';
import { resolvePrimaryProvider } from '../modes.js';
import type { IdpOperatingMode } from '../types.js';
import type { RollbackConfigSnapshot } from './types.js';

export class RollbackSnapshotStore {
  private readonly byId = new Map<string, RollbackConfigSnapshot>();
  private readonly byJob = new Map<string, string>();

  /**
   * Capture a rollback planning snapshot for a migration job.
   * liveCutoverClaimed is always false — this is planning evidence only.
   */
  recordForJob(opts: {
    jobId: string;
    previousOperatingMode: IdpOperatingMode;
    config?: MultiProviderIdpConfig;
    previousTrustedIssuers?: string[];
    now?: Date;
  }): RollbackConfigSnapshot {
    const snapshot: RollbackConfigSnapshot = {
      snapshotId: `RBK-${randomUUID()}`,
      recordedAt: (opts.now ?? new Date()).toISOString(),
      previousOperatingMode: opts.previousOperatingMode,
      previousPrimaryProvider: resolvePrimaryProvider(opts.previousOperatingMode),
      previousConfigSchemaVersion: opts.config?.schemaVersion ?? MULTI_PROVIDER_CONFIG_SCHEMA_VERSION,
      previousTrustedIssuers:
        opts.previousTrustedIssuers ??
        opts.config?.globalTrustedIssuers.issuers.slice() ??
        [],
      jobId: opts.jobId,
      liveCutoverClaimed: false,
    };
    this.byId.set(snapshot.snapshotId, snapshot);
    this.byJob.set(opts.jobId, snapshot.snapshotId);
    return cloneSnapshot(snapshot);
  }

  get(snapshotId: string): RollbackConfigSnapshot | null {
    const hit = this.byId.get(snapshotId);
    return hit ? cloneSnapshot(hit) : null;
  }

  getByJob(jobId: string): RollbackConfigSnapshot | null {
    const id = this.byJob.get(jobId);
    return id ? this.get(id) : null;
  }
}

function cloneSnapshot(s: RollbackConfigSnapshot): RollbackConfigSnapshot {
  return {
    ...s,
    previousTrustedIssuers: s.previousTrustedIssuers.slice(),
    liveCutoverClaimed: false,
  };
}

/**
 * Planning helper: given a snapshot, describe the intended rollback mode path.
 * Does not mutate runtime mode or call providers.
 */
export function planRollbackFromSnapshot(snapshot: RollbackConfigSnapshot): {
  fromModeHint: IdpOperatingMode;
  toMode: IdpOperatingMode;
  primaryProvider: typeof snapshot.previousPrimaryProvider;
  liveCutoverClaimed: false;
  notes: string[];
} {
  return {
    fromModeHint: 'ROLLBACK_IN_PROGRESS',
    toMode: snapshot.previousOperatingMode === 'KEYCLOAK_ONLY' ? 'COEXISTENCE' : snapshot.previousOperatingMode,
    primaryProvider: snapshot.previousPrimaryProvider,
    liveCutoverClaimed: false,
    notes: [
      'Rollback planning only — no live IdP cutover.',
      `Restore trusted issuers from snapshot ${snapshot.snapshotId} carefully so in-flight tokens keep validating.`,
      'Never delete the previous provider pool/realm as part of an incomplete migration.',
    ],
  };
}
