/**
 * Durable recovery drill evidence + infra console attestation stores (FINAL-SEC-01).
 * Process-local lastDrillAt is not authoritative — prefer SQL / port implementations.
 */
import type { SqlExecutor } from '../persistence/sql.js';
import {
  mintInfraAttestationDigest,
  newDrillEvidenceId,
  newInfraAttestationId,
  verifyInfraAttestationDigest,
  type InfraConsoleAttestationRecord,
  type RecoveryDrillEvidenceRecord,
} from './evidence.js';
import type { RecoveryAuthenticatorKind } from './types.js';

export const IDP_RECOVERY_EVIDENCE_DDL = `
CREATE TABLE IF NOT EXISTS idp_recovery_drill_evidence (
  drill_id text PRIMARY KEY,
  at timestamptz NOT NULL,
  environment text NOT NULL,
  market text NOT NULL,
  population text NOT NULL,
  provider_mode text NOT NULL,
  config_version text,
  config_digest text,
  principal_sub text NOT NULL,
  authenticator text,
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
}

export interface RecoveryDrillStore {
  record(evidence: RecoveryDrillEvidenceRecord): Promise<void>;
  latestSuccessful(opts: {
    environment: string;
    market?: string;
    population?: string;
  }): Promise<RecoveryDrillEvidenceRecord | null>;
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
  return {
    drillId: String(r.drill_id ?? r.drillId),
    at: r.at instanceof Date ? r.at.toISOString() : String(r.at),
    environment: String(r.environment),
    market: String(r.market),
    population: String(r.population),
    providerMode: String(r.provider_mode ?? r.providerMode),
    configVersion: r.config_version == null && r.configVersion == null ? null : String(r.config_version ?? r.configVersion),
    configDigest: r.config_digest == null && r.configDigest == null ? null : String(r.config_digest ?? r.configDigest),
    principalSub: String(r.principal_sub ?? r.principalSub),
    authenticator: (r.authenticator as RecoveryAuthenticatorKind | null) ?? null,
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
  }): Promise<RecoveryDrillEvidenceRecord | null> {
    const hits = this.rows
      .filter(
        (r) =>
          r.result === 'pass' &&
          r.environment === opts.environment &&
          (opts.market == null || r.market === opts.market) &&
          (opts.population == null || r.population === opts.population),
      )
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return hits[0] ?? null;
  }
}

export class PassportDbRecoveryDrillStore implements RecoveryDrillStore {
  constructor(private readonly db: SqlExecutor) {}

  async record(evidence: RecoveryDrillEvidenceRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO idp_recovery_drill_evidence (
         drill_id, at, environment, market, population, provider_mode, config_version, config_digest,
         principal_sub, authenticator, steps, result, audit_ref, isolated_env, synthetic_only, live_cutover_claimed
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,true,false)`,
      [
        evidence.drillId,
        evidence.at,
        evidence.environment,
        evidence.market,
        evidence.population,
        evidence.providerMode,
        evidence.configVersion,
        evidence.configDigest,
        evidence.principalSub,
        evidence.authenticator,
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
    sql += ` ORDER BY at DESC LIMIT 1`;
    const r = await this.db.query(sql, params);
    const row = r.rows[0] as Record<string, unknown> | undefined;
    return row ? rowToDrill(row) : null;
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
  drillId?: string;
}): RecoveryDrillEvidenceRecord {
  return {
    drillId: partial.drillId ?? newDrillEvidenceId(),
    at: partial.at ?? new Date().toISOString(),
    environment: partial.environment,
    market: partial.market,
    population: partial.population,
    providerMode: partial.providerMode,
    configVersion: partial.configVersion,
    configDigest: partial.configDigest,
    principalSub: partial.principalSub,
    authenticator: partial.authenticator,
    steps: [...partial.steps],
    result: partial.result,
    auditRef: partial.auditRef,
    isolatedEnv: partial.isolatedEnv,
    syntheticOnly: true,
    liveCutoverClaimed: false,
  };
}
