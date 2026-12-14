/**
 * FINAL-R9-01 — external coexistence session revocation + assignment enforcement on live Passport API.
 * Evidence: INTEGRATION_TESTED (harness). Cognito default; Keycloak cutover OFF.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { call, startHarness, type Harness } from './helpers.js';
import {
  revokeCoexistenceJti,
  revokeCoexistenceSubject,
} from '../src/session-revocation.js';

const SYN_COGNITO = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_SYNTH_R901';

describe('coexistence session revocation (FINAL-R9-01)', () => {
  let h: Harness;
  let privateKey: CryptoKey;
  let publicJwk: Record<string, unknown>;
  let prevIssuers: string | undefined;
  let prevMaxAge: string | undefined;
  let canonicalSub: string;

  beforeAll(async () => {
    const { publicKey, privateKey: pk } = await generateKeyPair('RS256');
    privateKey = pk;
    publicJwk = { ...(await exportJWK(publicKey)), kid: 'r901', alg: 'RS256', use: 'sig' };
    prevIssuers = process.env.KX_COEXISTENCE_TEST_ISSUERS;
    prevMaxAge = process.env.KX_COEXISTENCE_MAX_ACCESS_AGE;
    process.env.KX_COEXISTENCE_TEST_ISSUERS = JSON.stringify([
      {
        issuer: SYN_COGNITO,
        provider: 'cognito',
        audiences: ['kiorex-api'],
        jwks: { keys: [publicJwk] },
      },
    ]);
    process.env.KX_COEXISTENCE_MAX_ACCESS_AGE = '3600';
    h = await startHarness();
    const identity = await h.idp.idpPersistence!.registry.createIdentity();
    canonicalSub = identity.sub;
    await h.idp.idpPersistence!.registry.linkBinding(canonicalSub, {
      issuer: SYN_COGNITO,
      subject: 'synth-r901-user',
      provider: 'cognito',
      status: 'active',
    });
    await h.idp.pool.query(
      `INSERT INTO idp_operating_modes (scope_kind, scope_key, mode, updated_by)
       VALUES ('environment', 'local', 'COGNITO_ONLY', 'test')
       ON CONFLICT (scope_kind, scope_key) DO UPDATE SET mode = EXCLUDED.mode, updated_at = now()`,
    );
  });

  afterAll(async () => {
    if (prevIssuers === undefined) delete process.env.KX_COEXISTENCE_TEST_ISSUERS;
    else process.env.KX_COEXISTENCE_TEST_ISSUERS = prevIssuers;
    if (prevMaxAge === undefined) delete process.env.KX_COEXISTENCE_MAX_ACCESS_AGE;
    else process.env.KX_COEXISTENCE_MAX_ACCESS_AGE = prevMaxAge;
    await h.stop();
  });

  async function mint(opts: {
    sub?: string;
    jti?: string;
    sid?: string;
    iat?: number;
    exp?: number | string;
    token_use?: string;
    kx_assignment_version?: number;
    kx_roles?: string[];
    kx_role_assignments?: Array<{ role: string; assignmentVersion: number; status?: string }>;
  } = {}) {
    const claims: Record<string, unknown> = {
      client_id: 'kiorex-api',
      token_use: opts.token_use ?? 'access',
    };
    if (opts.jti) claims.jti = opts.jti;
    if (opts.sid) claims.sid = opts.sid;
    if (opts.kx_assignment_version != null) claims.kx_assignment_version = opts.kx_assignment_version;
    if (opts.kx_roles) claims.kx_roles = opts.kx_roles;
    if (opts.kx_role_assignments) claims.kx_role_assignments = opts.kx_role_assignments;
    let jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'r901' })
      .setIssuer(SYN_COGNITO)
      .setSubject(opts.sub ?? 'synth-r901-user')
      .setAudience('kiorex-api');
    if (opts.iat != null) jwt = jwt.setIssuedAt(opts.iat);
    else jwt = jwt.setIssuedAt();
    return jwt.setExpirationTime(opts.exp ?? '1h').sign(privateKey);
  }

  it('accepts a fresh trusted Cognito token (baseline)', async () => {
    const token = await mint({ jti: 'ok-baseline' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(200);
  });

  it('rejects stale access token beyond coexistence max age (FIXTURE/INTEGRATION)', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await mint({
      jti: 'stale-iat',
      iat: now - 7200,
      exp: now + 60,
    });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects revoked jti via denylist (JIT revocation)', async () => {
    const jti = `revoked-jti-${Date.now()}`;
    const token = await mint({ jti });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(200);
    await revokeCoexistenceJti(h.idp.pool, jti, 'test_jit', { canonicalSub, issuer: SYN_COGNITO });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects revoked binding (INTEGRATION_TESTED)', async () => {
    const otherSub = 'synth-r901-bound-revoked';
    await h.idp.idpPersistence!.registry.linkBinding(canonicalSub, {
      issuer: SYN_COGNITO,
      subject: otherSub,
      provider: 'cognito',
      status: 'active',
    });
    const token = await mint({ sub: otherSub, jti: 'bind-ok' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(200);
    await h.idp.idpPersistence!.registry.setBindingStatus(SYN_COGNITO, otherSub, 'suspended');
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects suspended lifecycle / account (INTEGRATION_TESTED)', async () => {
    const identity = await h.idp.idpPersistence!.registry.createIdentity();
    const subject = `synth-r901-suspended-${Date.now()}`;
    await h.idp.idpPersistence!.registry.linkBinding(identity.sub, {
      issuer: SYN_COGNITO,
      subject,
      provider: 'cognito',
      status: 'active',
    });
    const token = await mint({ sub: subject, jti: 'life-ok' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(200);

    await h.idp.idpPersistence!.lifecycle.apply({
      canonicalSub: identity.sub,
      provider: 'cognito',
      providerSubject: subject,
      action: 'suspend',
    });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);

    await h.idp.idpPersistence!.lifecycle.apply({
      canonicalSub: identity.sub,
      provider: 'cognito',
      providerSubject: subject,
      action: 'recover',
    });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(200);

    // Subject denylist (account offboard / delete path)
    await revokeCoexistenceSubject(h.idp.pool, identity.sub, 'test_account_suspend');
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects revoked / stale assignment version (INTEGRATION_TESTED)', async () => {
    // Isolate from prior subject denylist: fresh canonical identity
    const identity = await h.idp.idpPersistence!.registry.createIdentity();
    const sub = identity.sub;
    const providerSubject = `synth-r901-assign-${Date.now()}`;
    await h.idp.idpPersistence!.registry.linkBinding(sub, {
      issuer: SYN_COGNITO,
      subject: providerSubject,
      provider: 'cognito',
      status: 'active',
    });

    await h.idp.pool.query(
      `INSERT INTO workforce_role_assignments (
         id, passport_sub, role, permission_refs, product_scope, countries, verticals,
         organizations, tenants, facilities, branches, resources, assignment_version, status, source, policy_version
       ) VALUES (
         $1, $2, 'ops_admin', '[]'::jsonb, 'marketplace', '["*"]'::jsonb, '["*"]'::jsonb,
         '["*"]'::jsonb, '["*"]'::jsonb, '["*"]'::jsonb, '["*"]'::jsonb, '["*"]'::jsonb,
         2, 'ACTIVE', 'manual', 'cc-workforce-assignment-v1'
       )`,
      [`WAS-r901-${Date.now()}`, sub],
    );

    const stale = await mint({
      sub: providerSubject,
      jti: 'assign-stale',
      kx_assignment_version: 1,
    });
    expect((await call(h, stale, 'GET', '/api/sessions')).status).toBe(401);

    const current = await mint({
      sub: providerSubject,
      jti: 'assign-current',
      kx_assignment_version: 2,
    });
    expect((await call(h, current, 'GET', '/api/sessions')).status).toBe(200);

    await h.idp.pool.query(
      `UPDATE workforce_role_assignments SET status = 'REVOKED', revoked_at = now(), revoke_reason = 'test'
       WHERE passport_sub = $1 AND status = 'ACTIVE'`,
      [sub],
    );
    expect((await call(h, current, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects unauthorized external admin elevation claims', async () => {
    const identity = await h.idp.idpPersistence!.registry.createIdentity();
    const providerSubject = `synth-r901-admin-${Date.now()}`;
    await h.idp.idpPersistence!.registry.linkBinding(identity.sub, {
      issuer: SYN_COGNITO,
      subject: providerSubject,
      provider: 'cognito',
      status: 'active',
    });
    const token = await mint({
      sub: providerSubject,
      jti: 'admin-elev',
      kx_roles: ['kiorly_admin'],
    });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('does not treat missing sid as provider-session proof (still accepts via TTL + checks)', async () => {
    const identity = await h.idp.idpPersistence!.registry.createIdentity();
    const providerSubject = `synth-r901-nosid-${Date.now()}`;
    await h.idp.idpPersistence!.registry.linkBinding(identity.sub, {
      issuer: SYN_COGNITO,
      subject: providerSubject,
      provider: 'cognito',
      status: 'active',
    });
    const token = await mint({ sub: providerSubject, jti: 'no-sid-ok' });
    const r = await call(h, token, 'GET', '/api/sessions');
    expect(r.status).toBe(200);
    // Token had no sid claim — acceptance is not "session proven", only TTL + assertActive.
  });
});
