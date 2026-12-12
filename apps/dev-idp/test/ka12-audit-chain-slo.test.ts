import { createHash } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startHarness, call, opsLogin, login, randomPhone, type Harness } from './helpers.js';

/** E48: the auth event log is sealed by @kiorly/engines auditChain (verify-then-seal); E50: per-route request statistics and the availability SLO (requestStats + slo). */
describe('E48 audit chain and E50 SLO', () => {
  let h: Harness;
  beforeAll(async () => { h = await startHarness(); });
  afterAll(async () => { await h.stop(); });
  const later = () => new Date(Date.now() + 120_000); // past the sealing margin, so every row written so far is sealable

  it('a seal covers the log, verifies, and a second seal with nothing new is a no-op', async () => {
    await login(h, { phone: randomPhone() }); // writes auth events
    const first = await h.idp.audit.seal(later);
    expect(first).toMatchObject({ sealed: true, seq: 1 });
    const v = await h.idp.audit.integrity(later);
    expect(v.ok).toBe(true);
    expect(v.sealedRows).toBeGreaterThan(0);
    expect(v.failures).toEqual([]);
    // the audit row recording a sealing is newer than the checkpoint: reported as unsealed, never as valid
    expect(v.unsealedRows).toBeGreaterThanOrEqual(1);
  });

  it('rows written after a seal are not sealed until the margin has passed', async () => {
    await login(h, { phone: randomPhone() });
    expect(await h.idp.audit.seal()).toMatchObject({ sealed: false, reason: 'NOTHING_TO_SEAL' });
    expect(await h.idp.audit.seal(later)).toMatchObject({ sealed: true, seq: 2 });
  });

  it('operators read integrity and the SLO; a normal user cannot', async () => {
    const ops = (await opsLogin(h)).tokens.access_token;
    const integrity = await call(h, ops, 'GET', '/api/ops/audit/integrity');
    expect(integrity.status).toBe(200);
    expect(integrity.json).toMatchObject({ ok: true, checkpoints: 2 });
    const sloRes = await call(h, ops, 'GET', '/api/ops/slo');
    expect(sloRes.status).toBe(200);
    expect(sloRes.json.slo).toEqual({ name: 'passport-availability', target: 0.999 });
    expect(sloRes.json.scope).toMatch(/this process only/);
    expect(sloRes.json.alert.severity).toBe('NONE');
    expect(sloRes.json.budgetRemaining).toBe(1);
    const routes = sloRes.json.routes as Array<{ route: string; requests: number }>;
    expect(routes.some((r) => r.route.startsWith('POST /interaction/:id') && r.requests > 0)).toBe(true);
    expect(routes.some((r) => r.route.includes('/api/ops/') || r.route === 'GET /healthz')).toBe(false); // the operator routes and probes are not counted
    const user = (await login(h, { phone: randomPhone() })).tokens.access_token;
    expect((await call(h, user, 'GET', '/api/ops/audit/integrity')).status).toBe(403);
    expect((await call(h, user, 'GET', '/api/ops/slo')).status).toBe(403);
    expect((await call(h, user, 'POST', '/api/ops/audit/seal')).status).toBe(403);
  });

  it('a 5xx counts against the availability SLI', () => {
    const before = h.idp.stats.summary(() => true).serverErrors;
    h.idp.stats.record('GET', '/api/account', 503, 12);
    expect(h.idp.stats.summary(() => true).serverErrors).toBe(before + 1);
  });

  it('rows written before the engines chain (per-row hashes) are checked for their links', async () => {
    const legacy = async (prev: string, type: string) => {
      const at = new Date().toISOString(); const data = { n: 1 };
      const hash = createHash('sha256').update(JSON.stringify([prev, at, type, null, data])).digest('hex');
      await h.idp.pool.query(`INSERT INTO audit_events (at, type, sub, data, prev_hash, hash) VALUES ($1,$2,NULL,$3,$4,$5)`, [at, type, JSON.stringify(data), prev, hash]);
      return hash;
    };
    const a = await legacy('GENESIS', 'legacy.one');
    await legacy(a, 'legacy.two');
    expect(await h.idp.audit.verifyLegacy()).toMatchObject({ rows: 2, linked: true, recomputed: 2, notRecomputable: 0 });
    await legacy('not-the-previous-hash', 'legacy.three');
    expect((await h.idp.audit.verifyLegacy()).linked).toBe(false);
  });

  it('tampering with a sealed row is detected, and a seal is then refused (verify-then-seal)', async () => {
    await h.idp.pool.query(`UPDATE audit_events SET data = '{"tampered":true}' WHERE seq = (SELECT min(seq) FROM audit_events)`);
    const v = await h.idp.audit.integrity(later);
    expect(v.ok).toBe(false);
    expect(v.failures[0]).toMatchObject({ seq: 1, reason: 'HASH_MISMATCH' });
    expect(await h.idp.audit.seal(later)).toMatchObject({ sealed: false, reason: 'VERIFY_FAILED' });
    const ops = (await opsLogin(h)).tokens.access_token;
    expect((await call(h, ops, 'POST', '/api/ops/audit/seal')).status).toBe(409);
  });
});
