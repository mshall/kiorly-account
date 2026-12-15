/**
 * R11-04 — durable org-scoped activity aggregates (privacy-minimized).
 *
 * One row per (org_ref, product_key). Timestamps only advance (never invent past).
 * Capture requires an explicit org context — never fans out to every membership.
 */
import type { Pool } from '../db.js';
import type { ActivityCaptureKind } from './contract.js';

export const ORG_ACTIVITY_SIGNALS_DDL = `
  CREATE TABLE IF NOT EXISTS org_activity_signals (
    org_ref text NOT NULL,
    product_key text NOT NULL DEFAULT '',
    last_successful_auth_at timestamptz,
    last_interactive_session_at timestamptz,
    last_meaningful_usage_at timestamptz,
    last_event_kinds jsonb NOT NULL DEFAULT '[]',
    workforce_membership_id text,
    source text NOT NULL DEFAULT 'PASSPORT_ORG_AUTH',
    synthetic boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (org_ref, product_key)
  );
  CREATE INDEX IF NOT EXISTS org_activity_signals_updated ON org_activity_signals (updated_at DESC);

  CREATE TABLE IF NOT EXISTS org_activity_audit (
    id bigserial PRIMARY KEY,
    org_ref text NOT NULL,
    product_key text NOT NULL DEFAULT '',
    kind text NOT NULL,
    event_kind text,
    occurred_at timestamptz NOT NULL,
    service text,
    synthetic boolean NOT NULL DEFAULT true,
    workforce_membership_id text,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS org_activity_audit_org ON org_activity_audit (org_ref, created_at DESC);

  -- Retention hook: rows older than retention window may be pruned by ops job (synthetic-safe).
  CREATE TABLE IF NOT EXISTS org_activity_retention_meta (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  );
`;

export interface ActivityRow {
  orgRef: string;
  productKey: string;
  lastSuccessfulAuthAt: Date | null;
  lastInteractiveSessionAt: Date | null;
  lastMeaningfulUsageAt: Date | null;
  lastEventKinds: string[];
  workforceMembershipId: string | null;
  source: string;
  synthetic: boolean;
  updatedAt: Date;
}

function productKeyNorm(productKey: string | null | undefined): string {
  return (productKey ?? '').trim().toUpperCase();
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

export class ActivityStore {
  constructor(private readonly pool: Pool) {}

  async ensureSchema(): Promise<void> {
    await this.pool.query(ORG_ACTIVITY_SIGNALS_DDL);
  }

  async capture(input: {
    orgRef: string;
    productKey?: string | null;
    kind: ActivityCaptureKind;
    /** Actual event time — never invented historical backfill by the store. */
    occurredAt: Date;
    eventKind?: string | null;
    workforceMembershipId?: string | null;
    /** Verified membership only; ignored when false/absent. */
    workforceVerified?: boolean;
    service?: string | null;
    synthetic: boolean;
    source?: string;
  }): Promise<ActivityRow> {
    const orgRef = input.orgRef.trim();
    if (!orgRef) throw new Error('org_ref_required');
    const productKey = productKeyNorm(input.productKey);
    const eventKind = (input.eventKind ?? input.kind).trim().toUpperCase() || input.kind;
    const wf =
      input.workforceVerified && input.workforceMembershipId
        ? String(input.workforceMembershipId).trim().slice(0, 128)
        : null;

    const authAt = input.kind === 'SUCCESSFUL_AUTH' ? input.occurredAt : null;
    const sessionAt = input.kind === 'INTERACTIVE_SESSION' ? input.occurredAt : null;
    const usageAt = input.kind === 'MEANINGFUL_USAGE' ? input.occurredAt : null;

    await this.pool.query(
      `INSERT INTO org_activity_signals (
         org_ref, product_key,
         last_successful_auth_at, last_interactive_session_at, last_meaningful_usage_at,
         last_event_kinds, workforce_membership_id, source, synthetic, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,now())
       ON CONFLICT (org_ref, product_key) DO UPDATE SET
         last_successful_auth_at = CASE
           WHEN EXCLUDED.last_successful_auth_at IS NULL THEN org_activity_signals.last_successful_auth_at
           WHEN org_activity_signals.last_successful_auth_at IS NULL THEN EXCLUDED.last_successful_auth_at
           WHEN EXCLUDED.last_successful_auth_at > org_activity_signals.last_successful_auth_at THEN EXCLUDED.last_successful_auth_at
           ELSE org_activity_signals.last_successful_auth_at END,
         last_interactive_session_at = CASE
           WHEN EXCLUDED.last_interactive_session_at IS NULL THEN org_activity_signals.last_interactive_session_at
           WHEN org_activity_signals.last_interactive_session_at IS NULL THEN EXCLUDED.last_interactive_session_at
           WHEN EXCLUDED.last_interactive_session_at > org_activity_signals.last_interactive_session_at THEN EXCLUDED.last_interactive_session_at
           ELSE org_activity_signals.last_interactive_session_at END,
         last_meaningful_usage_at = CASE
           WHEN EXCLUDED.last_meaningful_usage_at IS NULL THEN org_activity_signals.last_meaningful_usage_at
           WHEN org_activity_signals.last_meaningful_usage_at IS NULL THEN EXCLUDED.last_meaningful_usage_at
           WHEN EXCLUDED.last_meaningful_usage_at > org_activity_signals.last_meaningful_usage_at THEN EXCLUDED.last_meaningful_usage_at
           ELSE org_activity_signals.last_meaningful_usage_at END,
         last_event_kinds = (
           SELECT jsonb_agg(DISTINCT x) FROM (
             SELECT jsonb_array_elements_text(org_activity_signals.last_event_kinds) AS x
             UNION SELECT $10
           ) s
         ),
         workforce_membership_id = COALESCE(EXCLUDED.workforce_membership_id, org_activity_signals.workforce_membership_id),
         source = EXCLUDED.source,
         synthetic = org_activity_signals.synthetic AND EXCLUDED.synthetic,
         updated_at = now()`,
      [
        orgRef,
        productKey,
        authAt,
        sessionAt,
        usageAt,
        JSON.stringify([eventKind]),
        wf,
        input.source ??
          (input.kind === 'INTERACTIVE_SESSION' ? 'PASSPORT_INTERACTIVE_SESSION' : 'PASSPORT_ORG_AUTH'),
        input.synthetic,
        eventKind,
      ],
    );

    await this.pool.query(
      `INSERT INTO org_activity_audit
         (org_ref, product_key, kind, event_kind, occurred_at, service, synthetic, workforce_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        orgRef,
        productKey,
        input.kind,
        eventKind,
        input.occurredAt,
        input.service ?? null,
        input.synthetic,
        wf,
      ],
    );

    const row = await this.get(orgRef, productKey);
    if (!row) throw new Error('capture_readback_failed');
    return row;
  }

  async get(orgRef: string, productKey?: string | null): Promise<ActivityRow | null> {
    const pk = productKeyNorm(productKey);
    const r = await this.pool.query(
      `SELECT org_ref, product_key, last_successful_auth_at, last_interactive_session_at,
              last_meaningful_usage_at, last_event_kinds, workforce_membership_id, source, synthetic, updated_at
         FROM org_activity_signals WHERE org_ref=$1 AND product_key=$2`,
      [orgRef.trim(), pk],
    );
    const row = r.rows[0];
    return row ? this.map(row) : null;
  }

  /**
   * Batch read. When productKey is provided, only that product dimension.
   * When omitted, returns the latest-updated row per org (any product) plus exact product='' rollups preferred.
   */
  async batchGet(orgRefs: string[], productKey?: string | null): Promise<ActivityRow[]> {
    const refs = [...new Set(orgRefs.map((r) => r.trim()).filter(Boolean))];
    if (!refs.length) return [];
    const pk = productKey == null ? null : productKeyNorm(productKey);
    if (pk !== null) {
      const r = await this.pool.query(
        `SELECT org_ref, product_key, last_successful_auth_at, last_interactive_session_at,
                last_meaningful_usage_at, last_event_kinds, workforce_membership_id, source, synthetic, updated_at
           FROM org_activity_signals WHERE org_ref = ANY($1::text[]) AND product_key=$2`,
        [refs, pk],
      );
      return r.rows.map((row) => this.map(row));
    }
    // Prefer empty product_key rollup; else most recently updated product row per org.
    const r = await this.pool.query(
      `SELECT DISTINCT ON (org_ref)
              org_ref, product_key, last_successful_auth_at, last_interactive_session_at,
              last_meaningful_usage_at, last_event_kinds, workforce_membership_id, source, synthetic, updated_at
         FROM org_activity_signals
        WHERE org_ref = ANY($1::text[])
        ORDER BY org_ref,
                 CASE WHEN product_key = '' THEN 0 ELSE 1 END,
                 updated_at DESC`,
      [refs],
    );
    return r.rows.map((row) => this.map(row));
  }

  /** Retention hook: delete audit older than retentionDays (default 90). Signals kept. */
  async pruneAudit(retentionDays = 90): Promise<number> {
    const r = await this.pool.query(
      `DELETE FROM org_activity_audit WHERE created_at < now() - ($1::text || ' days')::interval`,
      [String(retentionDays)],
    );
    await this.pool.query(
      `INSERT INTO org_activity_retention_meta (key, value, updated_at) VALUES ('last_prune_at', $1, now())
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
      [new Date().toISOString()],
    );
    return r.rowCount ?? 0;
  }

  private map(row: Record<string, unknown>): ActivityRow {
    const kinds = row.last_event_kinds;
    return {
      orgRef: String(row.org_ref),
      productKey: String(row.product_key ?? ''),
      lastSuccessfulAuthAt: (row.last_successful_auth_at as Date | null) ?? null,
      lastInteractiveSessionAt: (row.last_interactive_session_at as Date | null) ?? null,
      lastMeaningfulUsageAt: (row.last_meaningful_usage_at as Date | null) ?? null,
      lastEventKinds: Array.isArray(kinds) ? kinds.map(String) : [],
      workforceMembershipId: row.workforce_membership_id ? String(row.workforce_membership_id) : null,
      source: String(row.source ?? 'PASSPORT_ORG_AUTH'),
      synthetic: Boolean(row.synthetic),
      updatedAt: (row.updated_at as Date) ?? new Date(),
    };
  }

  /** Test helper */
  static iso = iso;
}
