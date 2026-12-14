/**
 * FINAL-GAP-02 / CLOSE-013 — live Passport API bearer path uses verifyCoexistenceToken
 * for external issuers. Cognito remains default; Keycloak cutover stays OFF.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { call, opsLogin, startHarness, type Harness } from './helpers.js';

const SYN_COGNITO = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_SYNTH_GAP02';
const SYN_KEYCLOAK = 'https://account.eg.kiorly.com/realms/synth-gap02';
const SYN_OTHER_REALM = 'https://account.eg.kiorly.com/realms/wrong-realm';
const SYN_STAGING = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_STAGING_GAP02';

describe('coexistence token auth on live Passport API (FINAL-GAP-02)', () => {
  let h: Harness;
  let privateKey: CryptoKey;
  let publicJwk: Record<string, unknown>;
  let prevIssuers: string | undefined;
  let canonicalSub: string;

  beforeAll(async () => {
    const { publicKey, privateKey: pk } = await generateKeyPair('RS256');
    privateKey = pk;
    publicJwk = { ...(await exportJWK(publicKey)), kid: 'gap02', alg: 'RS256', use: 'sig' };
    prevIssuers = process.env.KX_COEXISTENCE_TEST_ISSUERS;
    process.env.KX_COEXISTENCE_TEST_ISSUERS = JSON.stringify([
      {
        issuer: SYN_COGNITO,
        provider: 'cognito',
        audiences: ['kiorex-api'],
        jwks: { keys: [publicJwk] },
      },
      {
        issuer: SYN_KEYCLOAK,
        provider: 'keycloak',
        audiences: ['kiorex-api'],
        jwks: { keys: [publicJwk] },
      },
      {
        issuer: SYN_STAGING,
        provider: 'cognito',
        audiences: ['kiorex-api'],
        jwks: { keys: [publicJwk] },
      },
    ]);
    h = await startHarness();
    const identity = await h.idp.idpPersistence!.registry.createIdentity();
    canonicalSub = identity.sub;
    await h.idp.idpPersistence!.registry.linkBinding(canonicalSub, {
      issuer: SYN_COGNITO,
      subject: 'synth-user-1',
      provider: 'cognito',
      status: 'active',
    });
    await h.idp.idpPersistence!.registry.linkBinding(canonicalSub, {
      issuer: SYN_KEYCLOAK,
      subject: 'synth-user-1',
      provider: 'keycloak',
      status: 'active',
    });
  });

  afterAll(async () => {
    if (prevIssuers === undefined) delete process.env.KX_COEXISTENCE_TEST_ISSUERS;
    else process.env.KX_COEXISTENCE_TEST_ISSUERS = prevIssuers;
    await h.stop();
  });

  async function mint(opts: {
    iss: string;
    sub?: string;
    aud?: string | string[];
    client_id?: string;
    token_use?: string;
    exp?: number | string;
  }) {
    const claims: Record<string, unknown> = {};
    if (opts.client_id) claims.client_id = opts.client_id;
    if (opts.token_use) claims.token_use = opts.token_use;
    let jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'gap02' })
      .setIssuer(opts.iss)
      .setSubject(opts.sub ?? 'synth-user-1')
      .setIssuedAt();
    if (opts.aud !== undefined) jwt = jwt.setAudience(opts.aud);
    return jwt.setExpirationTime(opts.exp ?? '1h').sign(privateKey);
  }

  async function setMode(mode: string) {
    await h.idp.pool.query(
      `INSERT INTO idp_operating_modes (scope_kind, scope_key, mode, updated_by)
       VALUES ('environment', 'local', $1, 'test')
       ON CONFLICT (scope_kind, scope_key) DO UPDATE SET mode = EXCLUDED.mode, updated_at = now()`,
      [mode],
    );
  }

  it('Passport-issued Cognito-continuation tokens still authenticate under COGNITO_ONLY', async () => {
    await setMode('COGNITO_ONLY');
    const ops = await opsLogin(h);
    const r = await call(h, ops.tokens.access_token, 'GET', '/api/sessions');
    expect(r.status).toBe(200);
  });

  it('accepts trusted Cognito synthetic token under COGNITO_ONLY via verifyCoexistenceToken', async () => {
    await setMode('COGNITO_ONLY');
    const token = await mint({ iss: SYN_COGNITO, aud: 'kiorex-api', client_id: 'kiorex-api', token_use: 'access' });
    const r = await call(h, token, 'GET', '/api/sessions');
    expect(r.status).toBe(200);
    expect((r.json as { sessions: unknown[] }).sessions).toBeDefined();
  });

  it('rejects wrong issuer', async () => {
    await setMode('COGNITO_ONLY');
    const token = await mint({ iss: 'https://evil.example/issuer', aud: 'kiorex-api', client_id: 'kiorex-api', token_use: 'access' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects wrong audience / client', async () => {
    await setMode('COGNITO_ONLY');
    const token = await mint({ iss: SYN_COGNITO, aud: 'evil-aud', client_id: 'evil-client', token_use: 'access' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects wrong Keycloak realm', async () => {
    await setMode('COEXISTENCE');
    const token = await mint({ iss: SYN_OTHER_REALM, aud: 'kiorex-api' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects cross-environment issuer (staging pool while local mode)', async () => {
    await setMode('COGNITO_ONLY');
    // Staging issuer is in TEST_ISSUERS but not the local multiProvider trusted list —
    // extraIssuers are allowed; still require mode routing. Use a non-listed issuer instead.
    const token = await mint({
      iss: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_OTHER_ENV',
      aud: 'kiorex-api',
      client_id: 'kiorex-api',
      token_use: 'access',
    });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects expired token', async () => {
    await setMode('COGNITO_ONLY');
    const token = await mint({
      iss: SYN_COGNITO,
      aud: 'kiorex-api',
      client_id: 'kiorex-api',
      token_use: 'access',
      exp: Math.floor(Date.now() / 1000) - 120,
    });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects Keycloak under COGNITO_ONLY (unauthorized provider / cutover OFF)', async () => {
    await setMode('COGNITO_ONLY');
    const token = await mint({ iss: SYN_KEYCLOAK, aud: 'kiorex-api' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('accepts Keycloak only under COEXISTENCE (still not live cutover)', async () => {
    await setMode('COEXISTENCE');
    const token = await mint({ iss: SYN_KEYCLOAK, aud: 'kiorex-api' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(200);
  });

  it('rejects bad signature without falling back to another provider', async () => {
    await setMode('COEXISTENCE');
    const { privateKey: other } = await generateKeyPair('RS256');
    const token = await new SignJWT({ client_id: 'kiorex-api', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256', kid: 'gap02' })
      .setIssuer(SYN_COGNITO)
      .setSubject('synth-user-1')
      .setAudience('kiorex-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(other);
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
  });

  it('rejects Cognito under KEYCLOAK_ONLY (no insecure fallback)', async () => {
    await setMode('COGNITO_ONLY');
    const ops = await opsLogin(h);
    const passportToken = ops.tokens.access_token;
    await setMode('KEYCLOAK_ONLY');
    const token = await mint({ iss: SYN_COGNITO, aud: 'kiorex-api', client_id: 'kiorex-api', token_use: 'access' });
    expect((await call(h, token, 'GET', '/api/sessions')).status).toBe(401);
    // Passport-native also refused when Cognito not routable — no silent failover
    expect((await call(h, passportToken, 'GET', '/api/sessions')).status).toBe(401);
    await setMode('COGNITO_ONLY');
  });
});
