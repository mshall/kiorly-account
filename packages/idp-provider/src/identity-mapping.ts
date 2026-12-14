/**
 * Canonical identity mapping sketch (IDP-02).
 *
 * Passport `accounts.sub` is the provider-independent identity.
 * External bindings are unique by (issuer, subject). No auto-link by email/phone/name alone.
 *
 * Existing related storage:
 * - `accounts.sub` — canonical subject
 * - `federated_identities (upstream_id, upstream_sub)` — KA-11 enterprise SSO links
 *
 * Follow-up (additive migration, not applied in Wave 1 runtime):
 *   CREATE TABLE IF NOT EXISTS provider_identity_bindings (
 *     issuer text NOT NULL,
 *     provider_subject text NOT NULL,
 *     provider text NOT NULL CHECK (provider IN ('cognito','keycloak')),
 *     canonical_sub text NOT NULL REFERENCES accounts(sub),
 *     status text NOT NULL DEFAULT 'active',
 *     linked_at timestamptz NOT NULL DEFAULT now(),
 *     PRIMARY KEY (issuer, provider_subject)
 *   );
 * Until that migration ships, this module is the contract + in-memory registry for tests/tools.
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

/** In-memory registry used by unit tests and CLI sketches until DB migration lands. */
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
}

function cloneIdentity(identity: CanonicalIdentity): CanonicalIdentity {
  return {
    ...identity,
    bindings: identity.bindings.map((b) => ({ ...b })),
  };
}

/** Schema comment exported for docs / migration authors. */
export const PROVIDER_IDENTITY_BINDINGS_MIGRATION_SKETCH = `
-- IDP-02 follow-up (additive only; do not drop federated_identities):
CREATE TABLE IF NOT EXISTS provider_identity_bindings (
  issuer text NOT NULL,
  provider_subject text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('cognito','keycloak')),
  canonical_sub text NOT NULL REFERENCES accounts(sub),
  status text NOT NULL DEFAULT 'active',
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (issuer, provider_subject)
);
CREATE INDEX IF NOT EXISTS provider_identity_bindings_sub ON provider_identity_bindings (canonical_sub);
`.trim();
