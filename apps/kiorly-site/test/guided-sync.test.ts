import { describe, expect, it } from 'vitest';
import { createSandboxSync, fromServer, resumeLink, tokenFromHash, type TokenStore } from '../src/guided-sync';
import { createTenant } from '../src/guided-sandbox';
import { TASKS } from '../src/guided';
const A = TASKS.clinic.steps[0]!.options[0]!.id;

const TOKEN = 'A'.repeat(43);
const server = (o: Record<string, unknown> = {}) => ({ id: 'SYN-TENANT-a1b2c3d4', persona: 'owner', sectors: {}, stepsUsed: 0, resetsUsed: 0, createdAt: '2026-12-15T10:00:00Z', updatedAt: '2026-12-15T10:00:00Z', expiresAt: '2026-12-16T10:00:00Z', ...o });
const mem = (init: string | null = null): TokenStore & { v: string | null } => { const s = { v: init, get: () => s.v, set: (t: string) => { s.v = t; }, clear: () => { s.v = null; } }; return s; };
const fake = (routes: Record<string, { status: number; body?: unknown }>) => { const calls: { m: string; u: string; b?: unknown }[] = []; const f = (async (u: string, i: RequestInit) => { const k = `${i.method} ${u.replace('https://api.example/sb', '')}`; calls.push({ m: i.method!, u: k, b: i.body ? JSON.parse(i.body as string) : undefined }); const r = routes[k]; if (!r) throw new Error('offline'); return new Response(JSON.stringify(r.body ?? {}), { status: r.status }); }) as unknown as typeof fetch; return { f, calls }; };
const EP = 'https://api.example/sb';

describe('guided-sync (V5-03)', () => {
  it('maps a server tenant to the browser shape with hard-off flags and drops unknown personas and options', () => {
    const t = fromServer(server({ persona: 'root', sectors: { clinic: [A], bogus: ['y'] } }) as never)!;
    expect(t.personaId).toBe('owner'); expect(t.flags).toEqual({ externalDeliveryEnabled: false, realPaymentsEnabled: false }); expect((t.sectors as Record<string, unknown>).bogus).toBeUndefined();
    expect(fromServer({ ...server(), id: 'nope' } as never)).toBeNull();
  });
  it('the resume token travels in the fragment only and must be well formed', () => {
    expect(tokenFromHash(`#resume=${TOKEN}`)).toBe(TOKEN); expect(tokenFromHash('#resume=short')).toBeNull(); expect(tokenFromHash('')).toBeNull();
    expect(resumeLink('https://x', '/en/try/', TOKEN)).toBe(`https://x/en/try/#resume=${TOKEN}`);
  });
  it('creates a sandbox when none is stored and keeps the token', async () => {
    const { f, calls } = fake({ 'POST ': { status: 201, body: { token: TOKEN, tenant: server() } } }); const store = mem();
    const t = await createSandboxSync({ endpoint: EP, store, fetchImpl: f }).start('');
    expect(t!.id).toBe('SYN-TENANT-a1b2c3d4'); expect(store.v).toBe(TOKEN); expect(calls.map((c) => c.u)).toEqual(['POST ']);
  });
  it('resumes from a stored token or a link; an expired or unknown one is cleared and a new sandbox is made', async () => {
    const ok = fake({ [`GET /${TOKEN}`]: { status: 200, body: { tenant: server({ sectors: { clinic: [A] } }) } } });
    expect((await createSandboxSync({ endpoint: EP, store: mem(), fetchImpl: ok.f }).start(`#resume=${TOKEN}`))!.sectors.clinic).toEqual([A]);
    const gone = fake({ [`GET /${TOKEN}`]: { status: 410 }, 'POST ': { status: 201, body: { token: 'B'.repeat(43), tenant: server() } } }); const store = mem(TOKEN);
    await createSandboxSync({ endpoint: EP, store, fetchImpl: gone.f }).start(''); expect(store.v).toBe('B'.repeat(43)); expect(gone.calls.map((c) => c.u)).toEqual([`GET /${TOKEN}`, 'POST ']);
  });
  it('an unreachable server leaves the local sandbox in charge (null, no throw)', async () => {
    expect(await createSandboxSync({ endpoint: EP, store: mem(), fetchImpl: fake({}).f }).start('')).toBeNull();
  });
  it('mirrors changed sectors and persona, and the server quota wins', async () => {
    const r = fake({ 'POST ': { status: 201, body: { token: TOKEN, tenant: server() } }, [`PUT /${TOKEN}/picks`]: { status: 200, body: { tenant: server({ sectors: { clinic: [A] }, stepsUsed: 1 }) } }, [`PUT /${TOKEN}/persona`]: { status: 200, body: { tenant: server({ persona: 'clinician', sectors: { clinic: [A] }, stepsUsed: 1 }) } } });
    const sync = createSandboxSync({ endpoint: EP, store: mem(), fetchImpl: r.f }); await sync.start('');
    const local = { ...createTenant(new Date('2026-12-15T10:00:00Z')), personaId: 'clinician' as const, sectors: { clinic: [A] } };
    const srv = await sync.push(local); expect(r.calls.map((c) => c.u)).toEqual(['POST ', `PUT /${TOKEN}/picks`, `PUT /${TOKEN}/persona`]); expect(r.calls[1]!.b).toEqual({ sector: 'clinic', picks: [A] }); expect(srv!.quota.stepsUsed).toBe(1);
  });
  it('discard deletes on the server and forgets the token', async () => {
    const r = fake({ 'POST ': { status: 201, body: { token: TOKEN, tenant: server() } }, [`DELETE /${TOKEN}`]: { status: 200 } }); const store = mem(); const sync = createSandboxSync({ endpoint: EP, store, fetchImpl: r.f });
    await sync.start(''); await sync.discard(); expect(store.v).toBeNull(); expect(r.calls.at(-1)!.u).toBe(`DELETE /${TOKEN}`);
  });
});

import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';
describe('/try/ page carries the sandbox endpoint', () => {
  it('only when a plans endpoint is configured, on the same origin', async () => {
    const base = { KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' };
    const withEp = mkdtempSync(path.join(os.tmpdir(), 'kiorly-try-')); await buildSite(resolveConfig({ ...base, KIORLY_PLANS_ENDPOINT: 'https://api.example/api/v1/public/plans' }), withEp);
    expect(readFileSync(path.join(withEp, 'en/try/index.html'), 'utf8')).toContain('data-sandbox-endpoint="https://api.example/api/v1/public/sandbox"');
    const without = mkdtempSync(path.join(os.tmpdir(), 'kiorly-try-')); await buildSite(resolveConfig(base), without);
    expect(readFileSync(path.join(without, 'en/try/index.html'), 'utf8')).not.toContain('data-sandbox-endpoint');
  });
});
