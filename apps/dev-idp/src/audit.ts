import { createHash } from 'node:crypto';
import { auditChain } from '@kiorly/engines';
import type { Pool } from './db.js';

/**
 * Passport auth event log (dev analogue of KA-12; production = CloudTrail/IdP logs -> immutable bucket, 2y), made tamper-evident with the shared
 * @kiorly/engines auditChain (E48): rows are appended plainly, and a seal job chains every row older than a safety margin into numbered checkpoints
 * (audit_checkpoints). verifyAudit recomputes every sealed segment; rows newer than the last seal are reported as unsealed, never as valid.
 *
 * Before 4 Dec 2026 each row carried its own hash (prev_hash, hash). Those rows stay as they are: the first seal is refused while their links are
 * broken (verify-then-seal), then covers them like any other row, so the whole log, old and new, sits under one engines chain.
 */
export const AUDIT_ORG = 'passport'; // one chain for the whole Passport log (it is not partitioned by organisation)
export const SEAL_MARGIN_MS = 60_000; // a transaction that started before the cutoff but commits after it would otherwise land inside a sealed range
const PAGE = 1000;
const idOf = (seq: string | number) => String(seq).padStart(20, '0');

type Row = { seq: string; at: Date; type: string; sub: string | null; data: unknown };
const toChain = (r: Row): auditChain.ChainRow => ({ id: idOf(r.seq), orgId: AUDIT_ORG, actorId: r.sub, action: r.type, entityType: 'account', entityId: r.sub ?? '', meta: r.data ?? {}, at: r.at });

/** auditChain.AuditStore over audit_events and audit_checkpoints. Row order is (at, seq); `at` is written at millisecond precision so it round-trips through Date. */
export class PgAuditStore implements auditChain.AuditStore {
  constructor(private readonly pool: Pool) {}
  async checkpoints(orgId: string): Promise<auditChain.Checkpoint[]> {
    const r = await this.pool.query(`SELECT seq, up_to_at, up_to_id, row_count, chain_hash, prev_chain_hash FROM audit_checkpoints WHERE org_id = $1 ORDER BY seq`, [orgId]);
    return r.rows.map((c) => ({ seq: Number(c.seq), upToAt: c.up_to_at as Date, upToId: String(c.up_to_id), rowCount: Number(c.row_count), chainHash: String(c.chain_hash), prevChainHash: String(c.prev_chain_hash) }));
  }
  async latestCheckpoint(orgId: string) { const l = await this.checkpoints(orgId); return l[l.length - 1] ?? null; }
  async *rows(orgId: string, after: auditChain.Cursor | null, upTo: auditChain.Cursor | null): AsyncIterable<auditChain.ChainRow> {
    if (orgId !== AUDIT_ORG) return;
    let cur = after ? { at: after.at, seq: BigInt(after.id).toString() } : null;
    for (;;) {
      const args: unknown[] = []; const where: string[] = [];
      if (cur) { args.push(cur.at, cur.seq); where.push(`(at, seq) > ($${args.length - 1}, $${args.length}::bigint)`); }
      if (upTo) { args.push(upTo.at, BigInt(upTo.id).toString()); where.push(`(at, seq) <= ($${args.length - 1}, $${args.length}::bigint)`); }
      const r = await this.pool.query(`SELECT seq, at, type, sub, data FROM audit_events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY at, seq LIMIT ${PAGE}`, args);
      for (const row of r.rows as Row[]) yield toChain(row);
      if (r.rows.length < PAGE) return;
      const last = r.rows[r.rows.length - 1] as Row;
      cur = { at: last.at, seq: String(last.seq) };
    }
  }
  async insertCheckpoint(orgId: string, cp: auditChain.Checkpoint): Promise<'CREATED' | 'CONFLICT'> {
    const r = await this.pool.query(
      `INSERT INTO audit_checkpoints (org_id, seq, up_to_at, up_to_id, row_count, chain_hash, prev_chain_hash) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (org_id, seq) DO NOTHING`,
      [orgId, cp.seq, cp.upToAt, cp.upToId, cp.rowCount, cp.chainHash, cp.prevChainHash]);
    return r.rowCount ? 'CREATED' : 'CONFLICT';
  }
}

export interface LegacyCheck { rows: number; linked: boolean; firstBrokenSeq: string | null; recomputed: number; notRecomputable: number }
export type SealOutcome = auditChain.SealResult | { sealed: false; reason: 'VERIFY_FAILED'; failures: unknown };

export class Audit {
  readonly store: PgAuditStore;
  constructor(private readonly pool: Pool) { this.store = new PgAuditStore(pool); }

  async record(type: string, sub: string | null, data: Record<string, unknown> = {}): Promise<void> {
    await this.recordRef(type, sub, data);
  }

  /** Same as record, returning the event's seq so another row can reference it. */
  async recordRef(type: string, sub: string | null, data: Record<string, unknown> = {}): Promise<string> {
    const r = await this.pool.query(`INSERT INTO audit_events (at, type, sub, data) VALUES ($1,$2,$3,$4) RETURNING seq`, [new Date(), type, sub, JSON.stringify(data)]);
    return String(r.rows[0].seq);
  }

  /**
   * The per-row chain written before the engines chain. Links (each prev_hash = the previous row's hash, the first = GENESIS) are checked exactly; the row hash
   * is recomputed where the stored jsonb still serialises the same way (jsonb reorders object keys, so a multi-key payload may not reproduce the original bytes:
   * those are counted as not recomputable, not as tampered).
   */
  async verifyLegacy(): Promise<LegacyCheck> {
    const out: LegacyCheck = { rows: 0, linked: true, firstBrokenSeq: null, recomputed: 0, notRecomputable: 0 };
    let prev = 'GENESIS'; let after = '0';
    for (;;) {
      const r = await this.pool.query(`SELECT seq, at, type, sub, data, prev_hash, hash FROM audit_events WHERE hash IS NOT NULL AND seq > $1 ORDER BY seq LIMIT ${PAGE}`, [after]);
      for (const row of r.rows as Array<Row & { prev_hash: string; hash: string }>) {
        out.rows++;
        if (row.prev_hash !== prev && out.linked) { out.linked = false; out.firstBrokenSeq = String(row.seq); }
        const h = createHash('sha256').update(JSON.stringify([row.prev_hash, row.at.toISOString(), row.type, row.sub, row.data])).digest('hex');
        if (h === row.hash) out.recomputed++; else out.notRecomputable++;
        prev = row.hash;
      }
      if (r.rows.length < PAGE) return out;
      after = String((r.rows[r.rows.length - 1] as Row).seq);
    }
  }

  /** Verify-then-seal: refuses while the existing chain does not verify (sealed segments, or the legacy links before the first seal), so a seal never blesses a tampered log. */
  async seal(now: () => Date = () => new Date()): Promise<SealOutcome> {
    const v = await auditChain.verifyAudit(this.store, AUDIT_ORG, now);
    if (!v.ok) return { sealed: false, reason: 'VERIFY_FAILED', failures: v.failures };
    if (!v.checkpoints) { const legacy = await this.verifyLegacy(); if (!legacy.linked) return { sealed: false, reason: 'VERIFY_FAILED', failures: { legacy } }; }
    const r = await auditChain.sealAudit(this.store, AUDIT_ORG, { marginMs: SEAL_MARGIN_MS, now });
    if (r.sealed) await this.record('audit.seal', null, { seq: r.seq, rows: r.rows, upTo: r.upTo.toISOString(), chainHash: r.chainHash });
    return r;
  }

  async integrity(now: () => Date = () => new Date()) {
    return { ...(await auditChain.verifyAudit(this.store, AUDIT_ORG, now)), legacy: await this.verifyLegacy() };
  }
}
