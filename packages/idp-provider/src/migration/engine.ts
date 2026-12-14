/**
 * Bidirectional Cognito ↔ Keycloak migration engine (IDP-08 / FINAL-006..010).
 *
 * - Dry run, eligibility, conflict detection, identity mapping
 * - Batch / checkpoint / idempotency / resume (durable via injected stores)
 * - Error isolation, reconciliation, progress, audit
 * - Preserve canonical Kiorly identity
 * - No plaintext passwords; no hash/MFA secret export
 * - Re-enrollment when credentials cannot transfer
 * - Synthetic accounts only; real-user path BLOCKED_FOUNDER
 * - Optional isolated-env Admin API provisioning for synthetic subjects
 *
 * Preserves MAPR (Account #59) as the trusted role-migration approval path —
 * this engine does not rebuild Control Center MigrationApproval.
 */
import { createHash } from 'node:crypto';
import { CanonicalIdentityRegistry } from '../identity-mapping.js';
import type { IdpBackendKind, IdpOperatingMode } from '../types.js';
import type { MultiProviderIdpConfig } from '../config.js';
import type { IsolatedAdminClient } from '../adapters/admin/types.js';
import { REAL_USER_MIGRATION_GATE } from '../adapters/admin/synthetic-guard.js';
import type { IdentityLifecycleStore } from '../lifecycle/store.js';
import { MemoryIdentityLifecycleStore } from '../lifecycle/store.js';
import {
  AsyncMemoryIdentityRegistry,
  AsyncMemoryMigrationAudit,
  AsyncMemoryMigrationJobStore,
  AsyncMemoryReenrollStore,
  AsyncMemoryRollbackStore,
  type IdentityRegistryPort,
  type MigrationAuditPort,
  type MigrationJobStorePort,
  type ReenrollStorePort,
  type RollbackStorePort,
} from '../persistence/ports.js';
import { MigrationAuditLog } from './audit.js';
import {
  claimsTransparentPasswordMigration,
  getCompatibilityMatrix,
  isSupportedMigrationDirection,
  summarizeCompatibility,
} from './compatibility-matrix.js';
import { assessAccountEligibility, assessCohortEligibility } from './eligibility.js';
import { computeProgress, MigrationJobStore } from './jobs.js';
import { planRollbackFromSnapshot, RollbackSnapshotStore } from './rollback-hooks.js';
import { ReenrollWorkflowStore } from './reenroll.js';
import type {
  DryRunReport,
  MigrationAccountSnapshot,
  MigrationItemResult,
  MigrationJob,
} from './types.js';

export interface MigrationEngineOptions {
  /** Async registry port (Passport DB or memory wrapper). */
  registry?: IdentityRegistryPort | CanonicalIdentityRegistry;
  jobs?: MigrationJobStorePort | MigrationJobStore;
  audit?: MigrationAuditPort | MigrationAuditLog;
  reenroll?: ReenrollStorePort | ReenrollWorkflowStore;
  rollback?: RollbackStorePort | RollbackSnapshotStore;
  lifecycle?: IdentityLifecycleStore;
  /** Target issuer URLs keyed by provider (from config; never hardcoded prod hosts). */
  targetIssuers: Record<IdpBackendKind, string>;
  /**
   * Optional Admin API client for synthetic provision in isolated env.
   * Never used for real users.
   */
  targetAdminClient?: IsolatedAdminClient;
}

function itemIdempotencyKey(
  jobId: string,
  canonicalSub: string,
  direction: string,
): string {
  return createHash('sha256')
    .update(`${jobId}:${canonicalSub}:${direction}`, 'utf8')
    .digest('hex');
}

function asRegistry(value?: IdentityRegistryPort | CanonicalIdentityRegistry): IdentityRegistryPort {
  if (!value) return new AsyncMemoryIdentityRegistry(new CanonicalIdentityRegistry());
  if (value instanceof CanonicalIdentityRegistry) return new AsyncMemoryIdentityRegistry(value);
  return value;
}

function asJobs(value?: MigrationJobStorePort | MigrationJobStore): MigrationJobStorePort {
  if (!value) return new AsyncMemoryMigrationJobStore(new MigrationJobStore());
  if (value instanceof MigrationJobStore) return new AsyncMemoryMigrationJobStore(value);
  return value;
}

function asAudit(value?: MigrationAuditPort | MigrationAuditLog): MigrationAuditPort {
  if (!value) return new AsyncMemoryMigrationAudit(new MigrationAuditLog());
  if (value instanceof MigrationAuditLog) return new AsyncMemoryMigrationAudit(value);
  return value;
}

function asReenroll(value?: ReenrollStorePort | ReenrollWorkflowStore): ReenrollStorePort {
  if (!value) return new AsyncMemoryReenrollStore(new ReenrollWorkflowStore());
  if (value instanceof ReenrollWorkflowStore) return new AsyncMemoryReenrollStore(value);
  return value;
}

function asRollback(value?: RollbackStorePort | RollbackSnapshotStore): RollbackStorePort {
  if (!value) return new AsyncMemoryRollbackStore(new RollbackSnapshotStore());
  if (value instanceof RollbackSnapshotStore) return new AsyncMemoryRollbackStore(value);
  return value;
}

export class MigrationEngine {
  readonly registry: IdentityRegistryPort;
  readonly jobs: MigrationJobStorePort;
  readonly audit: MigrationAuditPort;
  readonly reenroll: ReenrollStorePort;
  readonly rollback: RollbackStorePort;
  readonly lifecycle: IdentityLifecycleStore;
  readonly targetIssuers: Record<IdpBackendKind, string>;
  readonly targetAdminClient?: IsolatedAdminClient;

  constructor(opts: MigrationEngineOptions) {
    this.registry = asRegistry(opts.registry);
    this.jobs = asJobs(opts.jobs);
    this.audit = asAudit(opts.audit);
    this.reenroll = asReenroll(opts.reenroll);
    this.rollback = asRollback(opts.rollback);
    this.lifecycle = opts.lifecycle ?? new MemoryIdentityLifecycleStore();
    this.targetIssuers = { ...opts.targetIssuers };
    this.targetAdminClient = opts.targetAdminClient;
    if (this.targetAdminClient && this.targetAdminClient.isolatedEnv !== true) {
      throw new Error('targetAdminClient must declare isolatedEnv: true');
    }
  }

  async createJob(opts: {
    sourceProvider: IdpBackendKind;
    targetProvider: IdpBackendKind;
    dryRun?: boolean;
    batchSize?: number;
    maprApprovalId?: string;
    accounts?: MigrationAccountSnapshot[];
  }): Promise<MigrationJob> {
    const job = await this.jobs.create({
      sourceProvider: opts.sourceProvider,
      targetProvider: opts.targetProvider,
      dryRun: opts.dryRun,
      batchSize: opts.batchSize,
      maprApprovalId: opts.maprApprovalId,
      totalItems: opts.accounts?.length ?? 0,
    });
    await this.audit.append(job.id, 'job.created', {
      direction: job.direction,
      dryRun: job.dryRun,
      maprApprovalId: opts.maprApprovalId ?? null,
      claimsTransparentPasswordMigration: false,
    });
    return job;
  }

  /**
   * Dry-run: eligibility + conflicts + compatibility summary.
   * Never mutates bindings or creates target subjects.
   */
  async dryRun(jobId: string, accounts: MigrationAccountSnapshot[]): Promise<DryRunReport> {
    const job = await this.requireJob(jobId);
    for (const a of accounts) {
      if (a.isRealUser) {
        throw new Error(
          `Refusing dry-run that includes real users (synthetic accounts only; ${REAL_USER_MIGRATION_GATE})`,
        );
      }
      if (a.sourceProvider !== job.sourceProvider) {
        throw new Error(`Account ${a.canonicalSub} sourceProvider mismatch with job`);
      }
    }

    const targetIssuer = this.targetIssuers[job.targetProvider];
    const eligibility = await assessCohortEligibility(
      accounts,
      job.targetProvider,
      targetIssuer,
      this.registry,
    );
    const eligible = [...eligibility.values()].filter((e) => e.eligible);
    const blocked = [...eligibility.values()].filter((e) => !e.eligible);
    const conflicts = [...eligibility.values()].flatMap((e) => e.conflicts);

    await this.jobs.update(jobId, (j) => {
      j.status = 'dry_run';
      j.dryRun = true;
      j.progress = computeProgress({
        total: accounts.length,
        processed: accounts.length,
        migrated: 0,
        reenrollPending: eligible.filter((e) => e.verdict === 'eligible_with_reenroll').length,
        skipped: blocked.length,
        failed: 0,
      });
    });

    await this.audit.append(jobId, 'job.dry_run', {
      total: accounts.length,
      eligible: eligible.length,
      blocked: blocked.length,
      claimsTransparentPasswordMigration: claimsTransparentPasswordMigration(job.direction),
    });

    return {
      jobId,
      direction: job.direction,
      eligible,
      blocked,
      conflicts,
      compatibilitySummary: getCompatibilityMatrix(job.direction),
      claimsTransparentPasswordMigration: false,
    };
  }

  async recordRollbackSnapshot(
    jobId: string,
    previousOperatingMode: IdpOperatingMode,
    config?: MultiProviderIdpConfig,
  ): Promise<MigrationJob> {
    const snapshot = await this.rollback.recordForJob({
      jobId,
      previousOperatingMode,
      config,
      previousTrustedIssuers: config?.globalTrustedIssuers.issuers,
    });
    const job = await this.jobs.update(jobId, (j) => {
      j.rollbackSnapshotId = snapshot.snapshotId;
    });
    await this.audit.append(jobId, 'rollback.snapshot_recorded', {
      snapshotId: snapshot.snapshotId,
      previousOperatingMode: snapshot.previousOperatingMode,
      previousPrimaryProvider: snapshot.previousPrimaryProvider,
      previousConfigSchemaVersion: snapshot.previousConfigSchemaVersion,
      liveCutoverClaimed: false,
    });
    return job;
  }

  /**
   * Apply a batch with checkpoint / idempotency / resume.
   * Errors are isolated per account — one failure does not abort the cohort.
   */
  async runBatch(
    jobId: string,
    accounts: MigrationAccountSnapshot[],
    opts?: { startCursor?: number; now?: Date },
  ): Promise<MigrationJob> {
    const job = await this.requireJob(jobId);
    if (job.allowRealUsers !== false) {
      throw new Error('allowRealUsers must remain false');
    }
    if (!isSupportedMigrationDirection(job.sourceProvider, job.targetProvider)) {
      throw new Error(`Unsupported direction ${job.direction}`);
    }

    const now = opts?.now ?? new Date();
    let cursor = opts?.startCursor ?? job.checkpoint.cursor;
    if (cursor < 0 || cursor > accounts.length) {
      throw new Error(`Invalid resume cursor ${cursor}`);
    }

    await this.jobs.setStatus(jobId, 'running', now);
    await this.audit.append(
      jobId,
      cursor === 0 ? 'job.started' : 'job.resumed',
      {
        cursor,
        total: accounts.length,
        batchSize: job.batchSize,
      },
      undefined,
      now,
    );

    const done = new Set(job.checkpoint.completedCanonicalSubs);
    const failed = new Set(job.checkpoint.failedCanonicalSubs);
    const existingKeys = new Set(job.items.map((i) => i.idempotencyKey));
    const newItems: MigrationItemResult[] = [];

    const end = Math.min(accounts.length, cursor + job.batchSize);
    for (let i = cursor; i < end; i++) {
      const account = accounts[i]!;
      const key = itemIdempotencyKey(jobId, account.canonicalSub, job.direction);

      if (done.has(account.canonicalSub) || existingKeys.has(key)) {
        await this.audit.append(
          jobId,
          'item.skipped',
          { reason: 'Idempotent skip — already processed', idempotencyKey: key },
          account.canonicalSub,
          now,
        );
        continue;
      }

      try {
        const result = await this.migrateOne(job, account, key, now);
        newItems.push(result);
        if (result.status === 'failed') {
          failed.add(account.canonicalSub);
          await this.audit.append(
            jobId,
            'item.failed',
            { reason: result.reasons[0] ?? 'failed' },
            account.canonicalSub,
            now,
          );
        } else if (result.status === 'skipped') {
          await this.audit.append(
            jobId,
            'item.skipped',
            { reason: result.reasons[0] ?? 'skipped' },
            account.canonicalSub,
            now,
          );
        } else if (result.status === 'reenroll_pending') {
          done.add(account.canonicalSub);
          await this.audit.append(
            jobId,
            'item.reenroll_required',
            { workflowId: result.reenrollWorkflowId ?? null },
            account.canonicalSub,
            now,
          );
        } else {
          done.add(account.canonicalSub);
          await this.audit.append(
            jobId,
            'item.migrated',
            { targetSubject: result.targetSubject ?? null },
            account.canonicalSub,
            now,
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        newItems.push({
          canonicalSub: account.canonicalSub,
          status: 'failed',
          idempotencyKey: key,
          reasons: [message],
          errorIsolated: true,
        });
        failed.add(account.canonicalSub);
        await this.audit.append(
          jobId,
          'item.failed',
          { reason: message, isolated: true },
          account.canonicalSub,
          now,
        );
      }
    }

    cursor = end;
    const latest = await this.requireJob(jobId);
    const allItems = [
      ...latest.items,
      ...newItems.filter((n) => !existingKeys.has(n.idempotencyKey)),
    ];
    const migrated = allItems.filter((i) => i.status === 'migrated').length;
    const reenrollPending = allItems.filter((i) => i.status === 'reenroll_pending').length;
    const skipped = allItems.filter((i) => i.status === 'skipped').length;
    const failedCount = allItems.filter((i) => i.status === 'failed').length;
    const processed = Math.max(done.size + failed.size, cursor);

    const updated = await this.jobs.update(
      jobId,
      (j) => {
        j.checkpoint = {
          cursor,
          completedCanonicalSubs: [...done],
          failedCanonicalSubs: [...failed],
          updatedAt: now.toISOString(),
        };
        j.items = allItems;
        j.progress = computeProgress({
          total: accounts.length,
          processed: Math.min(processed, accounts.length),
          migrated,
          reenrollPending,
          skipped,
          failed: failedCount,
        });
        if (cursor >= accounts.length) {
          j.status = failedCount > 0 && migrated + reenrollPending === 0 ? 'failed' : 'completed';
        } else {
          j.status = 'paused';
        }
      },
      now,
    );

    await this.audit.append(
      jobId,
      'job.checkpoint',
      {
        cursor: updated.checkpoint.cursor,
        percent: updated.progress.percent,
        status: updated.status,
      },
      undefined,
      now,
    );

    if (updated.status === 'completed') {
      await this.audit.append(jobId, 'job.completed', { percent: 100 }, undefined, now);
    } else if (updated.status === 'failed') {
      await this.audit.append(jobId, 'job.failed', { failed: failedCount }, undefined, now);
    } else {
      await this.audit.append(
        jobId,
        'job.paused',
        { cursor: updated.checkpoint.cursor },
        undefined,
        now,
      );
    }

    return updated;
  }

  async resume(
    jobId: string,
    accounts: MigrationAccountSnapshot[],
    now?: Date,
  ): Promise<MigrationJob> {
    const job = await this.requireJob(jobId);
    if (job.status === 'completed' || job.status === 'cancelled') {
      throw new Error(`Cannot resume terminal job ${jobId} (${job.status})`);
    }
    return this.runBatch(jobId, accounts, { startCursor: job.checkpoint.cursor, now });
  }

  async reconcileAfterReenroll(
    jobId: string,
    canonicalSub: string,
    now = new Date(),
  ): Promise<MigrationJob> {
    const wf = await this.reenroll.getByCanonicalSub(canonicalSub);
    if (!wf || wf.status !== 'completed') {
      throw new Error(`Re-enrollment not completed for ${canonicalSub}`);
    }
    const job = await this.jobs.update(
      jobId,
      (j) => {
        const item = j.items.find((i) => i.canonicalSub === canonicalSub);
        if (item) {
          item.status = 'reconciled';
          item.reasons = [...item.reasons, 'Reconciled after verified re-enrollment'];
        }
        const reenrollPending = j.items.filter((i) => i.status === 'reenroll_pending').length;
        const migrated = j.items.filter(
          (i) => i.status === 'migrated' || i.status === 'reconciled',
        ).length;
        j.progress = computeProgress({
          ...j.progress,
          reenrollPending,
          migrated,
        });
      },
      now,
    );
    await this.audit.append(jobId, 'item.reconciled', { workflowId: wf.id }, canonicalSub, now);
    return job;
  }

  compatibilitySummary(source: IdpBackendKind, target: IdpBackendKind) {
    return summarizeCompatibility(`${source}->${target}`);
  }

  async rollbackPlan(jobId: string) {
    const snapshot = await this.rollback.getByJob(jobId);
    if (!snapshot) throw new Error(`No rollback snapshot for job ${jobId}`);
    return planRollbackFromSnapshot(snapshot);
  }

  private async migrateOne(
    job: MigrationJob,
    account: MigrationAccountSnapshot,
    idempotencyKey: string,
    now: Date,
  ): Promise<MigrationItemResult> {
    if (account.isRealUser) {
      return {
        canonicalSub: account.canonicalSub,
        status: 'failed',
        idempotencyKey,
        reasons: [`Real user migration is blocked (${REAL_USER_MIGRATION_GATE})`],
        errorIsolated: true,
      };
    }

    const targetIssuer = this.targetIssuers[job.targetProvider];
    const eligibility = await assessAccountEligibility({
      account,
      targetProvider: job.targetProvider,
      targetIssuer,
      registry: this.registry,
    });

    if (!eligibility.eligible) {
      return {
        canonicalSub: account.canonicalSub,
        status: 'skipped',
        idempotencyKey,
        reasons: eligibility.reasons,
        errorIsolated: true,
      };
    }

    let identity = await this.registry.get(account.canonicalSub);
    if (!identity) {
      identity = await this.registry.createIdentity({ sub: account.canonicalSub });
    }

    if (
      !identity.bindings.some(
        (b) => b.issuer === account.sourceIssuer && b.subject === account.sourceSubject,
      )
    ) {
      await this.registry.linkBinding(account.canonicalSub, {
        issuer: account.sourceIssuer,
        subject: account.sourceSubject,
        provider: account.sourceProvider,
        status: 'active',
      });
    }

    let targetSubject =
      account.targetSubjectHint?.trim() || `synth-${job.targetProvider}-${account.canonicalSub}`;

    if (this.targetAdminClient) {
      if (this.targetAdminClient.provider !== job.targetProvider) {
        throw new Error(
          `targetAdminClient provider ${this.targetAdminClient.provider} != job target ${job.targetProvider}`,
        );
      }
      const provisioned = await this.targetAdminClient.provisionSynthetic({
        canonicalSub: account.canonicalSub,
        providerSubjectHint: targetSubject,
        email: account.email,
        phone: account.phone,
        displayName: account.displayName,
        isRealUser: false,
      });
      targetSubject = provisioned.providerSubject;
      await this.lifecycle.apply({
        canonicalSub: account.canonicalSub,
        provider: job.targetProvider,
        providerSubject: targetSubject,
        action: 'activate',
        isRealUser: false,
        detail: { via: 'migration_engine', httpStatus: provisioned.httpStatus },
        now,
      });
    }

    await this.registry.linkBinding(account.canonicalSub, {
      issuer: targetIssuer,
      subject: targetSubject,
      provider: job.targetProvider,
      status: eligibility.requiredReenroll.length > 0 ? 'pending_link' : 'active',
    });

    if (eligibility.requiredReenroll.length > 0) {
      const workflow = await this.reenroll.create({
        canonicalSub: account.canonicalSub,
        targetProvider: job.targetProvider,
        methods: eligibility.requiredReenroll,
        now,
      });
      return {
        canonicalSub: account.canonicalSub,
        status: 'reenroll_pending',
        idempotencyKey,
        reasons: eligibility.reasons,
        targetSubject,
        reenrollWorkflowId: workflow.id,
        errorIsolated: true,
      };
    }

    return {
      canonicalSub: account.canonicalSub,
      status: 'migrated',
      idempotencyKey,
      reasons: ['Binding dual-written; canonical sub preserved; no credential transfer'],
      targetSubject,
      errorIsolated: true,
    };
  }

  private async requireJob(jobId: string): Promise<MigrationJob> {
    const job = await this.jobs.get(jobId);
    if (!job) throw new Error(`Unknown migration job ${jobId}`);
    return job;
  }
}
