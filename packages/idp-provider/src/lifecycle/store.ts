/**
 * Lifecycle state + event store (memory + Passport DB).
 */
import { randomUUID } from 'node:crypto';
import type { CanonicalSubjectId, IdpBackendKind } from '../types.js';
import type { SqlExecutor } from '../persistence/sql.js';
import {
  REAL_USER_LIFECYCLE_GATE,
  type LifecycleAction,
  type LifecycleEvent,
  type LifecycleState,
  type LifecycleStatus,
} from './types.js';

function nextStatusFor(action: LifecycleAction): LifecycleStatus {
  if (action === 'suspend') return 'suspended';
  if (action === 'recover') return 'recovering';
  return 'active';
}

export interface IdentityLifecycleStore {
  apply(opts: {
    canonicalSub: CanonicalSubjectId;
    provider: IdpBackendKind;
    providerSubject: string;
    action: LifecycleAction;
    isRealUser?: boolean;
    detail?: LifecycleEvent['detail'];
    now?: Date;
  }): Promise<LifecycleEvent>;
  getState(provider: IdpBackendKind, providerSubject: string): Promise<LifecycleState | null>;
  listEvents(canonicalSub: CanonicalSubjectId): Promise<LifecycleEvent[]>;
}

/** Process-local Map implementation (tests / offline). */
export class MemoryIdentityLifecycleStore implements IdentityLifecycleStore {
  private readonly state = new Map<string, LifecycleState>();
  private readonly events: LifecycleEvent[] = [];

  private key(provider: IdpBackendKind, subject: string): string {
    return `${provider}\0${subject}`;
  }

  async apply(opts: {
    canonicalSub: CanonicalSubjectId;
    provider: IdpBackendKind;
    providerSubject: string;
    action: LifecycleAction;
    isRealUser?: boolean;
    detail?: LifecycleEvent['detail'];
    now?: Date;
  }): Promise<LifecycleEvent> {
    if (opts.isRealUser) {
      throw new Error(`Real-user lifecycle via migration path is ${REAL_USER_LIFECYCLE_GATE}`);
    }
    const key = this.key(opts.provider, opts.providerSubject);
    const prev = this.state.get(key);
    const nextStatus = nextStatusFor(opts.action);
    const now = (opts.now ?? new Date()).toISOString();
    const event: LifecycleEvent = {
      id: `LIFE-${randomUUID()}`,
      canonicalSub: opts.canonicalSub,
      provider: opts.provider,
      providerSubject: opts.providerSubject,
      action: opts.action,
      previousStatus: prev?.status ?? null,
      nextStatus,
      syntheticOnly: true,
      detail: { ...(opts.detail ?? {}) },
      at: now,
    };
    this.state.set(key, {
      provider: opts.provider,
      providerSubject: opts.providerSubject,
      canonicalSub: opts.canonicalSub,
      status: nextStatus === 'recovering' ? 'active' : nextStatus,
      updatedAt: now,
    });
    // recover completes to active after recording recovering transition
    if (opts.action === 'recover') {
      this.state.set(key, {
        provider: opts.provider,
        providerSubject: opts.providerSubject,
        canonicalSub: opts.canonicalSub,
        status: 'active',
        updatedAt: now,
      });
      event.nextStatus = 'active';
    }
    this.events.push(event);
    return { ...event, detail: { ...event.detail } };
  }

  async getState(provider: IdpBackendKind, providerSubject: string): Promise<LifecycleState | null> {
    const hit = this.state.get(this.key(provider, providerSubject));
    return hit ? { ...hit } : null;
  }

  async listEvents(canonicalSub: CanonicalSubjectId): Promise<LifecycleEvent[]> {
    return this.events
      .filter((e) => e.canonicalSub === canonicalSub)
      .map((e) => ({ ...e, detail: { ...e.detail } }));
  }
}

/** Passport Postgres persistence for lifecycle. */
export class PassportDbIdentityLifecycleStore implements IdentityLifecycleStore {
  constructor(private readonly db: SqlExecutor) {}

  async apply(opts: {
    canonicalSub: CanonicalSubjectId;
    provider: IdpBackendKind;
    providerSubject: string;
    action: LifecycleAction;
    isRealUser?: boolean;
    detail?: LifecycleEvent['detail'];
    now?: Date;
  }): Promise<LifecycleEvent> {
    if (opts.isRealUser) {
      throw new Error(`Real-user lifecycle via migration path is ${REAL_USER_LIFECYCLE_GATE}`);
    }
    const now = opts.now ?? new Date();
    const prev = await this.getState(opts.provider, opts.providerSubject);
    let nextStatus = nextStatusFor(opts.action);
    if (opts.action === 'recover') nextStatus = 'active';
    const id = `LIFE-${randomUUID()}`;
    const detail = opts.detail ?? {};

    await this.db.query(
      `INSERT INTO idp_canonical_identities (sub, status) VALUES ($1, 'active')
       ON CONFLICT (sub) DO NOTHING`,
      [opts.canonicalSub],
    );
    await this.db.query(
      `INSERT INTO idp_lifecycle_state (provider, provider_subject, canonical_sub, status, updated_at)
       VALUES ($1, $2, $3, $4, $5::timestamptz)
       ON CONFLICT (provider, provider_subject) DO UPDATE SET
         canonical_sub = EXCLUDED.canonical_sub,
         status = EXCLUDED.status,
         updated_at = EXCLUDED.updated_at`,
      [opts.provider, opts.providerSubject, opts.canonicalSub, nextStatus, now.toISOString()],
    );
    await this.db.query(
      `INSERT INTO idp_lifecycle_events
         (id, canonical_sub, provider, provider_subject, action, previous_status, next_status, synthetic_only, detail, at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8::jsonb, $9::timestamptz)`,
      [
        id,
        opts.canonicalSub,
        opts.provider,
        opts.providerSubject,
        opts.action,
        prev?.status ?? null,
        nextStatus,
        JSON.stringify(detail),
        now.toISOString(),
      ],
    );

    return {
      id,
      canonicalSub: opts.canonicalSub,
      provider: opts.provider,
      providerSubject: opts.providerSubject,
      action: opts.action,
      previousStatus: prev?.status ?? null,
      nextStatus,
      syntheticOnly: true,
      detail: { ...detail },
      at: now.toISOString(),
    };
  }

  async getState(provider: IdpBackendKind, providerSubject: string): Promise<LifecycleState | null> {
    const res = await this.db.query<{
      provider: string;
      provider_subject: string;
      canonical_sub: string;
      status: string;
      updated_at: Date | string;
    }>(
      `SELECT provider, provider_subject, canonical_sub, status, updated_at
       FROM idp_lifecycle_state WHERE provider = $1 AND provider_subject = $2`,
      [provider, providerSubject],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      provider: row.provider as IdpBackendKind,
      providerSubject: row.provider_subject,
      canonicalSub: row.canonical_sub,
      status: row.status as LifecycleStatus,
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : new Date(row.updated_at).toISOString(),
    };
  }

  async listEvents(canonicalSub: CanonicalSubjectId): Promise<LifecycleEvent[]> {
    const res = await this.db.query<{
      id: string;
      canonical_sub: string;
      provider: string;
      provider_subject: string;
      action: string;
      previous_status: string | null;
      next_status: string;
      detail: Record<string, string | number | boolean | null>;
      at: Date | string;
    }>(
      `SELECT id, canonical_sub, provider, provider_subject, action, previous_status, next_status, detail, at
       FROM idp_lifecycle_events WHERE canonical_sub = $1 ORDER BY at ASC`,
      [canonicalSub],
    );
    return res.rows.map((row) => ({
      id: row.id,
      canonicalSub: row.canonical_sub,
      provider: row.provider as IdpBackendKind,
      providerSubject: row.provider_subject,
      action: row.action as LifecycleAction,
      previousStatus: (row.previous_status as LifecycleStatus | null) ?? null,
      nextStatus: row.next_status as LifecycleStatus,
      syntheticOnly: true as const,
      detail: { ...(row.detail ?? {}) },
      at: row.at instanceof Date ? row.at.toISOString() : new Date(row.at).toISOString(),
    }));
  }
}
