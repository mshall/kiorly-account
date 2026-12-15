import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness, type Harness } from './helpers.js';
import { signActivityRequest } from '../src/activity/hmac.js';

const SECRET = 'activity-int-secret-not-real-0123456789ab';
const SERVICE = 'kiorly-marketplace';

describe('R11-04 Passport Activity signed API', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await startHarness({
      env: {
        KX_ACTIVITY_SERVICE_KEYS: JSON.stringify({ [SERVICE]: SECRET }),
      },
    });
  });

  afterAll(async () => {
    await h.stop();
  });

  async function signed(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<Response> {
    const raw = body === undefined ? '' : JSON.stringify(body);
    const { headers } = signActivityRequest({
      secret: SECRET,
      service: SERVICE,
      method,
      path,
      body: raw,
    });
    return fetch(`${h.issuer}${path}`, {
      method,
      headers: {
        ...headers,
        ...(raw ? { 'content-type': 'application/json' } : {}),
        accept: 'application/json',
      },
      body: raw || undefined,
    });
  }

  it('health requires HMAC and returns schema', async () => {
    const bare = await fetch(`${h.issuer}/api/v1/internal/activity/health`);
    expect(bare.status).toBe(401);

    const ok = await signed('GET', '/api/v1/internal/activity/health');
    const j = (await ok.json()) as { status: string; schema: string };
    expect(ok.status).toBe(200);
    expect(j.status).toBe('ok');
    expect(j.schema).toBe('kiorly.activity-signal.v1');
  });

  it('captures synthetic org activity and batch-reads without inventing history', async () => {
    const occurredAt = '2026-06-01T12:00:00.000Z';
    const cap = await signed('POST', '/api/v1/internal/activity/capture', {
      orgRef: 'synth-org-a',
      productKey: 'CLINIC',
      kind: 'SUCCESSFUL_AUTH',
      occurredAt,
      eventKind: 'LOGIN',
    });
    expect(cap.status, await cap.clone().text()).toBe(201);
    const captured = (await cap.json()) as { signal: { lastSuccessfulAuthAt: string; orgRef: string } };
    expect(captured.signal.orgRef).toBe('synth-org-a');
    expect(captured.signal.lastSuccessfulAuthAt).toBe(occurredAt);

    await signed('POST', '/api/v1/internal/activity/capture', {
      orgRef: 'synth-org-a',
      productKey: 'CLINIC',
      kind: 'INTERACTIVE_SESSION',
      occurredAt: '2026-06-01T13:00:00.000Z',
      eventKind: 'WORKSPACE_SELECTED',
    });

    const batch = await signed('POST', '/api/v1/internal/activity/orgs/batch', {
      orgRefs: ['synth-org-a', 'synth-org-b'],
      productKey: 'CLINIC',
    });
    expect(batch.status).toBe(200);
    const body = (await batch.json()) as {
      signals: Array<{
        orgRef: string;
        lastSuccessfulAuthAt: string | null;
        lastInteractiveSessionAt: string | null;
        coverage: string;
      }>;
    };
    const a = body.signals.find((s) => s.orgRef === 'synth-org-a')!;
    const b = body.signals.find((s) => s.orgRef === 'synth-org-b')!;
    expect(a.lastSuccessfulAuthAt).toBe(occurredAt);
    expect(a.lastInteractiveSessionAt).toBe('2026-06-01T13:00:00.000Z');
    expect(b.lastSuccessfulAuthAt).toBeNull();
    expect(b.coverage).toBe('NEVER_OBSERVED');
  });

  it('does not attribute org A login to org B', async () => {
    await signed('POST', '/api/v1/internal/activity/capture', {
      orgRef: 'synth-org-attr-a',
      productKey: 'DENTAL',
      kind: 'SUCCESSFUL_AUTH',
      occurredAt: '2026-07-01T10:00:00.000Z',
    });
    const batch = await signed('POST', '/api/v1/internal/activity/orgs/batch', {
      orgRefs: ['synth-org-attr-b'],
      productKey: 'DENTAL',
    });
    const body = (await batch.json()) as {
      signals: Array<{ orgRef: string; lastSuccessfulAuthAt: string | null; coverage: string }>;
    };
    expect(body.signals).toHaveLength(1);
    expect(body.signals[0]!.orgRef).toBe('synth-org-attr-b');
    expect(body.signals[0]!.lastSuccessfulAuthAt).toBeNull();
    expect(body.signals[0]!.coverage).toBe('NEVER_OBSERVED');
  });

  it('refuses non-synthetic capture without FA-18 cutover and lists them in missing', async () => {
    const cap = await signed('POST', '/api/v1/internal/activity/capture', {
      orgRef: 'org_live_customer',
      productKey: 'CLINIC',
      kind: 'SUCCESSFUL_AUTH',
      occurredAt: '2026-06-01T12:00:00.000Z',
    });
    expect(cap.status).toBe(403);
    expect((await cap.json()).error).toBe('BLOCKED_FOUNDER_FA18_SYNTHETIC_ONLY');

    const batch = await signed('POST', '/api/v1/internal/activity/orgs/batch', {
      orgRefs: ['org_live_customer', 'synth-ok'],
    });
    const body = (await batch.json()) as { missing: string[]; signals: Array<{ orgRef: string }> };
    expect(body.missing).toContain('org_live_customer');
    expect(body.signals.every((s) => s.orgRef !== 'org_live_customer')).toBe(true);
  });

  it('rejects bad HMAC and replayed nonce', async () => {
    const path = '/api/v1/internal/activity/orgs/batch';
    const raw = JSON.stringify({ orgRefs: ['synth-x'] });
    const signedOnce = signActivityRequest({
      secret: SECRET,
      service: SERVICE,
      method: 'POST',
      path,
      body: raw,
      nonce: 'fixed-nonce-replay-1',
    });
    const headers = { ...signedOnce.headers, 'content-type': 'application/json', accept: 'application/json' };
    const first = await fetch(`${h.issuer}${path}`, { method: 'POST', headers, body: raw });
    expect(first.status).toBe(200);
    const replay = await fetch(`${h.issuer}${path}`, { method: 'POST', headers, body: raw });
    expect(replay.status).toBe(401);
    expect((await replay.json()).error).toBe('ACTIVITY_HMAC_NONCE_REUSED');

    const bad = await fetch(`${h.issuer}${path}`, {
      method: 'POST',
      headers: { ...headers, 'x-kiorly-signature': 'nope' },
      body: raw,
    });
    expect(bad.status).toBe(401);
  });

  it('rejects non-meaningful usage kinds', async () => {
    const r = await signed('POST', '/api/v1/internal/activity/capture', {
      orgRef: 'synth-m2m',
      kind: 'MEANINGFUL_USAGE',
      occurredAt: '2026-06-01T12:00:00.000Z',
      eventKind: 'TOKEN_REFRESH',
    });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe('EVENT_KIND_NOT_MEANINGFUL');
  });
});
