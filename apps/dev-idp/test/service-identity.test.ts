import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { startHarness, type Harness } from './helpers.js';
import { buildClients, resolveSecretRef } from '../src/provider.js';
import { loadIdpConfig } from '../src/config.js';

/**
 * G-XP-01 2b-A: Passport issues Kiorly a client-credentials service identity for Kiorly Radiology. The secret is a REFERENCE (no committed value):
 * the client exists only when the reference resolves. Its tokens carry audience kiorly-radiology and only the radiology scopes; it can never get a
 * token for the Kiorly API, and no person's client can use the grant.
 */
const SECRET = 'svc-test-secret-not-real-0123456789';
let h: Harness;
const token = (body: Record<string, string>, auth = Buffer.from(`kiorex-platform-service:${SECRET}`).toString('base64')) =>
  fetch(`${h.issuer}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${auth}` }, body: new URLSearchParams(body) });

describe('G-XP-01 Passport service identity (client credentials)', () => {
  beforeAll(async () => { process.env.KX_SECRET_PASSPORT_KIOREX_PLATFORM_SERVICE = SECRET; h = await startHarness(); });
  afterAll(async () => { delete process.env.KX_SECRET_PASSPORT_KIOREX_PLATFORM_SERVICE; await h.stop(); });

  it('issues a short-lived JWT for audience kiorly-radiology with the radiology scopes only', async () => {
    const r = await token({ grant_type: 'client_credentials', scope: 'radiology.partner.read radiology.partner.book', resource: 'urn:kiorly:radiology' });
    const j: any = await r.json();
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(j.token_type).toMatch(/bearer/i); expect(j.expires_in).toBeLessThanOrEqual(900);
    const { payload } = await jwtVerify(j.access_token, createRemoteJWKSet(new URL(`${h.issuer}/jwks`)), { issuer: h.issuer, audience: 'kiorly-radiology' });
    expect(String(payload.scope).split(' ').sort()).toEqual(['radiology.partner.book', 'radiology.partner.read']);
    expect(payload.client_id).toBe('kiorex-platform-service');
    expect(payload.gty).toBe('client_credentials'); // the Radiology partner API (contracts 1.35.0) refuses a token without the grant marker
    expect(payload).not.toHaveProperty('phone_number'); expect(payload).not.toHaveProperty('kx_roles');
  });

  it('the default resource of the service client is Radiology; a scope outside it is not granted', async () => {
    const j: any = await (await token({ grant_type: 'client_credentials', scope: 'radiology.partner.reports openid kx' })).json();
    expect(j.access_token, JSON.stringify(j)).toBeTruthy();
    const { payload } = await jwtVerify(j.access_token, createRemoteJWKSet(new URL(`${h.issuer}/jwks`)), { audience: 'kiorly-radiology' });
    expect(String(payload.scope)).toBe('radiology.partner.reports');
  });

  it('refuses a wrong secret, the Kiorly API resource, and the grant for a person-facing client', async () => {
    expect((await token({ grant_type: 'client_credentials', scope: 'radiology.partner.read' }, Buffer.from('kiorex-platform-service:wrong-secret-0000000').toString('base64'))).status).toBe(401);
    const api: any = await (await token({ grant_type: 'client_credentials', resource: 'urn:kiorex:api' })).json();
    expect(api.error).toBe('invalid_target');
    const web = await fetch(`${h.issuer}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: 'kiorex-web', resource: 'urn:kiorly:radiology' }) });
    expect(web.status).toBeGreaterThanOrEqual(400);
  });

  it('no committed secret: without the referenced secret the client does not exist', () => {
    const cfg = loadIdpConfig();
    const svc = cfg.clients.find((c) => c.clientId === 'kiorex-platform-service')!;
    for (const e of Object.values(svc.environments) as Array<{ clientSecret?: string; clientSecretRef?: string }>) { expect(e.clientSecret).toBeUndefined(); expect(e.clientSecretRef).toMatch(/^(env:|aws-sm:)/); }
    expect(buildClients(cfg, {}).some((c) => c.client_id === 'kiorex-platform-service')).toBe(false);
    expect(buildClients(cfg, { KX_SECRET_PASSPORT_KIOREX_PLATFORM_SERVICE: SECRET }).some((c) => c.client_id === 'kiorex-platform-service')).toBe(true);
    expect(resolveSecretRef('aws-sm:/kiorex/prod/passport-kiorex-platform-service', { _KIOREX_PROD_PASSPORT_KIOREX_PLATFORM_SERVICE: 'x'.repeat(20) })).toBe('x'.repeat(20));
    expect(resolveSecretRef('env:SHORT', { SHORT: 'tiny' })).toBeNull();
  });
});
