/**
 * Passport DB-backed CanonicalIdentityRegistry (FINAL-002 / IDP-02).
 * Replaces process-local Maps when wired to SqlExecutor.
 */
import { randomUUID } from 'node:crypto';
import {
  bindingKey,
  IdentityLinkError,
  type LinkProposal,
} from '../identity-mapping.js';
import type {
  CanonicalIdentity,
  CanonicalSubjectId,
  ExternalIdentityBinding,
  IdpBackendKind,
} from '../types.js';
import type { SqlExecutor } from './sql.js';

type IdentityRow = {
  sub: string;
  status: string;
  market: string | null;
};

type BindingRow = {
  issuer: string;
  provider_subject: string;
  provider: string;
  canonical_sub: string;
  status: string;
  linked_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapBinding(row: BindingRow): ExternalIdentityBinding {
  return {
    issuer: row.issuer,
    subject: row.provider_subject,
    provider: row.provider as IdpBackendKind,
    canonicalSub: row.canonical_sub,
    status: row.status as ExternalIdentityBinding['status'],
    linkedAt: toIso(row.linked_at),
  };
}

/**
 * Durable registry API mirrors CanonicalIdentityRegistry (sync surface kept for
 * MigrationEngine; methods are async here — engine awaits via adapter wrapper).
 */
export class PassportDbIdentityRegistry {
  constructor(private readonly db: SqlExecutor) {}

  async createIdentity(opts?: {
    sub?: CanonicalSubjectId;
    market?: string;
  }): Promise<CanonicalIdentity> {
    const sub = opts?.sub ?? randomUUID();
    const existing = await this.get(sub);
    if (existing) throw new IdentityLinkError('CANONICAL_REQUIRED', `sub already exists: ${sub}`);
    await this.db.query(
      `INSERT INTO idp_canonical_identities (sub, status, market) VALUES ($1, 'active', $2)`,
      [sub, opts?.market ?? null],
    );
    return { sub, status: 'active', market: opts?.market, bindings: [] };
  }

  async get(sub: CanonicalSubjectId): Promise<CanonicalIdentity | null> {
    const idRes = await this.db.query<IdentityRow>(
      `SELECT sub, status, market FROM idp_canonical_identities WHERE sub = $1`,
      [sub],
    );
    const row = idRes.rows[0];
    if (!row) return null;
    const bindings = await this.listBindings(sub);
    return {
      sub: row.sub,
      status: row.status as CanonicalIdentity['status'],
      market: row.market ?? undefined,
      bindings,
    };
  }

  async findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null> {
    const res = await this.db.query<{ canonical_sub: string }>(
      `SELECT canonical_sub FROM provider_identity_bindings
       WHERE issuer = $1 AND provider_subject = $2`,
      [issuer, subject],
    );
    const sub = res.rows[0]?.canonical_sub;
    return sub ? this.get(sub) : null;
  }

  async linkBinding(
    canonicalSub: CanonicalSubjectId,
    binding: Omit<ExternalIdentityBinding, 'canonicalSub'>,
  ): Promise<ExternalIdentityBinding> {
    if (!binding.issuer?.trim() || !binding.subject?.trim()) {
      throw new IdentityLinkError('ISSUER_SUBJECT_REQUIRED', 'issuer and subject are required');
    }
    const identity = await this.get(canonicalSub);
    if (!identity) {
      throw new IdentityLinkError('CANONICAL_REQUIRED', `Unknown canonical sub ${canonicalSub}`);
    }

    const existing = await this.db.query<{ canonical_sub: string }>(
      `SELECT canonical_sub FROM provider_identity_bindings
       WHERE issuer = $1 AND provider_subject = $2`,
      [binding.issuer, binding.subject],
    );
    const owner = existing.rows[0]?.canonical_sub;
    if (owner && owner !== canonicalSub) {
      throw new IdentityLinkError('BINDING_EXISTS', 'issuer+subject already bound to another identity');
    }

    const linkedAt = binding.linkedAt ?? new Date().toISOString();
    const status = binding.status ?? 'active';
    await this.db.query(
      `INSERT INTO provider_identity_bindings
         (issuer, provider_subject, provider, canonical_sub, status, linked_at)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz)
       ON CONFLICT (issuer, provider_subject) DO UPDATE SET
         provider = EXCLUDED.provider,
         canonical_sub = EXCLUDED.canonical_sub,
         status = EXCLUDED.status,
         linked_at = EXCLUDED.linked_at`,
      [binding.issuer, binding.subject, binding.provider, canonicalSub, status, linkedAt],
    );

    return {
      ...binding,
      canonicalSub,
      linkedAt,
      status,
    };
  }

  rejectAutoLinkByAttributes(_proposal: LinkProposal): never {
    throw new IdentityLinkError(
      'AUTO_LINK_FORBIDDEN',
      'Refusing to auto-link by email/phone/name alone; require explicit issuer+subject binding approval',
    );
  }

  async listBindings(canonicalSub: CanonicalSubjectId): Promise<ExternalIdentityBinding[]> {
    const res = await this.db.query<BindingRow>(
      `SELECT issuer, provider_subject, provider, canonical_sub, status, linked_at
       FROM provider_identity_bindings WHERE canonical_sub = $1
       ORDER BY linked_at ASC`,
      [canonicalSub],
    );
    return res.rows.map(mapBinding);
  }

  async setBindingStatus(issuer: string, subject: string, status: ExternalIdentityBinding['status']): Promise<boolean> {
    const res = await this.db.query(
      `UPDATE provider_identity_bindings SET status = $3 WHERE issuer = $1 AND provider_subject = $2`,
      [issuer, subject, status],
    );
    return (res.rowCount ?? 0) > 0;
  }
}

/** Sync-looking facade used by MigrationEngine when durability is memory-backed. */
export { bindingKey };
