import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startHarness, opsLogin, login, call, seedOps, type Harness } from './helpers.js';

describe('IdP control plane /api/v1/idp/*', () => {
  let h: Harness;

  beforeAll(async () => { h = await startHarness(); });
  afterAll(async () => { await h.stop(); });

  it('health is reachable without steward role when using passport client bearer', async () => {
    const { tokens } = await opsLogin(h);
    const r = await call(h, tokens.access_token, 'GET', '/api/v1/idp/health');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ evidence: 'BUILT', realUserMigrationGate: 'BLOCKED_FOUNDER' });
  });

  it('summary and modes for ops super_admin steward', async () => {
    const { tokens } = await opsLogin(h);
    const sum = await call(h, tokens.access_token, 'GET', '/api/v1/idp/summary');
    expect(sum.status).toBe(200);
    expect(sum.json.operatingMode).toBeTruthy();
    const modes = await call(h, tokens.access_token, 'GET', '/api/v1/idp/modes');
    expect(modes.status).toBe(200);
    expect(modes.json.mode).toBeTruthy();
  });

  it('refuses patient accounts without steward roles', async () => {
    const patient = h.idp.seedUsers.find((u) => u.roles.length === 1 && u.roles[0] === 'patient')!;
    const { tokens } = await login(h, { phone: patient.phone, code: '000000' });
    const r = await call(h, tokens.access_token, 'GET', '/api/v1/idp/summary');
    expect(r.status).toBe(403);
    expect(r.json).toMatchObject({ error: 'idp_steward_required' });
  });

  it('rejects client-supplied trust fields on approval approve', async () => {
    const { tokens } = await opsLogin(h);
    const req = await call(h, tokens.access_token, 'POST', '/api/v1/idp/approvals', {
      kind: 'config_activation',
      subjectRef: 'environment:local',
      payload: { configId: 'noop' },
    });
    expect(req.status).toBe(201);
    const id = String((req.json as { id: string }).id);
    const bad = await call(h, tokens.access_token, 'POST', `/api/v1/idp/approvals/${encodeURIComponent(id)}/approve`, {
      approverSub: 'evil',
    });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe('CLIENT_SUPPLIED_TRUST_FIELD');
  });
});