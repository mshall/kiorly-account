/**
 * Passport DB persistence for migration jobs, audit, re-enroll, rollback.
 */
import { randomUUID } from 'node:crypto';
import {
  isSupportedMigrationDirection,
  migrationDirection,
} from '../migration/compatibility-matrix.js';
import { emptyCheckpoint, emptyProgress } from '../migration/jobs.js';
import { MULTI_PROVIDER_CONFIG_SCHEMA_VERSION, type MultiProviderIdpConfig } from '../config.js';
import { resolvePrimaryProvider } from '../modes.js';
import type { IdpBackendKind, IdpOperatingMode } from '../types.js';
import type {
  MigrationAuditEvent,
  MigrationJob,
  MigrationJobStatus,
  ReenrollWorkflow,
  RollbackConfigSnapshot,
} from '../migration/types.js';
import type {
  MigrationAuditPort,
  MigrationJobStorePort,
  ReenrollStorePort,
  RollbackStorePort,
} from './ports.js';
import type { SqlExecutor } from './sql.js';

const TERMINAL: ReadonlySet<MigrationJobStatus> = new Set(['completed', 'failed', 'cancelled']);

type JobRow = {
  id: string;
  direction: string;
  source_provider: string;
  target_provider: string;
  status: string;
  dry_run: boolean;
  allow_real_users: boolean;
  batch_size: number;
  checkpoint: MigrationJob['checkpoint'] | string;
  progress: MigrationJob['progress'] | string;
  mapr_approval_id: string | null;
  rollback_snapshot_id: string | null;
  items: MigrationJob['items'] | string;
  created_at: Date | string;
  updated_at: Date | string;
};

function parseJson<T>(value: T | string): T {
  return typeof value === 'string' ? (JSON.parse(value) as T) : value;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function rowToJob(row: JobRow): MigrationJob {
  return {
    id: row.id,
    direction: row.direction as MigrationJob['direction'],
    sourceProvider: row.source_provider as IdpBackendKind,
    targetProvider: row.target_provider as IdpBackendKind,
    status: row.status as MigrationJobStatus,
    dryRun: Boolean(row.dry_run),
    allowRealUsers: false,
    batchSize: Number(row.batch_size),
    checkpoint: parseJson(row.checkpoint),
    progress: parseJson(row.progress),
    maprApprovalId: row.mapr_approval_id ?? undefined,
    rollbackSnapshotId: row.rollback_snapshot_id ?? undefined,
    items: parseJson(row.items),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function upsertJob(db: SqlExecutor, job: MigrationJob): Promise<void> {
  await db.query(
    `INSERT INTO idp_migration_jobs (
       id, direction, source_provider, target_provider, status, dry_run, allow_real_users,
       batch_size, checkpoint, progress, mapr_approval_id, rollback_snapshot_id, items,
       created_at, updated_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,false,$7,$8::jsonb,$9::jsonb,$10,$11,$12::jsonb,$13::timestamptz,$14::timestamptz
     )
     ON CONFLICT (id) DO UPDATE SET
       status = EXCLUDED.status,
       dry_run = EXCLUDED.dry_run,
       batch_size = EXCLUDED.batch_size,
       checkpoint = EXCLUDED.checkpoint,
       progress = EXCLUDED.progress,
       mapr_approval_id = EXCLUDED.mapr_approval_id,
       rollback_snapshot_id = EXCLUDED.rollback_snapshot_id,
       items = EXCLUDED.items,
       updated_at = EXCLUDED.updated_at`,
    [
      job.id,
      job.direction,
      job.sourceProvider,
      job.targetProvider,
      job.status,
      job.dryRun,
      job.batchSize,
      JSON.stringify(job.checkpoint),
      JSON.stringify(job.progress),
      job.maprApprovalId ?? null,
      job.rollbackSnapshotId ?? null,
      JSON.stringify(job.items),
      job.createdAt,
      job.updatedAt,
    ],
  );
}

export class PassportDbMigrationJobStore implements MigrationJobStorePort {
  constructor(private readonly db: SqlExecutor) {}

  async create(opts: {
    sourceProvider: IdpBackendKind;
    targetProvider: IdpBackendKind;
    dryRun?: boolean;
    batchSize?: number;
    maprApprovalId?: string;
    totalItems?: number;
    now?: Date;
  }): Promise<MigrationJob> {
    if (!isSupportedMigrationDirection(opts.sourceProvider, opts.targetProvider)) {
      throw new Error(`Unsupported migration direction ${opts.sourceProvider}->${opts.targetProvider}`);
    }
    if (opts.maprApprovalId && !/^MAPR-[0-9A-HJKMNP-TV-Z]{26}$/.test(opts.maprApprovalId)) {
      throw new Error('maprApprovalId must match Passport MAPR-<ulid> shape when provided');
    }
    const now = (opts.now ?? new Date()).toISOString();
    const job: MigrationJob = {
      id: `MIGJ-${randomUUID()}`,
      direction: migrationDirection(opts.sourceProvider, opts.targetProvider),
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
    await upsertJob(this.db, job);
    return { ...job, items: [], checkpoint: { ...job.checkpoint, completedCanonicalSubs: [], failedCanonicalSubs: [] }, progress: { ...job.progress } };
  }

  async get(id: string): Promise<MigrationJob | null> {
    const res = await this.db.query<JobRow>(`SELECT * FROM idp_migration_jobs WHERE id = $1`, [id]);
    const row = res.rows[0];
    return row ? rowToJob(row) : null;
  }

  async update(id: string, mutator: (job: MigrationJob) => void, now = new Date()): Promise<MigrationJob> {
    const job = await this.get(id);
    if (!job) throw new Error(`Unknown migration job ${id}`);
    mutator(job);
    job.allowRealUsers = false;
    job.updatedAt = now.toISOString();
    await upsertJob(this.db, job);
    return rowToJob({
      id: job.id,
      direction: job.direction,
      source_provider: job.sourceProvider,
      target_provider: job.targetProvider,
      status: job.status,
      dry_run: job.dryRun,
      allow_real_users: false,
      batch_size: job.batchSize,
      checkpoint: job.checkpoint,
      progress: job.progress,
      mapr_approval_id: job.maprApprovalId ?? null,
      rollback_snapshot_id: job.rollbackSnapshotId ?? null,
      items: job.items,
      created_at: job.createdAt,
      updated_at: job.updatedAt,
    });
  }

  async setStatus(id: string, status: MigrationJobStatus, now = new Date()): Promise<MigrationJob> {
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

  async list(): Promise<MigrationJob[]> {
    const res = await this.db.query<JobRow>(
      `SELECT * FROM idp_migration_jobs ORDER BY created_at ASC`,
    );
    return res.rows.map(rowToJob);
  }
}

export class PassportDbMigrationAudit implements MigrationAuditPort {
  constructor(private readonly db: SqlExecutor) {}

  async append(
    jobId: string,
    type: MigrationAuditEvent['type'],
    detail: MigrationAuditEvent['detail'] = {},
    canonicalSub?: string,
    at = new Date(),
  ): Promise<MigrationAuditEvent> {
    const res = await this.db.query<{ seq: number | string }>(
      `INSERT INTO idp_migration_audit_events (job_id, type, canonical_sub, detail, at)
       VALUES ($1, $2, $3, $4::jsonb, $5::timestamptz)
       RETURNING seq`,
      [jobId, type, canonicalSub ?? null, JSON.stringify(detail), at.toISOString()],
    );
    const seq = Number(res.rows[0]?.seq ?? 0);
    return {
      seq,
      at: at.toISOString(),
      jobId,
      type,
      canonicalSub,
      detail: { ...detail },
    };
  }

  async list(jobId?: string): Promise<MigrationAuditEvent[]> {
    const res = jobId
      ? await this.db.query<{
          seq: number | string;
          at: Date | string;
          job_id: string;
          type: string;
          canonical_sub: string | null;
          detail: MigrationAuditEvent['detail'] | string;
        }>(
          `SELECT seq, at, job_id, type, canonical_sub, detail FROM idp_migration_audit_events
           WHERE job_id = $1 ORDER BY seq ASC`,
          [jobId],
        )
      : await this.db.query<{
          seq: number | string;
          at: Date | string;
          job_id: string;
          type: string;
          canonical_sub: string | null;
          detail: MigrationAuditEvent['detail'] | string;
        }>(
          `SELECT seq, at, job_id, type, canonical_sub, detail FROM idp_migration_audit_events
           ORDER BY seq ASC`,
        );
    return res.rows.map((row) => ({
      seq: Number(row.seq),
      at: toIso(row.at),
      jobId: row.job_id,
      type: row.type as MigrationAuditEvent['type'],
      canonicalSub: row.canonical_sub ?? undefined,
      detail: parseJson(row.detail),
    }));
  }

  async count(jobId?: string): Promise<number> {
    return (await this.list(jobId)).length;
  }
}

const DEFAULT_TTL_MS = 48 * 3600 * 1000;

export class PassportDbReenrollStore implements ReenrollStorePort {
  constructor(private readonly db: SqlExecutor) {}

  async create(opts: {
    canonicalSub: string;
    targetProvider: IdpBackendKind;
    methods: ReenrollWorkflow['methods'];
    now?: Date;
    ttlMs?: number;
  }): Promise<ReenrollWorkflow> {
    const now = opts.now ?? new Date();
    const workflow: ReenrollWorkflow = {
      id: `REEN-${randomUUID()}`,
      canonicalSub: opts.canonicalSub,
      targetProvider: opts.targetProvider,
      methods: [...opts.methods],
      ownershipVerified: false,
      status: 'pending_ownership',
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + (opts.ttlMs ?? DEFAULT_TTL_MS)).toISOString(),
    };
    await this.upsert(workflow);
    return { ...workflow, methods: [...workflow.methods] };
  }

  async get(id: string): Promise<ReenrollWorkflow | null> {
    const res = await this.db.query<{
      id: string;
      canonical_sub: string;
      target_provider: string;
      methods: ReenrollWorkflow['methods'] | string;
      ownership_verified: boolean;
      status: string;
      created_at: Date | string;
      expires_at: Date | string;
    }>(`SELECT * FROM idp_reenroll_workflows WHERE id = $1`, [id]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      canonicalSub: row.canonical_sub,
      targetProvider: row.target_provider as IdpBackendKind,
      methods: parseJson(row.methods),
      ownershipVerified: Boolean(row.ownership_verified),
      status: row.status as ReenrollWorkflow['status'],
      createdAt: toIso(row.created_at),
      expiresAt: toIso(row.expires_at),
    };
  }

  async getByCanonicalSub(sub: string): Promise<ReenrollWorkflow | null> {
    const res = await this.db.query<{ id: string }>(
      `SELECT id FROM idp_reenroll_workflows WHERE canonical_sub = $1
       ORDER BY created_at DESC LIMIT 1`,
      [sub],
    );
    const id = res.rows[0]?.id;
    return id ? this.get(id) : null;
  }

  async confirmOwnership(id: string, now = new Date()): Promise<ReenrollWorkflow> {
    const wf = await this.require(id);
    if (new Date(wf.expiresAt).getTime() <= now.getTime()) {
      wf.status = 'expired';
      await this.upsert(wf);
      throw new Error(`Re-enrollment workflow ${id} expired`);
    }
    if (wf.status === 'cancelled') throw new Error(`Re-enrollment workflow ${id} cancelled`);
    wf.ownershipVerified = true;
    wf.status = 'pending_enrollment';
    await this.upsert(wf);
    return (await this.get(id))!;
  }

  async completeEnrollment(id: string, now = new Date()): Promise<ReenrollWorkflow> {
    const wf = await this.require(id);
    if (!wf.ownershipVerified) throw new Error(`Ownership not verified for ${id}`);
    if (new Date(wf.expiresAt).getTime() <= now.getTime()) {
      wf.status = 'expired';
      await this.upsert(wf);
      throw new Error(`Re-enrollment workflow ${id} expired`);
    }
    wf.status = 'completed';
    await this.upsert(wf);
    return (await this.get(id))!;
  }

  async cancel(id: string): Promise<ReenrollWorkflow> {
    const wf = await this.require(id);
    wf.status = 'cancelled';
    await this.upsert(wf);
    return (await this.get(id))!;
  }

  private async require(id: string): Promise<ReenrollWorkflow> {
    const wf = await this.get(id);
    if (!wf) throw new Error(`Unknown re-enrollment workflow ${id}`);
    return wf;
  }

  private async upsert(wf: ReenrollWorkflow): Promise<void> {
    await this.db.query(
      `INSERT INTO idp_reenroll_workflows (
         id, canonical_sub, target_provider, methods, ownership_verified, status, created_at, expires_at
       ) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7::timestamptz,$8::timestamptz)
       ON CONFLICT (id) DO UPDATE SET
         methods = EXCLUDED.methods,
         ownership_verified = EXCLUDED.ownership_verified,
         status = EXCLUDED.status,
         expires_at = EXCLUDED.expires_at`,
      [
        wf.id,
        wf.canonicalSub,
        wf.targetProvider,
        JSON.stringify(wf.methods),
        wf.ownershipVerified,
        wf.status,
        wf.createdAt,
        wf.expiresAt,
      ],
    );
  }
}

export class PassportDbRollbackStore implements RollbackStorePort {
  constructor(private readonly db: SqlExecutor) {}

  async recordForJob(opts: {
    jobId: string;
    previousOperatingMode: IdpOperatingMode;
    config?: MultiProviderIdpConfig;
    previousTrustedIssuers?: string[];
    now?: Date;
  }): Promise<RollbackConfigSnapshot> {
    const snapshot: RollbackConfigSnapshot = {
      snapshotId: `RBK-${randomUUID()}`,
      recordedAt: (opts.now ?? new Date()).toISOString(),
      previousOperatingMode: opts.previousOperatingMode,
      previousPrimaryProvider: resolvePrimaryProvider(opts.previousOperatingMode),
      previousConfigSchemaVersion: opts.config?.schemaVersion ?? MULTI_PROVIDER_CONFIG_SCHEMA_VERSION,
      previousTrustedIssuers:
        opts.previousTrustedIssuers ?? opts.config?.globalTrustedIssuers.issuers.slice() ?? [],
      jobId: opts.jobId,
      liveCutoverClaimed: false,
    };
    await this.db.query(
      `INSERT INTO idp_rollback_snapshots (
         snapshot_id, recorded_at, previous_operating_mode, previous_primary_provider,
         previous_config_schema_version, previous_trusted_issuers, job_id, live_cutover_claimed
       ) VALUES ($1,$2::timestamptz,$3,$4,$5,$6::jsonb,$7,false)
       ON CONFLICT (job_id) DO UPDATE SET
         snapshot_id = EXCLUDED.snapshot_id,
         recorded_at = EXCLUDED.recorded_at,
         previous_operating_mode = EXCLUDED.previous_operating_mode,
         previous_primary_provider = EXCLUDED.previous_primary_provider,
         previous_config_schema_version = EXCLUDED.previous_config_schema_version,
         previous_trusted_issuers = EXCLUDED.previous_trusted_issuers,
         live_cutover_claimed = false`,
      [
        snapshot.snapshotId,
        snapshot.recordedAt,
        snapshot.previousOperatingMode,
        snapshot.previousPrimaryProvider,
        snapshot.previousConfigSchemaVersion,
        JSON.stringify(snapshot.previousTrustedIssuers),
        snapshot.jobId,
      ],
    );
    return {
      ...snapshot,
      previousTrustedIssuers: snapshot.previousTrustedIssuers.slice(),
      liveCutoverClaimed: false,
    };
  }

  async get(snapshotId: string): Promise<RollbackConfigSnapshot | null> {
    const res = await this.db.query<{
      snapshot_id: string;
      recorded_at: Date | string;
      previous_operating_mode: string;
      previous_primary_provider: string;
      previous_config_schema_version: number;
      previous_trusted_issuers: string[] | string;
      job_id: string;
    }>(`SELECT * FROM idp_rollback_snapshots WHERE snapshot_id = $1`, [snapshotId]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      snapshotId: row.snapshot_id,
      recordedAt: toIso(row.recorded_at),
      previousOperatingMode: row.previous_operating_mode as IdpOperatingMode,
      previousPrimaryProvider: row.previous_primary_provider as IdpBackendKind,
      previousConfigSchemaVersion: Number(row.previous_config_schema_version),
      previousTrustedIssuers: parseJson(row.previous_trusted_issuers),
      jobId: row.job_id,
      liveCutoverClaimed: false,
    };
  }

  async getByJob(jobId: string): Promise<RollbackConfigSnapshot | null> {
    const res = await this.db.query<{ snapshot_id: string }>(
      `SELECT snapshot_id FROM idp_rollback_snapshots WHERE job_id = $1`,
      [jobId],
    );
    const id = res.rows[0]?.snapshot_id;
    return id ? this.get(id) : null;
  }
}
