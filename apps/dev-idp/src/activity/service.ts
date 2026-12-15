/**
 * R11-04 — Activity capture + signed batch read business logic.
 */
import type { Audit } from '../audit.js';
import {
  ACTIVITY_API_VERSION,
  ACTIVITY_BATCH_MAX,
  ACTIVITY_SIGNAL_SCHEMA,
  buildActivitySignal,
  isMeaningfulUsageEventKind,
  isSyntheticOrgRef,
  type ActivityCaptureKind,
  type ActivitySignalDto,
  type ActivitySignalSource,
} from './contract.js';
import type { ActivityStore } from './store.js';

export class ActivityServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ActivityServiceError';
  }
}

export interface ActivityCaptureInput {
  orgRef: string;
  productKey?: string | null;
  kind: ActivityCaptureKind;
  /** ISO timestamp of the actual event. Required — never invented by the service. */
  occurredAt: string;
  eventKind?: string | null;
  workforceMembershipId?: string | null;
  workforceVerified?: boolean;
  service?: string | null;
}

export interface ActivityBatchQuery {
  orgRefs: string[];
  productKey?: string | null;
  /** When false (default until FA-18 cutover), only synthetic org refs are returned as AVAILABLE. */
  liveCutover?: boolean;
}

export class ActivityService {
  constructor(
    private readonly store: ActivityStore,
    private readonly audit: Audit,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async capture(input: ActivityCaptureInput): Promise<ActivitySignalDto> {
    const orgRef = String(input.orgRef ?? '').trim();
    if (!orgRef) throw new ActivityServiceError(400, 'ORG_REF_REQUIRED');
    if (!isSyntheticOrgRef(orgRef) && process.env.PASSPORT_ACTIVITY_LIVE_CUTOVER !== 'true') {
      // Production customer capture remains FA-18 gated; synthetic identities only until then.
      throw new ActivityServiceError(403, 'BLOCKED_FOUNDER_FA18_SYNTHETIC_ONLY');
    }

    const kind = input.kind;
    if (kind !== 'SUCCESSFUL_AUTH' && kind !== 'INTERACTIVE_SESSION' && kind !== 'MEANINGFUL_USAGE') {
      throw new ActivityServiceError(400, 'KIND_INVALID');
    }

    if (kind === 'MEANINGFUL_USAGE') {
      const ek = input.eventKind ?? kind;
      if (!isMeaningfulUsageEventKind(ek)) {
        throw new ActivityServiceError(400, 'EVENT_KIND_NOT_MEANINGFUL', 'Excluded infra/M2M/refresh/health kinds');
      }
    }

    const occurredAt = parseOccurredAt(input.occurredAt, this.now());
    const productKey = input.productKey?.trim() ? input.productKey.trim().toUpperCase() : null;
    const synthetic = isSyntheticOrgRef(orgRef);

    const row = await this.store.capture({
      orgRef,
      productKey,
      kind,
      occurredAt,
      eventKind: input.eventKind,
      workforceMembershipId: input.workforceMembershipId,
      workforceVerified: input.workforceVerified === true,
      service: input.service,
      synthetic,
      source:
        kind === 'INTERACTIVE_SESSION'
          ? 'PASSPORT_INTERACTIVE_SESSION'
          : synthetic
            ? 'SYNTHETIC_FIXTURE'
            : 'PASSPORT_ORG_AUTH',
    });

    await this.audit.record('activity.captured', null, {
      org: orgRef.slice(0, 64),
      product: productKey,
      kind,
      synthetic,
      // No PHI — membership id only when verified.
      workforce: row.workforceMembershipId ? 'verified' : null,
    });

    return this.toDto(row, 'LIVE');
  }

  /**
   * Capture from Passport-local interactive events (workspace.selected).
   * Only records the actual org/product context — never every membership.
   */
  async captureInteractiveContext(input: {
    orgRef: string;
    productKey?: string | null;
    occurredAt?: Date;
    kind?: ActivityCaptureKind;
    eventKind?: string;
  }): Promise<void> {
    const orgRef = input.orgRef.trim();
    if (!orgRef) return;
    // Local hooks only write synthetic orgs until FA-18; production orgs wait for governed cutover.
    if (!isSyntheticOrgRef(orgRef) && process.env.PASSPORT_ACTIVITY_LIVE_CUTOVER !== 'true') return;
    try {
      await this.store.capture({
        orgRef,
        productKey: input.productKey,
        kind: input.kind ?? 'INTERACTIVE_SESSION',
        occurredAt: input.occurredAt ?? this.now(),
        eventKind: input.eventKind ?? 'WORKSPACE_SELECTED',
        synthetic: isSyntheticOrgRef(orgRef),
        source: 'PASSPORT_INTERACTIVE_SESSION',
      });
    } catch {
      /* never break login path */
    }
  }

  async batchRead(query: ActivityBatchQuery): Promise<{
    schema: typeof ACTIVITY_SIGNAL_SCHEMA;
    apiVersion: typeof ACTIVITY_API_VERSION;
    signals: ActivitySignalDto[];
    missing: string[];
    evidence: 'BUILT' | 'FIXTURE_TESTED';
  }> {
    const orgRefs = [...new Set((query.orgRefs ?? []).map((r) => String(r).trim()).filter(Boolean))];
    if (!orgRefs.length) throw new ActivityServiceError(400, 'ORG_REFS_REQUIRED');
    if (orgRefs.length > ACTIVITY_BATCH_MAX) {
      throw new ActivityServiceError(400, 'BATCH_TOO_LARGE', `Max ${ACTIVITY_BATCH_MAX} orgRefs`);
    }

    const liveCutover =
      query.liveCutover === true || process.env.PASSPORT_ACTIVITY_LIVE_CUTOVER === 'true';

    const allowed = liveCutover ? orgRefs : orgRefs.filter(isSyntheticOrgRef);
    const blocked = liveCutover ? [] : orgRefs.filter((r) => !isSyntheticOrgRef(r));

    const rows = allowed.length ? await this.store.batchGet(allowed, query.productKey) : [];
    const byOrg = new Map(rows.map((r) => [r.orgRef, r]));

    const signals: ActivitySignalDto[] = [];
    /** Orgs not returned as AVAILABLE (FA-18 blocked, or explicit). Never invent zeros for these. */
    const missing: string[] = [...blocked];

    for (const orgRef of allowed) {
      const row = byOrg.get(orgRef);
      if (!row) {
        // SoR queried; no rows — NEVER_OBSERVED coverage with null timestamps (not invented).
        signals.push(
          buildActivitySignal({
            orgRef,
            productKey: query.productKey?.trim() ? query.productKey.trim().toUpperCase() : null,
            lastSuccessfulAuthAt: null,
            lastInteractiveSessionAt: null,
            lastMeaningfulUsageAt: null,
            source: isSyntheticOrgRef(orgRef) ? 'SYNTHETIC_FIXTURE' : 'PASSPORT_ORG_AUTH',
            freshness: 'LIVE',
            detail: 'NEVER_OBSERVED',
            eventKinds: [],
          }),
        );
        continue;
      }
      signals.push(this.toDto(row, 'LIVE'));
    }

    await this.audit.record('activity.batch_read', null, {
      count: orgRefs.length,
      returned: signals.length,
      liveCutover,
    });

    return {
      schema: ACTIVITY_SIGNAL_SCHEMA,
      apiVersion: ACTIVITY_API_VERSION,
      signals,
      missing,
      evidence: 'BUILT',
    };
  }

  private toDto(
    row: NonNullable<Awaited<ReturnType<ActivityStore['get']>>>,
    freshness: 'LIVE' | 'CACHED' | 'STALE',
  ): ActivitySignalDto {
    const source = (row.source as ActivitySignalSource) || 'PASSPORT_ORG_AUTH';
    return buildActivitySignal({
      orgRef: row.orgRef,
      productKey: row.productKey || null,
      lastSuccessfulAuthAt: row.lastSuccessfulAuthAt ? row.lastSuccessfulAuthAt.toISOString() : null,
      lastInteractiveSessionAt: row.lastInteractiveSessionAt
        ? row.lastInteractiveSessionAt.toISOString()
        : null,
      lastMeaningfulUsageAt: row.lastMeaningfulUsageAt ? row.lastMeaningfulUsageAt.toISOString() : null,
      source: row.synthetic && source === 'PASSPORT_ORG_AUTH' ? 'SYNTHETIC_FIXTURE' : source,
      freshness,
      detail: 'OK',
      eventKinds: row.lastEventKinds,
      workforceMembershipId: row.workforceMembershipId,
    });
  }
}

function parseOccurredAt(raw: string, now: Date): Date {
  if (!raw || typeof raw !== 'string') throw new ActivityServiceError(400, 'OCCURRED_AT_REQUIRED');
  const t = Date.parse(raw);
  if (Number.isNaN(t)) throw new ActivityServiceError(400, 'OCCURRED_AT_INVALID');
  // Reject far-future clocks (5 min skew) — do not invent; refuse bad input.
  if (t > now.getTime() + 5 * 60_000) throw new ActivityServiceError(400, 'OCCURRED_AT_FUTURE');
  return new Date(t);
}
