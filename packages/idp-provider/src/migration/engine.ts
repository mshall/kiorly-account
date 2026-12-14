/**
 * Bidirectional Cognito ↔ Keycloak migration engine (IDP-08).
 *
 * - Dry run, eligibility, conflict detection, identity mapping
 * - Batch / checkpoint / idempotency / resume
 * - Error isolation, reconciliation, progress, audit
 * - Preserve canonical Kiorly identity
 * - No plaintext passwords; no hash/MFA secret export
 * - Re-enrollment when credentials cannot transfer
 * - Async job scaffold; refuses real users
 *
 * Preserves MAPR (Account #59) as the trusted role-migration approval path —
 * this engine does not rebuild Control Center MigrationApproval.
 */
import { createHash } from 'node:crypto';
import { CanonicalIdentityRegistry } from '../identity-mapping.js';
import type { IdpBackendKind, IdpOperatingMode } from '../types.js';
import type { MultiProviderIdpConfig } from '../config.js';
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
  registry?: CanonicalIdentityRegistry;
  jobs?: MigrationJobStore;
  audit?: MigrationAuditLog;
  reenroll?: ReenrollWorkflowStore;
  rollback?: RollbackSnapshotStore;
  /** Target issuer URLs keyed by provider (from config; never hardcoded prod hosts). */
  targetIssuers: Record<IdpBackendKind, string>;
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

export class MigrationEngine {
  readonly registry: CanonicalIdentityRegistry;
  readonly jobs: MigrationJobStore;
  readonly audit: MigrationAuditLog;
  readonly reenroll: ReenrollWorkflowStore;
  readonly rollback: RollbackSnapshotStore;
  readonly targetIssuers: Record<IdpBackendKind, string>;

  constructor(opts: MigrationEngineOptions) {
    this.registry = opts.registry ?? new CanonicalIdentityRegistry();
    this.jobs = opts.jobs ?? new MigrationJobStore();
    this.audit = opts.audit ?? new MigrationAuditLog();
    this.reenroll = opts.reenroll ?? new ReenrollWorkflowStore();
    this.rollback = opts.rollback ?? new RollbackSnapshotStore();
    this.targetIssuers = { ...opts.targetIssuers };
  }

  createJob(opts: {
    sourceProvider: IdpBackendKind;
    targetProvider: IdpBackendKind;
    dryRun?: boolean;
    batchSize?: number;
    maprApprovalId?: string;
    accounts?: MigrationAccountSnapshot[];
  }): MigrationJob {
    const job = this.jobs.create({
      sourceProvider: opts.sourceProvider,
      targetProvider: opts.targetProvider,
      dryRun: opts.dryRun,
      batchSize: opts.batchSize,
      maprApprovalId: opts.maprApprovalId,
      totalItems: opts.accounts?.length ?? 0,
    });
    this.audit.append(job.id, 'job.created', {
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
  dryRun(
    jobId: string,
    accounts: MigrationAccountSnapshot[],
  ): DryRunReport {
    const job = this.requireJob(jobId);
    for (const a of accounts) {
      if (a.isRealUser) {
        throw new Error('Refusing dry-run that includes real users (synthetic accounts only)');
      }
      if (a.sourceProvider !== job.sourceProvider) {
        throw new Error(`Account ${a.canonicalSub} sourceProvider mismatch with job`);
      }
    }

    const targetIssuer = this.targetIssuers[job.targetProvider];
    const eligibility = assessCohortEligibility(
      accounts,
      job.targetProvider,
      targetIssuer,
      this.registry,
    );
    const eligible = [...eligibility.values()].filter((e) => e.eligible);
    const blocked = [...eligibility.values()].filter((e) => !e.eligible);
    const conflicts = [...eligibility.values()].flatMap((e) => e.conflicts);

    this.jobs.update(jobId, (j) => {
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

    this.audit.append(jobId, 'job.dry_run', {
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

  /**
   * Record IDP-11 rollback planning snapshot before apply batches.
   */
  recordRollbackSnapshot(
    jobId: string,
    previousOperatingMode: IdpOperatingMode,
    config?: MultiProviderIdpConfig,
  ): MigrationJob {
    const snapshot = this.rollback.recordForJob({
      jobId,
      previousOperatingMode,
      config,
      previousTrustedIssuers: config?.globalTrustedIssuers.issuers,
    });
    const job = this.jobs.update(jobId, (j) => {
      j.rollbackSnapshotId = snapshot.snapshotId;
    });
    this.audit.append(jobId, 'rollback.snapshot_recorded', {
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
  runBatch(
    jobId: string,
    accounts: MigrationAccountSnapshot[],
    opts?: { startCursor?: number; now?: Date },
  ): MigrationJob {
    const job = this.requireJob(jobId);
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

    this.jobs.setStatus(jobId, 'running', now);
    this.audit.append(jobId, cursor === 0 ? 'job.started' : 'job.resumed', {
      cursor,
      total: accounts.length,
      batchSize: job.batchSize,
    }, undefined, now);

    const done = new Set(job.checkpoint.completedCanonicalSubs);
    const failed = new Set(job.checkpoint.failedCanonicalSubs);
    const existingKeys = new Set(job.items.map((i) => i.idempotencyKey));
    const newItems: MigrationItemResult[] = [];

    const end = Math.min(accounts.length, cursor + job.batchSize);
    for (let i = cursor; i < end; i++) {
      const account = accounts[i]!;
      const key = itemIdempotencyKey(jobId, account.canonicalSub, job.direction);

      // Idempotency: skip if already processed in a prior batch.
      if (done.has(account.canonicalSub) || existingKeys.has(key)) {
        this.audit.append(
          jobId,
          'item.skipped',
          { reason: 'Idempotent skip — already processed', idempotencyKey: key },
          account.canonicalSub,
          now,
        );
        continue;
      }

      try {
        const result = this.migrateOne(job, account, key, now);
        newItems.push(result);
        if (result.status === 'failed') {
          failed.add(account.canonicalSub);
          this.audit.append(jobId, 'item.failed', { reason: result.reasons[0] ?? 'failed' }, account.canonicalSub, now);
        } else if (result.status === 'skipped') {
          this.audit.append(jobId, 'item.skipped', { reason: result.reasons[0] ?? 'skipped' }, account.canonicalSub, now);
        } else if (result.status === 'reenroll_pending') {
          done.add(account.canonicalSub);
          this.audit.append(
            jobId,
            'item.reenroll_required',
            { workflowId: result.reenrollWorkflowId ?? null },
            account.canonicalSub,
            now,
          );
        } else {
          done.add(account.canonicalSub);
          this.audit.append(jobId, 'item.migrated', { targetSubject: result.targetSubject ?? null }, account.canonicalSub, now);
        }
      } catch (err) {
        // Error isolation — continue cohort.
        const message = err instanceof Error ? err.message : String(err);
        newItems.push({
          canonicalSub: account.canonicalSub,
          status: 'failed',
          idempotencyKey: key,
          reasons: [message],
          errorIsolated: true,
        });
        failed.add(account.canonicalSub);
        this.audit.append(jobId, 'item.failed', { reason: message, isolated: true }, account.canonicalSub, now);
      }
    }

    cursor = end;
    const allItems = [...job.items, ...newItems.filter((n) => !existingKeys.has(n.idempotencyKey))];
    const migrated = allItems.filter((i) => i.status === 'migrated').length;
    const reenrollPending = allItems.filter((i) => i.status === 'reenroll_pending').length;
    const skipped = allItems.filter((i) => i.status === 'skipped').length;
    const failedCount = allItems.filter((i) => i.status === 'failed').length;
    const processed = Math.max(done.size + failed.size, cursor);

    const updated = this.jobs.update(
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
          j.status = 'paused'; // await next batch / resume
        }
      },
      now,
    );

    this.audit.append(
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
      this.audit.append(jobId, 'job.completed', { percent: 100 }, undefined, now);
    } else if (updated.status === 'failed') {
      this.audit.append(jobId, 'job.failed', { failed: failedCount }, undefined, now);
    } else {
      this.audit.append(jobId, 'job.paused', { cursor: updated.checkpoint.cursor }, undefined, now);
    }

    return updated;
  }

  /** Resume from last checkpoint. */
  resume(jobId: string, accounts: MigrationAccountSnapshot[], now?: Date): MigrationJob {
    const job = this.requireJob(jobId);
    if (job.status === 'completed' || job.status === 'cancelled') {
      throw new Error(`Cannot resume terminal job ${jobId} (${job.status})`);
    }
    return this.runBatch(jobId, accounts, { startCursor: job.checkpoint.cursor, now });
  }

  /**
   * Reconciliation: mark a re-enrolled account as reconciled after workflow completes.
   */
  reconcileAfterReenroll(jobId: string, canonicalSub: string, now = new Date()): MigrationJob {
    const wf = this.reenroll.getByCanonicalSub(canonicalSub);
    if (!wf || wf.status !== 'completed') {
      throw new Error(`Re-enrollment not completed for ${canonicalSub}`);
    }
    const job = this.jobs.update(
      jobId,
      (j) => {
        const item = j.items.find((i) => i.canonicalSub === canonicalSub);
        if (item) {
          item.status = 'reconciled';
          item.reasons = [...item.reasons, 'Reconciled after verified re-enrollment'];
        }
        const reenrollPending = j.items.filter((i) => i.status === 'reenroll_pending').length;
        const migrated = j.items.filter((i) => i.status === 'migrated' || i.status === 'reconciled').length;
        j.progress = computeProgress({
          ...j.progress,
          reenrollPending,
          migrated,
        });
      },
      now,
    );
    this.audit.append(jobId, 'item.reconciled', { workflowId: wf.id }, canonicalSub, now);
    return job;
  }

  compatibilitySummary(source: IdpBackendKind, target: IdpBackendKind) {
    return summarizeCompatibility(`${source}->${target}`);
  }

  rollbackPlan(jobId: string) {
    const snapshot = this.rollback.getByJob(jobId);
    if (!snapshot) throw new Error(`No rollback snapshot for job ${jobId}`);
    return planRollbackFromSnapshot(snapshot);
  }

  private migrateOne(
    job: MigrationJob,
    account: MigrationAccountSnapshot,
    idempotencyKey: string,
    now: Date,
  ): MigrationItemResult {
    if (account.isRealUser) {
      return {
        canonicalSub: account.canonicalSub,
        status: 'failed',
        idempotencyKey,
        reasons: ['Real user migration is blocked (BLOCKED_FOUNDER)'],
        errorIsolated: true,
      };
    }

    const targetIssuer = this.targetIssuers[job.targetProvider];
    const eligibility = assessAccountEligibility({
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

    // Ensure canonical identity exists; preserve sub.
    let identity = this.registry.get(account.canonicalSub);
    if (!identity) {
      identity = this.registry.createIdentity({ sub: account.canonicalSub });
    }

    // Link source binding if missing.
    if (!identity.bindings.some((b) => b.issuer === account.sourceIssuer && b.subject === account.sourceSubject)) {
      this.registry.linkBinding(account.canonicalSub, {
        issuer: account.sourceIssuer,
        subject: account.sourceSubject,
        provider: account.sourceProvider,
        status: 'active',
      });
    }

    // Provision synthetic target subject — never copy secrets.
    const targetSubject = account.targetSubjectHint?.trim() || `synth-${job.targetProvider}-${account.canonicalSub}`;
    this.registry.linkBinding(account.canonicalSub, {
      issuer: targetIssuer,
      subject: targetSubject,
      provider: job.targetProvider,
      status: eligibility.requiredReenroll.length > 0 ? 'pending_link' : 'active',
    });

    if (eligibility.requiredReenroll.length > 0) {
      const workflow = this.reenroll.create({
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

  private requireJob(jobId: string): MigrationJob {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`Unknown migration job ${jobId}`);
    return job;
  }
}
