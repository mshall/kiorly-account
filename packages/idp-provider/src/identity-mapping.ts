/**
 * Canonical identity mapping (IDP-02 / FINAL-002).
 *
 * Passport `accounts.sub` / `idp_canonical_identities.sub` is the provider-independent identity.
 * External bindings are unique by (issuer, subject). No auto-link by email/phone/name alone.
 *
 * Storage:
 * - In-memory Maps here — unit tests / offline sketches
 * - Passport DB: `provider_identity_bindings` + `idp_canonical_identities`
 *   (apps/dev-idp/prisma + IDP_OPERATIONAL_IDENTITY_DDL). Use PassportDbIdentityRegistry.
 */
import { randomUUID } from 'node:crypto';
import type {
  CanonicalIdentity,
  CanonicalSubjectId,
  ExternalIdentityBinding,
  IdpBackendKind,
} from './types.js';

export class IdentityLinkError extends Error {
  readonly code:
    | 'AUTO_LINK_FORBIDDEN'
    | 'BINDING_EXISTS'
    | 'CANONICAL_REQUIRED'
    | 'ISSUER_SUBJECT_REQUIRED';

  constructor(code: IdentityLinkError['code'], message: string) {
    super(message);
    this.name = 'IdentityLinkError';
    this.code = code;
  }
}

export interface LinkProposal {
  issuer: string;
  subject: string;
  provider: IdpBackendKind;
  /** Soft signals — never sufficient alone to link. */
  email?: string;
  phone?: string;
  displayName?: string;
}

export function bindingKey(issuer: string, subject: string): string {
  return `${issuer}\0${subject}`;
}

/** In-memory registry (tests). Production wiring uses PassportDbIdentityRegistry. */
export class CanonicalIdentityRegistry {
  private readonly identities = new Map<CanonicalSubjectId, CanonicalIdentity>();
  private readonly byBinding = new Map<string, CanonicalSubjectId>();

  createIdentity(opts?: { sub?: CanonicalSubjectId; market?: string }): CanonicalIdentity {
    const sub = opts?.sub ?? randomUUID();
    if (this.identities.has(sub)) throw new IdentityLinkError('CANONICAL_REQUIRED', `sub already exists: ${sub}`);
    const identity: CanonicalIdentity = {
      sub,
      status: 'active',
      market: opts?.market,
      bindings: [],
    };
    this.identities.set(sub, identity);
    return cloneIdentity(identity);
  }

  get(sub: CanonicalSubjectId): CanonicalIdentity | null {
    const hit = this.identities.get(sub);
    return hit ? cloneIdentity(hit) : null;
  }

  findByBinding(issuer: string, subject: string): CanonicalIdentity | null {
    const sub = this.byBinding.get(bindingKey(issuer, subject));
    return sub ? this.get(sub) : null;
  }

  /**
   * Explicit link only. Email/phone/name similarity must never auto-link.
   * Callers that only have soft signals should create a pending review — not call this.
   */
  linkBinding(canonicalSub: CanonicalSubjectId, binding: Omit<ExternalIdentityBinding, 'canonicalSub'>): ExternalIdentityBinding {
    if (!binding.issuer?.trim() || !binding.subject?.trim()) {
      throw new IdentityLinkError('ISSUER_SUBJECT_REQUIRED', 'issuer and subject are required');
    }
    const identity = this.identities.get(canonicalSub);
    if (!identity) throw new IdentityLinkError('CANONICAL_REQUIRED', `Unknown canonical sub ${canonicalSub}`);

    const key = bindingKey(binding.issuer, binding.subject);
    const existing = this.byBinding.get(key);
    if (existing && existing !== canonicalSub) {
      throw new IdentityLinkError('BINDING_EXISTS', 'issuer+subject already bound to another identity');
    }

    const record: ExternalIdentityBinding = {
      ...binding,
      canonicalSub,
      linkedAt: binding.linkedAt ?? new Date().toISOString(),
      status: binding.status ?? 'active',
    };
    identity.bindings = identity.bindings.filter(
      (b) => !(b.issuer === record.issuer && b.subject === record.subject),
    );
    identity.bindings.push(record);
    this.byBinding.set(key, canonicalSub);
    return { ...record };
  }

  /**
   * Rejected by design: soft-attribute auto-link.
   * Surfaces the IDP-02 rule for callers that might otherwise "helpfully" merge.
   */
  rejectAutoLinkByAttributes(_proposal: LinkProposal): never {
    throw new IdentityLinkError(
      'AUTO_LINK_FORBIDDEN',
      'Refusing to auto-link by email/phone/name alone; require explicit issuer+subject binding approval',
    );
  }

  listBindings(canonicalSub: CanonicalSubjectId): ExternalIdentityBinding[] {
    return this.get(canonicalSub)?.bindings.slice() ?? [];
  }

  setBindingStatus(issuer: string, subject: string, status: ExternalIdentityBinding['status']): boolean {
    const sub = this.byBinding.get(bindingKey(issuer, subject));
    const identity = sub ? this.identities.get(sub) : undefined;
    const binding = identity?.bindings.find((b) => b.issuer === issuer && b.subject === subject);
    if (!binding) return false;
    binding.status = status;
    return true;
  }
}

function cloneIdentity(identity: CanonicalIdentity): CanonicalIdentity {
  return {
    ...identity,
    bindings: identity.bindings.map((b) => ({ ...b })),
  };
}

/** Schema pointer — applied via Prisma migration + Passport db.ts migrate(). */
export const PROVIDER_IDENTITY_BINDINGS_MIGRATION_SKETCH = `
-- FINAL-002 / IDP-02 (additive; do not drop federated_identities):
-- Applied: apps/dev-idp/prisma/migrations/20261214060000_idp_operational_identity
-- Runtime: IDP_OPERATIONAL_IDENTITY_DDL via apps/dev-idp migrate()
CREATE TABLE IF NOT EXISTS provider_identity_bindings (
  issuer text NOT NULL,
  provider_subject text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('cognito','keycloak')),
  canonical_sub text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (issuer, provider_subject)
);
`.trim();
