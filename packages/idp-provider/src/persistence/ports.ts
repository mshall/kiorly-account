/**
 * Async persistence ports for identity registry, lifecycle, and migration jobs.
 * Memory adapters wrap existing Map-backed classes; Passport DB implements SQL.
 */
import type { CanonicalIdentityRegistry } from '../identity-mapping.js';
import type {
  CanonicalIdentity,
  CanonicalSubjectId,
  ExternalIdentityBinding,
} from '../types.js';
import type { LinkProposal } from '../identity-mapping.js';
import type { MigrationAuditLog } from '../migration/audit.js';
import type { MigrationJobStore } from '../migration/jobs.js';
import type { ReenrollWorkflowStore } from '../migration/reenroll.js';
import type { RollbackSnapshotStore } from '../migration/rollback-hooks.js';
import type {
  MigrationAuditEvent,
  MigrationJob,
  MigrationJobStatus,
  ReenrollWorkflow,
  RollbackConfigSnapshot,
} from '../migration/types.js';
import type { IdpBackendKind, IdpOperatingMode } from '../types.js';
import type { MultiProviderIdpConfig } from '../config.js';
import type { IdentityLifecycleStore } from '../lifecycle/store.js';

export interface IdentityRegistryPort {
  createIdentity(opts?: { sub?: CanonicalSubjectId; market?: string }): Promise<CanonicalIdentity>;
  get(sub: CanonicalSubjectId): Promise<CanonicalIdentity | null>;
  findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null>;
  linkBinding(
    canonicalSub: CanonicalSubjectId,
    binding: Omit<ExternalIdentityBinding, 'canonicalSub'>,
  ): Promise<ExternalIdentityBinding>;
  rejectAutoLinkByAttributes(proposal: LinkProposal): never;
  listBindings(canonicalSub: CanonicalSubjectId): Promise<ExternalIdentityBinding[]>;
  /** Change one binding's status (rollback suspends target bindings). False when the binding does not exist. */
  setBindingStatus(issuer: string, subject: string, status: ExternalIdentityBinding['status']): Promise<boolean>;
}

export interface MigrationJobStorePort {
  create(opts: {
    sourceProvider: IdpBackendKind;
    targetProvider: IdpBackendKind;
    dryRun?: boolean;
    batchSize?: number;
    maprApprovalId?: string;
    totalItems?: number;
    now?: Date;
  }): Promise<MigrationJob>;
  get(id: string): Promise<MigrationJob | null>;
  update(id: string, mutator: (job: MigrationJob) => void, now?: Date): Promise<MigrationJob>;
  setStatus(id: string, status: MigrationJobStatus, now?: Date): Promise<MigrationJob>;
  list(): Promise<MigrationJob[]>;
}

export interface MigrationAuditPort {
  append(
    jobId: string,
    type: MigrationAuditEvent['type'],
    detail?: MigrationAuditEvent['detail'],
    canonicalSub?: string,
    at?: Date,
  ): Promise<MigrationAuditEvent>;
  list(jobId?: string): Promise<MigrationAuditEvent[]>;
  count(jobId?: string): Promise<number>;
}

export interface ReenrollStorePort {
  create(opts: {
    canonicalSub: CanonicalSubjectId;
    targetProvider: IdpBackendKind;
    methods: ReenrollWorkflow['methods'];
    now?: Date;
    ttlMs?: number;
  }): Promise<ReenrollWorkflow>;
  get(id: string): Promise<ReenrollWorkflow | null>;
  getByCanonicalSub(sub: CanonicalSubjectId): Promise<ReenrollWorkflow | null>;
  confirmOwnership(id: string, now?: Date): Promise<ReenrollWorkflow>;
  completeEnrollment(id: string, now?: Date): Promise<ReenrollWorkflow>;
  cancel(id: string): Promise<ReenrollWorkflow>;
}

export interface RollbackStorePort {
  recordForJob(opts: {
    jobId: string;
    previousOperatingMode: IdpOperatingMode;
    config?: MultiProviderIdpConfig;
    previousTrustedIssuers?: string[];
    now?: Date;
  }): Promise<RollbackConfigSnapshot>;
  get(snapshotId: string): Promise<RollbackConfigSnapshot | null>;
  getByJob(jobId: string): Promise<RollbackConfigSnapshot | null>;
}

/** Wrap sync Map-backed registry for async engine. */
export class AsyncMemoryIdentityRegistry implements IdentityRegistryPort {
  constructor(readonly inner: CanonicalIdentityRegistry) {}

  createIdentity(opts?: { sub?: CanonicalSubjectId; market?: string }): Promise<CanonicalIdentity> {
    return Promise.resolve(this.inner.createIdentity(opts));
  }
  get(sub: CanonicalSubjectId): Promise<CanonicalIdentity | null> {
    return Promise.resolve(this.inner.get(sub));
  }
  findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null> {
    return Promise.resolve(this.inner.findByBinding(issuer, subject));
  }
  linkBinding(
    canonicalSub: CanonicalSubjectId,
    binding: Omit<ExternalIdentityBinding, 'canonicalSub'>,
  ): Promise<ExternalIdentityBinding> {
    return Promise.resolve(this.inner.linkBinding(canonicalSub, binding));
  }
  rejectAutoLinkByAttributes(proposal: LinkProposal): never {
    return this.inner.rejectAutoLinkByAttributes(proposal);
  }
  listBindings(canonicalSub: CanonicalSubjectId): Promise<ExternalIdentityBinding[]> {
    return Promise.resolve(this.inner.listBindings(canonicalSub));
  }
  setBindingStatus(issuer: string, subject: string, status: ExternalIdentityBinding['status']): Promise<boolean> {
    return Promise.resolve(this.inner.setBindingStatus(issuer, subject, status));
  }
}

export class AsyncMemoryMigrationJobStore implements MigrationJobStorePort {
  constructor(readonly inner: MigrationJobStore) {}
  create(opts: Parameters<MigrationJobStorePort['create']>[0]): Promise<MigrationJob> {
    return Promise.resolve(this.inner.create(opts));
  }
  get(id: string): Promise<MigrationJob | null> {
    return Promise.resolve(this.inner.get(id));
  }
  update(id: string, mutator: (job: MigrationJob) => void, now?: Date): Promise<MigrationJob> {
    return Promise.resolve(this.inner.update(id, mutator, now));
  }
  setStatus(id: string, status: MigrationJobStatus, now?: Date): Promise<MigrationJob> {
    return Promise.resolve(this.inner.setStatus(id, status, now));
  }
  list(): Promise<MigrationJob[]> {
    return Promise.resolve(this.inner.list());
  }
}

export class AsyncMemoryMigrationAudit implements MigrationAuditPort {
  constructor(readonly inner: MigrationAuditLog) {}
  append(
    jobId: string,
    type: MigrationAuditEvent['type'],
    detail: MigrationAuditEvent['detail'] = {},
    canonicalSub?: string,
    at?: Date,
  ): Promise<MigrationAuditEvent> {
    return Promise.resolve(this.inner.append(jobId, type, detail, canonicalSub, at));
  }
  list(jobId?: string): Promise<MigrationAuditEvent[]> {
    return Promise.resolve(this.inner.list(jobId));
  }
  count(jobId?: string): Promise<number> {
    return Promise.resolve(this.inner.count(jobId));
  }
}

export class AsyncMemoryReenrollStore implements ReenrollStorePort {
  constructor(readonly inner: ReenrollWorkflowStore) {}
  create(opts: Parameters<ReenrollStorePort['create']>[0]): Promise<ReenrollWorkflow> {
    return Promise.resolve(this.inner.create(opts));
  }
  get(id: string): Promise<ReenrollWorkflow | null> {
    return Promise.resolve(this.inner.get(id));
  }
  getByCanonicalSub(sub: CanonicalSubjectId): Promise<ReenrollWorkflow | null> {
    return Promise.resolve(this.inner.getByCanonicalSub(sub));
  }
  confirmOwnership(id: string, now?: Date): Promise<ReenrollWorkflow> {
    return Promise.resolve(this.inner.confirmOwnership(id, now));
  }
  completeEnrollment(id: string, now?: Date): Promise<ReenrollWorkflow> {
    return Promise.resolve(this.inner.completeEnrollment(id, now));
  }
  cancel(id: string): Promise<ReenrollWorkflow> {
    return Promise.resolve(this.inner.cancel(id));
  }
}

export class AsyncMemoryRollbackStore implements RollbackStorePort {
  constructor(readonly inner: RollbackSnapshotStore) {}
  recordForJob(
    opts: Parameters<RollbackStorePort['recordForJob']>[0],
  ): Promise<RollbackConfigSnapshot> {
    return Promise.resolve(this.inner.recordForJob(opts));
  }
  get(snapshotId: string): Promise<RollbackConfigSnapshot | null> {
    return Promise.resolve(this.inner.get(snapshotId));
  }
  getByJob(jobId: string): Promise<RollbackConfigSnapshot | null> {
    return Promise.resolve(this.inner.getByJob(jobId));
  }
}

export type { IdentityLifecycleStore };
