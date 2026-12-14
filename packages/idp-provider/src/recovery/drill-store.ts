/**
 * Durable recovery drill evidence + infra console attestation stores (FINAL-SEC-01 / R9-03).
 * Process-local lastDrillAt and unqualified config timestamps are not authoritative.
 */
import type { SqlExecutor } from '../persistence/sql.js';
import {
  isDrillEvidenceValidForReadiness,
  mintInfraAttestationDigest,
  newDrillEvidenceId,
  newInfraAttestationId,
  verifyInfraAttestationDigest,
  type DrillEvidenceBindingContext,
  type InfraConsoleAttestationRecord,
  type RecoveryDrillEvidenceRecord,
} from './evidence.js';
import type { RecoveryAuthenticatorKind } from './types.js';

export const IDP_RECOVERY_EVIDENCE_DDL = `
CREATE TABLE IF NOT EXISTS idp_recovery_drill_evidence (
  drill_id text PRIMARY KEY,
  at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  environment text NOT NULL,
  market text NOT NULL,
  population text NOT NULL,
  provider_mode text NOT NULL,
  transition_from text,
  transition_to text,
  config_version text,
  config_digest text,
  policy_version text,
  principal_sub text NOT NULL,
  authenticator text,
  auth_method text,
  steps jsonb NOT NULL DEFAULT '[]',
  result text NOT NULL CHECK (result IN ('pass', 'fail')),
  audit_ref text NOT NULL,
  isolated_env boolean NOT NULL DEFAULT true,
  synthetic_only boolean NOT NULL DEFAULT true CHECK (synthetic_only = true),
  live_cutover_claimed boolean NOT NULL DEFAULT false CHECK (live_cutover_claimed = false),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idp_recovery_drill_evidence_env_at
  ON idp_recovery_drill_evidence (environment, at DESC);
CREATE INDEX IF NOT EXISTS idp_recovery_drill_evidence_principal
  ON idp_recovery_drill_evidence (principal_sub, at DESC);
CREATE INDEX IF NOT EXISTS idp_recovery_drill_evidence_binding
  ON idp_recovery_drill_evidence (environment, market, population, provider_mode, config_digest);

CREATE TABLE IF NOT EXISTS idp_recovery_infra_attestations (
  id text PRIMARY KEY,
  principal_sub text NOT NULL,
  environment text NOT NULL,
  scope_kind text NOT NULL,
  scope_key text NOT NULL,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idp_recovery_infra_attestations_principal
  ON idp_recovery_infra_attestations (principal_sub, expires_at DESC);
`.trim();

export async function ensureIdpRecoveryEvidenceSchema(db: SqlExecutor): Promise<void> {
  await db.query(IDP_RECOVERY_EVIDENCE_DDL);
  // Additive column upgrades for DBs created before R9-03 (IF NOT EXISTS via exception-safe attempts).
  for (const stmt of [
    `ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS expires_at timestamptz`,
    `ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS transition_from text`,
    `ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS transition_to text`,
    `ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS policy_version text`,
    `ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS auth_method text`,
  ]) {
    try {
      await db.query(stmt);
    } catch {
      /* MemorySqlExecutor / older PG without IF NOT EXISTS — ignore */
    }
  }
}

export interface RecoveryDrillStore {
  record(evidence: RecoveryDrillEvidenceRecord): Promise<void>;
  latestSuccessful(opts: {
    environment: string;
    market?: string;
    population?: string;
    providerMode?: string;
    configDigest?: string | null;
    policyVersion?: string | null;
  }): Promise<RecoveryDrillEvidenceRecord | null>;
  /** Latest successful drill that still binds to the current security context. */
  latestValidForReadiness(ctx: DrillEvidenceBindingContext): Promise<RecoveryDrillEvidenceRecord | null>;
}

export interface InfraAttestationStore {
  mint(input: {
    principalSub: string;
    environment: string;
    scopeKind: string;
    scopeKey: string;
    ttlSeconds: number;
    secret: string;
    now?: Date;
  }): Promise<{ id: string; expiresAt: string }>;
  /** Single-use consume: verifies digest, expiry, principal/env/scope binding. */
  consume(input: {
    id: string;
    principalSub: string;
    environment: string;
    scopeKind: string;
    scopeKey: string;
    secret: string;
    now?: Date;
  }): Promise<{ ok: true } | { ok: false; code: string }>;
}

function rowToDrill(r: Record<string, unknown>): RecoveryDrillEvidenceRecord {
  const at = r.at instanceof Date ? r.at.toISOString() : String(r.at);
  const expiresRaw = r.expires_at ?? r.expiresAt;
  const expiresAt =
    expiresRaw == null
      ? new Date(Date.parse(at) + 30 * 24 * 3600 * 1000).toISOString()
      : expiresRaw instanceof Date
        ? expiresRaw.toISOString()
        : String(expiresRaw);
  return {
    drillId: String(r.drill_id ?? r.drillId),
    at,
    expiresAt,
    environment: String(r.environment),
    market: String(r.market),
    population: String(r.population),
    providerMode: String(r.provider_mode ?? r.providerMode),
    transitionFrom:
      r.transition_from == null && r.transitionFrom == null ? null : String(r.transition_from ?? r.transitionFrom),
    transitionTo: r.transition_to == null && r.transitionTo == null ? null : String(r.transition_to ?? r.transitionTo),
    configVersion: r.config_version == null && r.configVersion == null ? null : String(r.config_version ?? r.configVersion),
    configDigest: r.config_digest == null && r.configDigest == null ? null : String(r.config_digest ?? r.configDigest),
    policyVersion: r.policy_version == null && r.policyVersion == null ? null : String(r.policy_version ?? r.policyVersion),
    principalSub: String(r.principal_sub ?? r.principalSub),
    authenticator: (r.authenticator as RecoveryAuthenticatorKind | null) ?? null,
    authMethod: r.auth_method == null && r.authMethod == null ? null : String(r.auth_method ?? r.authMethod),
    steps: Array.isArray(r.steps) ? (r.steps as string[]) : typeof r.steps === 'string' ? (JSON.parse(r.steps) as string[]) : [],
    result: r.result === 'pass' ? 'pass' : 'fail',
    auditRef: String(r.audit_ref ?? r.auditRef),
    isolatedEnv: r.isolated_env !== false && r.isolatedEnv !== false,
    syntheticOnly: true,
    liveCutoverClaimed: false,
  };
}

/** In-memory store for package unit tests. */
export class MemoryRecoveryDrillStore implements RecoveryDrillStore {
  readonly rows: RecoveryDrillEvidenceRecord[] = [];

  async record(evidence: RecoveryDrillEvidenceRecord): Promise<void> {
    this.rows.push(evidence);
  }

  async latestSuccessful(opts: {
    environment: string;
    market?: string;
    population?: string;
    providerMode?: string;
    configDigest?: string | null;
    policyVersion?: string | null;
  }): Promise<RecoveryDrillEvidenceRecord | null> {
    const hits = this.rows
      .filter(
        (r) =>
          r.result === 'pass' &&
          r.environment === opts.environment &&
          (opts.market == null || r.market === opts.market) &&
          (opts.population == null || r.population === opts.population) &&
          (opts.providerMode == null || r.providerMode === opts.providerMode) &&
          (opts.configDigest == null || r.configDigest === opts.configDigest) &&
          (opts.policyVersion == null || r.policyVersion === opts.policyVersion),
      )
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return hits[0] ?? null;
  }

  async latestValidForReadiness(ctx: DrillEvidenceBindingContext): Promise<RecoveryDrillEvidenceRecord | null> {
    const candidates = this.rows
      .filter((r) => r.result === 'pass' && r.environment === ctx.environment)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    for (const c of candidates) {
      if (isDrillEvidenceValidForReadiness(c, ctx)) return c;
    }
    return null;
  }
}

export class PassportDbRecoveryDrillStore implements RecoveryDrillStore {
  constructor(private readonly db: SqlExecutor) {}

  async record(evidence: RecoveryDrillEvidenceRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO idp_recovery_drill_evidence (
         drill_id, at, expires_at, environment, market, population, provider_mode,
         transition_from, transition_to, config_version, config_digest, policy_version,
         principal_sub, authenticator, auth_method, steps, result, audit_ref, isolated_env, synthetic_only, live_cutover_claimed
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,true,false)`,
      [
        evidence.drillId,
        evidence.at,
        evidence.expiresAt,
        evidence.environment,
        evidence.market,
        evidence.population,
        evidence.providerMode,
        evidence.transitionFrom,
        evidence.transitionTo,
        evidence.configVersion,
        evidence.configDigest,
        evidence.policyVersion,
        evidence.principalSub,
        evidence.authenticator,
        evidence.authMethod,
        JSON.stringify(evidence.steps),
        evidence.result,
        evidence.auditRef,
        evidence.isolatedEnv,
      ],
    );
  }

  async latestSuccessful(opts: {
    environment: string;
    market?: string;
    population?: string;
    providerMode?: string;
    configDigest?: string | null;
    policyVersion?: string | null;
  }): Promise<RecoveryDrillEvidenceRecord | null> {
    const params: unknown[] = [opts.environment];
    let sql = `SELECT * FROM idp_recovery_drill_evidence WHERE environment=$1 AND result='pass'`;
    if (opts.market != null) {
      params.push(opts.market);
      sql += ` AND market=$${params.length}`;
    }
    if (opts.population != null) {
      params.push(opts.population);
      sql += ` AND population=$${params.length}`;
    }
    if (opts.providerMode != null) {
      params.push(opts.providerMode);
      sql += ` AND provider_mode=$${params.length}`;
    }
    if (opts.configDigest != null) {
      params.push(opts.configDigest);
      sql += ` AND config_digest=$${params.length}`;
    }
    if (opts.policyVersion != null) {
      params.push(opts.policyVersion);
      sql += ` AND policy_version=$${params.length}`;
    }
    sql += ` ORDER BY at DESC LIMIT 1`;
    const r = await this.db.query(sql, params);
    const row = r.rows[0] as Record<string, unknown> | undefined;
    return row ? rowToDrill(row) : null;
  }

  async latestValidForReadiness(ctx: DrillEvidenceBindingContext): Promise<RecoveryDrillEvidenceRecord | null> {
    const latest = await this.latestSuccessful({
      environment: ctx.environment,
      market: ctx.market,
      population: ctx.population,
      providerMode: ctx.providerMode,
      configDigest: ctx.configDigest,
      policyVersion: ctx.policyVersion,
    });
    if (isDrillEvidenceValidForReadiness(latest, ctx)) return latest;
    // Fall back to scanning recent rows when digest/policy filters are null on either side.
    const loose = await this.latestSuccessful({
      environment: ctx.environment,
      market: ctx.market,
      population: ctx.population,
    });
    return isDrillEvidenceValidForReadiness(loose, ctx) ? loose : null;
  }
}

/** In-memory infra attestation store (unit tests). */
export class MemoryInfraAttestationStore implements InfraAttestationStore {
  readonly rows = new Map<string, InfraConsoleAttestationRecord>();

  async mint(input: {
    principalSub: string;
    environment: string;
    scopeKind: string;
    scopeKey: string;
    ttlSeconds: number;
    secret: string;
    now?: Date;
  }): Promise<{ id: string; expiresAt: string }> {
    const now = input.now ?? new Date();
    const id = newInfraAttestationId();
    const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000).toISOString();
    const digest = mintInfraAttestationDigest({
      id,
      principalSub: input.principalSub,
      environment: input.environment,
      scopeKind: input.scopeKind,
      scopeKey: input.scopeKey,
      expiresAt,
      secret: input.secret,
    });
    this.rows.set(id, {
      id,
      principalSub: input.principalSub,
      environment: input.environment,
      scopeKind: input.scopeKind,
      scopeKey: input.scopeKey,
      issuedAt: now.toISOString(),
      expiresAt,
      consumedAt: null,
      digest,
    });
    return { id, expiresAt };
  }

  async consume(input: {
    id: string;
    principalSub: string;
    environment: string;
    scopeKind: string;
    scopeKey: string;
    secret: string;
    now?: Date;
  }): Promise<{ ok: true } | { ok: false; code: string }> {
    const now = input.now ?? new Date();
    const row = this.rows.get(input.id);
    if (!row) return { ok: false, code: 'INFRA_ATTESTATION_UNKNOWN' };
    if (row.consumedAt) return { ok: false, code: 'INFRA_ATTESTATION_CONSUMED' };
    if (Date.parse(row.expiresAt) <= now.getTime()) return { ok: false, code: 'INFRA_ATTESTATION_EXPIRED' };
    if (
      row.principalSub !== input.principalSub ||
      row.environment !== input.environment ||
      row.scopeKind !== input.scopeKind ||
      row.scopeKey !== input.scopeKey
    ) {
      return { ok: false, code: 'INFRA_ATTESTATION_SCOPE_MISMATCH' };
    }
    if (!verifyInfraAttestationDigest(row, input.secret)) {
      return { ok: false, code: 'INFRA_ATTESTATION_DIGEST_INVALID' };
    }
    row.consumedAt = now.toISOString();
    return { ok: true };
  }
}

export class PassportDbInfraAttestationStore implements InfraAttestationStore {
  constructor(private readonly db: SqlExecutor) {}

  async mint(input: {
    principalSub: string;
    environment: string;
    scopeKind: string;
    scopeKey: string;
    ttlSeconds: number;
    secret: string;
    now?: Date;
  }): Promise<{ id: string; expiresAt: string }> {
    const now = input.now ?? new Date();
    const id = newInfraAttestationId();
    const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000).toISOString();
    const digest = mintInfraAttestationDigest({
      id,
      principalSub: input.principalSub,
      environment: input.environment,
      scopeKind: input.scopeKind,
      scopeKey: input.scopeKey,
      expiresAt,
      secret: input.secret,
    });
    await this.db.query(
      `INSERT INTO idp_recovery_infra_attestations
         (id, principal_sub, environment, scope_kind, scope_key, issued_at, expires_at, digest)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, input.principalSub, input.environment, input.scopeKind, input.scopeKey, now.toISOString(), expiresAt, digest],
    );
    return { id, expiresAt };
  }

  async consume(input: {
    id: string;
    principalSub: string;
    environment: string;
    scopeKind: string;
    scopeKey: string;
    secret: string;
    now?: Date;
  }): Promise<{ ok: true } | { ok: false; code: string }> {
    const now = input.now ?? new Date();
    const r = await this.db.query(
      `SELECT * FROM idp_recovery_infra_attestations WHERE id=$1`,
      [input.id],
    );
    const row = r.rows[0] as
      | {
          id: string;
          principal_sub: string;
          environment: string;
          scope_kind: string;
          scope_key: string;
          expires_at: Date;
          consumed_at: Date | null;
          digest: string;
        }
      | undefined;
    if (!row) return { ok: false, code: 'INFRA_ATTESTATION_UNKNOWN' };
    if (row.consumed_at) return { ok: false, code: 'INFRA_ATTESTATION_CONSUMED' };
    if (row.expires_at.getTime() <= now.getTime()) return { ok: false, code: 'INFRA_ATTESTATION_EXPIRED' };
    if (
      row.principal_sub !== input.principalSub ||
      row.environment !== input.environment ||
      row.scope_kind !== input.scopeKind ||
      row.scope_key !== input.scopeKey
    ) {
      return { ok: false, code: 'INFRA_ATTESTATION_SCOPE_MISMATCH' };
    }
    const rec = {
      id: row.id,
      principalSub: row.principal_sub,
      environment: row.environment,
      scopeKind: row.scope_kind,
      scopeKey: row.scope_key,
      expiresAt: row.expires_at.toISOString(),
      digest: row.digest,
    };
    if (!verifyInfraAttestationDigest(rec, input.secret)) {
      return { ok: false, code: 'INFRA_ATTESTATION_DIGEST_INVALID' };
    }
    // Atomic single-use: only one concurrent consumer wins.
    const upd = await this.db.query(
      `UPDATE idp_recovery_infra_attestations SET consumed_at=$2
        WHERE id=$1 AND consumed_at IS NULL AND expires_at > $2::timestamptz
          AND principal_sub=$3 AND environment=$4 AND scope_kind=$5 AND scope_key=$6`,
      [input.id, now.toISOString(), input.principalSub, input.environment, input.scopeKind, input.scopeKey],
    );
    if ((upd.rowCount ?? 0) === 0) return { ok: false, code: 'INFRA_ATTESTATION_CONSUMED' };
    return { ok: true };
  }
}

export function createDrillEvidenceRecord(partial: {
  environment: string;
  market: string;
  population: string;
  providerMode: string;
  configVersion: string | null;
  configDigest: string | null;
  principalSub: string;
  authenticator: RecoveryAuthenticatorKind | null;
  steps: readonly string[];
  result: 'pass' | 'fail';
  auditRef: string;
  isolatedEnv: boolean;
  at?: string;
  expiresAt?: string;
  drillId?: string;
  transitionFrom?: string | null;
  transitionTo?: string | null;
  policyVersion?: string | null;
  authMethod?: string | null;
  /** Max drill age in days used to compute expiresAt when omitted (default 30). */
  maxDrillAgeDays?: number;
}): RecoveryDrillEvidenceRecord {
  const at = partial.at ?? new Date().toISOString();
  const maxDays = partial.maxDrillAgeDays ?? 30;
  const expiresAt =
    partial.expiresAt ?? new Date(Date.parse(at) + maxDays * 24 * 3600 * 1000).toISOString();
  return {
    drillId: partial.drillId ?? newDrillEvidenceId(),
    at,
    expiresAt,
    environment: partial.environment,
    market: partial.market,
    population: partial.population,
    providerMode: partial.providerMode,
    transitionFrom: partial.transitionFrom ?? null,
    transitionTo: partial.transitionTo ?? null,
    configVersion: partial.configVersion,
    configDigest: partial.configDigest,
    policyVersion: partial.policyVersion ?? null,
    principalSub: partial.principalSub,
    authenticator: partial.authenticator,
    authMethod: partial.authMethod ?? (partial.authenticator ? String(partial.authenticator) : null),
    steps: [...partial.steps],
    result: partial.result,
    auditRef: partial.auditRef,
    isolatedEnv: partial.isolatedEnv,
    syntheticOnly: true,
    liveCutoverClaimed: false,
  };
}
