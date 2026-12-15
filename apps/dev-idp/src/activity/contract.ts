/**
 * R11-04 — Passport Activity Signal contract (privacy-minimized; versioned).
 *
 * Aligns with Marketplace `kiorly.activity-signal.v1`. No PHI: no email, phone, IP,
 * device fingerprint, clinical ids, or free text.
 *
 * FA-18 production cutover for real customer activity remains separately governed.
 */

export const ACTIVITY_SIGNAL_SCHEMA = 'kiorly.activity-signal.v1' as const;
export const ACTIVITY_API_VERSION = 'v1' as const;

export type ActivitySignalSource =
  | 'PASSPORT_ORG_AUTH'
  | 'PASSPORT_INTERACTIVE_SESSION'
  | 'SYNTHETIC_FIXTURE'
  | 'UNAVAILABLE';

export type ActivitySignalFreshness = 'LIVE' | 'CACHED' | 'STALE' | 'UNAVAILABLE';

export type ActivitySignalCoverage = 'NEVER_OBSERVED' | 'NEVER_USED' | 'UNKNOWN';

/** Capture kinds accepted by the signed capture API. */
export type ActivityCaptureKind = 'SUCCESSFUL_AUTH' | 'INTERACTIVE_SESSION' | 'MEANINGFUL_USAGE';

export const NON_MEANINGFUL_EVENT_KINDS = [
  'TOKEN_REFRESH',
  'REFRESH',
  'REFRESH_TOKEN',
  'HEALTH',
  'HEALTH_CHECK',
  'READINESS',
  'LIVENESS',
  'POLL',
  'POLLING',
  'HEARTBEAT',
  'M2M',
  'MACHINE_TO_MACHINE',
  'CLIENT_CREDENTIALS',
  'SERVICE_ACCOUNT',
  'PROBE',
  'PASSIVE_SYNC',
  'BACKGROUND_JOB',
] as const;

const NON_MEANINGFUL = new Set<string>(NON_MEANINGFUL_EVENT_KINDS);

export function normalizeActivityEventKind(kind: string): string {
  return kind.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

export function isMeaningfulUsageEventKind(kind: string): boolean {
  const k = normalizeActivityEventKind(kind);
  if (!k) return false;
  if (NON_MEANINGFUL.has(k)) return false;
  for (const banned of NON_MEANINGFUL) {
    if (k.includes(banned)) return false;
  }
  return true;
}

export interface ActivitySignalDto {
  schema: typeof ACTIVITY_SIGNAL_SCHEMA;
  orgRef: string;
  productKey: string | null;
  lastSuccessfulAuthAt: string | null;
  lastInteractiveSessionAt: string | null;
  lastMeaningfulUsageAt: string | null;
  source: ActivitySignalSource;
  freshness: ActivitySignalFreshness;
  coverage: ActivitySignalCoverage;
  detail: string;
  eventKinds: string[];
  /** Present when a verified workforce membership was attributed (id only; no PHI). */
  workforceMembershipId: string | null;
}

export function classifyActivityCoverage(input: {
  sourceAvailable: boolean;
  lastSuccessfulAuthAt: string | null;
  lastInteractiveSessionAt: string | null;
  lastMeaningfulUsageAt: string | null;
}): ActivitySignalCoverage {
  if (!input.sourceAvailable) return 'UNKNOWN';
  const sawAuth = !!(input.lastSuccessfulAuthAt || input.lastInteractiveSessionAt);
  const sawUsage = !!input.lastMeaningfulUsageAt;
  if (!sawAuth) return 'NEVER_OBSERVED';
  if (!sawUsage) return 'NEVER_USED';
  return 'UNKNOWN';
}

/** Synthetic org refs only until FA-18 production activation. */
export function isSyntheticOrgRef(orgRef: string): boolean {
  const r = orgRef.trim().toLowerCase();
  return r.startsWith('synth-') || r.startsWith('synthetic:') || r.startsWith('synthetic-') || r.startsWith('fixture-');
}

export const ACTIVITY_BATCH_MAX = 50;

export function buildActivitySignal(row: {
  orgRef: string;
  productKey: string | null;
  lastSuccessfulAuthAt: string | null;
  lastInteractiveSessionAt: string | null;
  lastMeaningfulUsageAt: string | null;
  source: ActivitySignalSource;
  freshness: ActivitySignalFreshness;
  detail: string;
  eventKinds: string[];
  workforceMembershipId?: string | null;
}): ActivitySignalDto {
  return {
    schema: ACTIVITY_SIGNAL_SCHEMA,
    orgRef: row.orgRef,
    productKey: row.productKey,
    lastSuccessfulAuthAt: row.lastSuccessfulAuthAt,
    lastInteractiveSessionAt: row.lastInteractiveSessionAt,
    lastMeaningfulUsageAt: row.lastMeaningfulUsageAt,
    source: row.source,
    freshness: row.freshness,
    coverage: classifyActivityCoverage({
      sourceAvailable: true,
      lastSuccessfulAuthAt: row.lastSuccessfulAuthAt,
      lastInteractiveSessionAt: row.lastInteractiveSessionAt,
      lastMeaningfulUsageAt: row.lastMeaningfulUsageAt,
    }),
    detail: row.detail,
    eventKinds: [...row.eventKinds],
    workforceMembershipId: row.workforceMembershipId ?? null,
  };
}
