/**
 * Identity lifecycle (activate / suspend / recover) — FINAL-004.
 * Durable state replaces process-local Maps.
 */
import type { CanonicalSubjectId, IdpBackendKind } from '../types.js';

export type LifecycleAction = 'activate' | 'suspend' | 'recover';
export type LifecycleStatus = 'active' | 'suspended' | 'recovering';

export interface LifecycleState {
  provider: IdpBackendKind;
  providerSubject: string;
  canonicalSub: CanonicalSubjectId;
  status: LifecycleStatus;
  updatedAt: string;
}

export interface LifecycleEvent {
  id: string;
  canonicalSub: CanonicalSubjectId;
  provider: IdpBackendKind;
  providerSubject: string;
  action: LifecycleAction;
  previousStatus: LifecycleStatus | null;
  nextStatus: LifecycleStatus;
  /** Production guard: real-user lifecycle via migration path stays blocked. */
  syntheticOnly: true;
  detail: Record<string, string | number | boolean | null>;
  at: string;
}

export const REAL_USER_LIFECYCLE_GATE = 'BLOCKED_FOUNDER' as const;
