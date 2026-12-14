/**
 * Table-oriented SqlExecutor fake for FIXTURE tests of Passport DB stores.
 */
import type { SqlExecutor, SqlQueryResult } from './sql.js';

type Row = Record<string, unknown>;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v, (_, x) => (x instanceof Date ? x.toISOString() : x))) as T;
}

function norm(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

export class MemorySqlExecutor implements SqlExecutor {
  identities = new Map<string, Row>();
  bindings = new Map<string, Row>();
  lifecycleState = new Map<string, Row>();
  lifecycleEvents: Row[] = [];
  jobs = new Map<string, Row>();
  audit: Row[] = [];
  reenroll = new Map<string, Row>();
  rollbacksById = new Map<string, Row>();
  rollbacksByJob = new Map<string, string>();
  private auditSeq = 0;

  async query<T = Record<string, unknown>>(
    text: string,
    params: readonly unknown[] = [],
  ): Promise<SqlQueryResult<T>> {
    const sql = norm(text);

    if (sql.includes('CREATE TABLE IF NOT EXISTS')) {
      return { rows: [], rowCount: 0 };
    }

    // --- identities ---
    if (sql.startsWith('INSERT INTO idp_canonical_identities')) {
      const sub = String(params[0]);
      if (!this.identities.has(sub)) {
        this.identities.set(sub, {
          sub,
          status: 'active',
          market: params[1] ?? null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      } else if (!sql.includes('ON CONFLICT')) {
        throw new Error('duplicate key idp_canonical_identities');
      }
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('SELECT sub, status, market FROM idp_canonical_identities')) {
      const row = this.identities.get(String(params[0]));
      return { rows: row ? [clone(row) as T] : [], rowCount: row ? 1 : 0 };
    }

    // --- bindings ---
    if (sql.includes('FROM provider_identity_bindings') && sql.includes('issuer = $1 AND provider_subject = $2')) {
      const row = this.bindings.get(`${params[0]}\0${params[1]}`);
      if (sql.includes('SELECT canonical_sub')) {
        return {
          rows: row ? ([{ canonical_sub: row.canonical_sub }] as T[]) : [],
          rowCount: row ? 1 : 0,
        };
      }
    }
    if (sql.startsWith('INSERT INTO provider_identity_bindings')) {
      const key = `${params[0]}\0${params[1]}`;
      this.bindings.set(key, {
        issuer: params[0],
        provider_subject: params[1],
        provider: params[2],
        canonical_sub: params[3],
        status: params[4],
        linked_at: params[5],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM provider_identity_bindings WHERE canonical_sub = $1')) {
      const rows = [...this.bindings.values()].filter((r) => r.canonical_sub === params[0]);
      return { rows: clone(rows) as T[], rowCount: rows.length };
    }

    // --- lifecycle ---
    if (sql.startsWith('INSERT INTO idp_lifecycle_state')) {
      this.lifecycleState.set(`${params[0]}\0${params[1]}`, {
        provider: params[0],
        provider_subject: params[1],
        canonical_sub: params[2],
        status: params[3],
        updated_at: params[4],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO idp_lifecycle_events')) {
      this.lifecycleEvents.push({
        id: params[0],
        canonical_sub: params[1],
        provider: params[2],
        provider_subject: params[3],
        action: params[4],
        previous_status: params[5],
        next_status: params[6],
        detail: typeof params[7] === 'string' ? JSON.parse(params[7] as string) : params[7],
        at: params[8],
      });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM idp_lifecycle_state WHERE provider = $1 AND provider_subject = $2')) {
      const row = this.lifecycleState.get(`${params[0]}\0${params[1]}`);
      return { rows: row ? [clone(row) as T] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes('FROM idp_lifecycle_events WHERE canonical_sub = $1')) {
      const rows = this.lifecycleEvents.filter((e) => e.canonical_sub === params[0]);
      return { rows: clone(rows) as T[], rowCount: rows.length };
    }

    // --- migration jobs ---
    if (sql.startsWith('INSERT INTO idp_migration_jobs')) {
      const row: Row = {
        id: params[0],
        direction: params[1],
        source_provider: params[2],
        target_provider: params[3],
        status: params[4],
        dry_run: params[5],
        allow_real_users: false,
        batch_size: params[6],
        checkpoint: typeof params[7] === 'string' ? JSON.parse(params[7] as string) : params[7],
        progress: typeof params[8] === 'string' ? JSON.parse(params[8] as string) : params[8],
        mapr_approval_id: params[9] ?? null,
        rollback_snapshot_id: params[10] ?? null,
        items: typeof params[11] === 'string' ? JSON.parse(params[11] as string) : params[11],
        created_at: params[12],
        updated_at: params[13],
      };
      this.jobs.set(String(row.id), row);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM idp_migration_jobs WHERE id = $1')) {
      const row = this.jobs.get(String(params[0]));
      return { rows: row ? [clone(row) as T] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes('FROM idp_migration_jobs ORDER BY')) {
      return { rows: clone([...this.jobs.values()]) as T[], rowCount: this.jobs.size };
    }

    // --- audit ---
    if (sql.startsWith('INSERT INTO idp_migration_audit_events')) {
      this.auditSeq += 1;
      this.audit.push({
        seq: this.auditSeq,
        job_id: params[0],
        type: params[1],
        canonical_sub: params[2],
        detail: typeof params[3] === 'string' ? JSON.parse(params[3] as string) : params[3],
        at: params[4],
      });
      return { rows: [{ seq: this.auditSeq } as T], rowCount: 1 };
    }
    if (sql.includes('FROM idp_migration_audit_events')) {
      let rows = this.audit;
      if (sql.includes('WHERE job_id = $1')) rows = rows.filter((r) => r.job_id === params[0]);
      return { rows: clone(rows) as T[], rowCount: rows.length };
    }

    // --- reenroll ---
    if (sql.startsWith('INSERT INTO idp_reenroll_workflows')) {
      const row: Row = {
        id: params[0],
        canonical_sub: params[1],
        target_provider: params[2],
        methods: typeof params[3] === 'string' ? JSON.parse(params[3] as string) : params[3],
        ownership_verified: params[4],
        status: params[5],
        created_at: params[6],
        expires_at: params[7],
      };
      this.reenroll.set(String(row.id), row);
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM idp_reenroll_workflows WHERE id = $1')) {
      const row = this.reenroll.get(String(params[0]));
      return { rows: row ? [clone(row) as T] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes('FROM idp_reenroll_workflows WHERE canonical_sub = $1')) {
      const row = [...this.reenroll.values()]
        .filter((r) => r.canonical_sub === params[0])
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      return { rows: row ? [clone(row) as T] : [], rowCount: row ? 1 : 0 };
    }

    // --- rollback ---
    if (sql.startsWith('INSERT INTO idp_rollback_snapshots')) {
      const row: Row = {
        snapshot_id: params[0],
        recorded_at: params[1],
        previous_operating_mode: params[2],
        previous_primary_provider: params[3],
        previous_config_schema_version: params[4],
        previous_trusted_issuers:
          typeof params[5] === 'string' ? JSON.parse(params[5] as string) : params[5],
        job_id: params[6],
        live_cutover_claimed: false,
      };
      this.rollbacksById.set(String(row.snapshot_id), row);
      this.rollbacksByJob.set(String(row.job_id), String(row.snapshot_id));
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('FROM idp_rollback_snapshots WHERE snapshot_id = $1')) {
      const row = this.rollbacksById.get(String(params[0]));
      return { rows: row ? [clone(row) as T] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes('FROM idp_rollback_snapshots WHERE job_id = $1')) {
      const id = this.rollbacksByJob.get(String(params[0]));
      const row = id ? this.rollbacksById.get(id) : undefined;
      return {
        rows: row ? ([{ snapshot_id: row.snapshot_id }] as T[]) : [],
        rowCount: row ? 1 : 0,
      };
    }

    throw new Error(`MemorySqlExecutor unsupported SQL: ${sql.slice(0, 160)}`);
  }
}
