/**
 * Async migration job scaffold (IDP-08).
 * Large migrations are queued/checkpointed; nothing runs against real users.
 */
import { randomUUID } from 'node:crypto';
import type { IdpBackendKind } from '../types.js';
import {
  isSupportedMigrationDirection,
  migrationDirection,
} from './compatibility-matrix.js';
import type {
  MigrationCheckpoint,
  MigrationDirection,
  MigrationJob,
  MigrationJobStatus,
  MigrationProgress,
} from './types.js';

export function emptyCheckpoint(): MigrationCheckpoint {
  return {
    cursor: 0,
    completedCanonicalSubs: [],
    failedCanonicalSubs: [],
    updatedAt: new Date(0).toISOString(),
  };
}

export function emptyProgress(total = 0): MigrationProgress {
  return {
    total,
    processed: 0,
    migrated: 0,
    reenrollPending: 0,
    skipped: 0,
    failed: 0,
    percent: 0,
  };
}

export function computeProgress(partial: Omit<MigrationProgress, 'percent'>): MigrationProgress {
  const percent = partial.total === 0 ? 100 : Math.min(100, Math.round((partial.processed / partial.total) * 100));
  return { ...partial, percent };
}

const TERMINAL: ReadonlySet<MigrationJobStatus> = new Set(['completed', 'failed', 'cancelled']);

export class MigrationJobStore {
  private readonly jobs = new Map<string, MigrationJob>();

  create(opts: {
    sourceProvider: IdpBackendKind;
    targetProvider: IdpBackendKind;
    dryRun?: boolean;
    batchSize?: number;
    maprApprovalId?: string;
    totalItems?: number;
    now?: Date;
  }): MigrationJob {
    if (!isSupportedMigrationDirection(opts.sourceProvider, opts.targetProvider)) {
      throw new Error(`Unsupported migration direction ${opts.sourceProvider}->${opts.targetProvider}`);
    }
    // MAPR ids are for Control Center role migration provenance — optional linkage only.
    if (opts.maprApprovalId && !/^MAPR-[0-9A-HJKMNP-TV-Z]{26}$/.test(opts.maprApprovalId)) {
      throw new Error('maprApprovalId must match Passport MAPR-<ulid> shape when provided');
    }
    const now = (opts.now ?? new Date()).toISOString();
    const direction: MigrationDirection = migrationDirection(opts.sourceProvider, opts.targetProvider);
    const job: MigrationJob = {
      id: `MIGJ-${randomUUID()}`,
      direction,
      sourceProvider: opts.sourceProvider,
      targetProvider: opts.targetProvider,
      status: opts.dryRun ? 'dry_run' : 'draft',
      dryRun: Boolean(opts.dryRun),
      allowRealUsers: false,
      batchSize: Math.max(1, opts.batchSize ?? 50),
      checkpoint: emptyCheckpoint(),
      progress: emptyProgress(opts.totalItems ?? 0),
      createdAt: now,
      updatedAt: now,
      maprApprovalId: opts.maprApprovalId,
      items: [],
    };
    this.jobs.set(job.id, job);
    return cloneJob(job);
  }

  get(id: string): MigrationJob | null {
    const hit = this.jobs.get(id);
    return hit ? cloneJob(hit) : null;
  }

  /** Mutate under controlled engine transitions. */
  update(id: string, mutator: (job: MigrationJob) => void, now = new Date()): MigrationJob {
    const job = this.jobs.get(id);
    if (!job) throw new Error(`Unknown migration job ${id}`);
    mutator(job);
    job.updatedAt = now.toISOString();
    return cloneJob(job);
  }

  setStatus(id: string, status: MigrationJobStatus, now = new Date()): MigrationJob {
    return this.update(
      id,
      (job) => {
        if (TERMINAL.has(job.status) && status !== job.status) {
          throw new Error(`Job ${id} is terminal (${job.status}); cannot move to ${status}`);
        }
        job.status = status;
      },
      now,
    );
  }

  list(): MigrationJob[] {
    return [...this.jobs.values()].map(cloneJob);
  }
}

function cloneJob(job: MigrationJob): MigrationJob {
  return {
    ...job,
    allowRealUsers: false,
    checkpoint: {
      ...job.checkpoint,
      completedCanonicalSubs: job.checkpoint.completedCanonicalSubs.slice(),
      failedCanonicalSubs: job.checkpoint.failedCanonicalSubs.slice(),
    },
    progress: { ...job.progress },
    items: job.items.map((i) => ({ ...i, reasons: i.reasons.slice() })),
  };
}
