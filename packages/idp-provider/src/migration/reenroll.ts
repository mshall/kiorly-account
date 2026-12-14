/**
 * Verified ownership + re-enrollment workflow (IDP-08).
 * Used when credentials cannot transfer (password / TOTP / passkey / phone OTP).
 * Synthetic only — no live OTP or secret material.
 */
import { randomUUID } from 'node:crypto';
import type { CanonicalSubjectId, IdpBackendKind } from '../types.js';
import type { ReenrollWorkflow } from './types.js';

const DEFAULT_TTL_MS = 48 * 3600 * 1000;

export class ReenrollWorkflowStore {
  private readonly byId = new Map<string, ReenrollWorkflow>();
  private readonly bySub = new Map<CanonicalSubjectId, string>();

  create(opts: {
    canonicalSub: CanonicalSubjectId;
    targetProvider: IdpBackendKind;
    methods: ReenrollWorkflow['methods'];
    now?: Date;
    ttlMs?: number;
  }): ReenrollWorkflow {
    const now = opts.now ?? new Date();
    const id = `REEN-${randomUUID()}`;
    const workflow: ReenrollWorkflow = {
      id,
      canonicalSub: opts.canonicalSub,
      targetProvider: opts.targetProvider,
      methods: [...opts.methods],
      ownershipVerified: false,
      status: 'pending_ownership',
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + (opts.ttlMs ?? DEFAULT_TTL_MS)).toISOString(),
    };
    this.byId.set(id, workflow);
    this.bySub.set(opts.canonicalSub, id);
    return { ...workflow, methods: [...workflow.methods] };
  }

  get(id: string): ReenrollWorkflow | null {
    const hit = this.byId.get(id);
    return hit ? { ...hit, methods: [...hit.methods] } : null;
  }

  getByCanonicalSub(sub: CanonicalSubjectId): ReenrollWorkflow | null {
    const id = this.bySub.get(sub);
    return id ? this.get(id) : null;
  }

  /**
   * Mark ownership verified after an out-of-band check (OTP / email link / MAPR steward).
   * Does not accept or store secrets.
   */
  confirmOwnership(id: string, now = new Date()): ReenrollWorkflow {
    const wf = this.require(id);
    if (new Date(wf.expiresAt).getTime() <= now.getTime()) {
      wf.status = 'expired';
      throw new Error(`Re-enrollment workflow ${id} expired`);
    }
    if (wf.status === 'cancelled') throw new Error(`Re-enrollment workflow ${id} cancelled`);
    wf.ownershipVerified = true;
    wf.status = 'pending_enrollment';
    return this.get(id)!;
  }

  /**
   * Complete enrollment on the target provider.
   * Callers must NOT pass password/TOTP/passkey secrets into this store.
   */
  completeEnrollment(id: string, now = new Date()): ReenrollWorkflow {
    const wf = this.require(id);
    if (!wf.ownershipVerified) {
      throw new Error(`Ownership not verified for ${id}`);
    }
    if (new Date(wf.expiresAt).getTime() <= now.getTime()) {
      wf.status = 'expired';
      throw new Error(`Re-enrollment workflow ${id} expired`);
    }
    wf.status = 'completed';
    return this.get(id)!;
  }

  cancel(id: string): ReenrollWorkflow {
    const wf = this.require(id);
    wf.status = 'cancelled';
    return this.get(id)!;
  }

  private require(id: string): ReenrollWorkflow {
    const wf = this.byId.get(id);
    if (!wf) throw new Error(`Unknown re-enrollment workflow ${id}`);
    return wf;
  }
}
