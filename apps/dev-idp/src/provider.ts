import Provider, { errors, type Configuration, type ClientMetadata } from 'oidc-provider';
import type { IdpConfig } from './config.js';
import type { Accounts } from './accounts.js';
import { identityClaims } from './accounts.js';
import type { SigningKey } from './keys.js';
import type { Pool } from './db.js';
import { makePgAdapter } from './adapter.js';
import { logoutPage, loggedOutPage, type Lang } from './views.js';
import { mfaGatedRoles } from './mfa-policy.js';
import { applyWorkforceAssignmentClaims, WorkforceAssignments } from './workforce-assignments.js';

/** Resource indicators must be absolute URIs (RFC 8707); the access-token `aud` claim is the friendly name `kiorly-api`. */
export const RESOURCE_INDICATOR = 'urn:kiorly:api';

/**
 * A client secret given by REFERENCE: `env:NAME` reads that variable; `aws-sm:` / `huawei-csms:` / bare paths read the variable the platform injects for
 * the secret (upper-cased, non-alphanumerics as `_`, the ECS/CCE convention). Unresolved = null: the client is not registered (fail closed).
 */
export function resolveSecretRef(ref: string | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!ref) return null;
  const m = /^env:([A-Z][A-Z0-9_]{1,127})$/.exec(ref);
  const name = m ? m[1]! : ref.replace(/^(aws-sm|huawei-csms):/, '').split('#')[0]!.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const v = env[name];
  return v && v.length >= 16 ? v : null;
}

/** Service clients (client_credentials only): no person, no redirect, no PKCE; a resource server lists which clients may get its scopes. */
const serviceOnly = (c: IdpConfig['clients'][number]) => c.grantTypes.length === 1 && c.grantTypes[0] === 'client_credentials';

export function buildClients(cfg: IdpConfig, secrets: NodeJS.ProcessEnv = process.env): ClientMetadata[] {
  return cfg.clients.flatMap((c) => {
    const e = c.environments.local;
    const confidential = c.type === 'confidential';
    const secret = e.clientSecretRef ? resolveSecretRef(e.clientSecretRef, secrets) : e.clientSecret;
    if (confidential && !secret) return []; // a referenced secret that does not resolve: the client does not exist here
    if (serviceOnly(c)) return [{ client_id: c.clientId, client_name: c.name, client_secret: secret, token_endpoint_auth_method: c.tokenEndpointAuthMethod ?? 'client_secret_basic', grant_types: ['client_credentials'], response_types: [], redirect_uris: [] } as ClientMetadata]; // resource scopes are granted by the resource server (getResourceServerInfo), never listed as client OIDC scopes
    const env = e;
    return [{
      client_id: c.clientId,
      client_name: c.name,
      ...(confidential ? { client_secret: secret } : {}),
      token_endpoint_auth_method: confidential ? (c.tokenEndpointAuthMethod ?? 'client_secret_basic') : 'none',
      redirect_uris: env.redirectUris,
      post_logout_redirect_uris: env.postLogoutRedirectUris,
      grant_types: c.grantTypes,
      response_types: ['code'],
      scope: c.scopes.join(' '),
      application_type: c.applicationType ?? 'web',
      id_token_signed_response_alg: 'RS256',
      ...(env.backchannelLogoutUri
        ? { backchannel_logout_uri: env.backchannelLogoutUri, backchannel_logout_session_required: true }
        : {}),
    } as ClientMetadata];
  });
}

/** Origins that may call the IdP from a browser: the origins of every registered client's redirect and post-logout URIs. */
export function corsAllowList(clients: ClientMetadata[]): Set<string> {
  const out = new Set<string>();
  for (const c of clients) {
    for (const u of [...(c.redirect_uris ?? []), ...(c.post_logout_redirect_uris ?? [])]) {
      try { const o = new URL(u); if (o.protocol === 'http:' || o.protocol === 'https:') out.add(o.origin); } catch { /* custom scheme (native app): no browser origin */ }
    }
  }
  return out;
}

export interface ProviderDeps {
  cfg: IdpConfig; pool: Pool; accounts: Accounts; key: SigningKey; issuer: string;
  /** KX_COOKIE_KEYS (public DEV deployments); absent = the published local-only keys. */
  cookieKeys?: string[];
  /** KA-09: active memberships as hints for the `kx_orgs` claim (scope kx_org only). */
  orgClaims?: (sub: string) => Promise<Array<{ org_id: string; role_hint: string }>>;
}

export function createProvider(deps: ProviderDeps): Provider {
  const { cfg, pool, accounts, key, issuer, orgClaims } = deps;
  const workforce = new WorkforceAssignments({ pool });
  const L = cfg.tokenLifetimes;
  const claims: Record<string, string[]> = {};
  for (const s of cfg.scopes) claims[s.name] = s.claims;
  const aud = cfg.defaultAudience;
  /** Service resource servers (an `indicator` and a `clients` allow-list in idp.json), e.g. kiorly-radiology for kiorly-platform-service. */
  const serviceResources = (cfg.resourceServers as Array<{ identifier: string; indicator?: string; scopes?: string[]; clients?: string[] }>).filter((r) => r.indicator && r.clients?.length).map((r) => ({ identifier: r.identifier, indicator: r.indicator!, scopes: r.scopes ?? [], clients: r.clients! }));
  const serviceClientIds = new Set(cfg.clients.filter(serviceOnly).map((c) => c.clientId));
  const serviceResourceFor = (clientId?: string) => serviceResources.find((r) => clientId && r.clients.includes(clientId))?.indicator;
  const allScopes = cfg.scopes.map((s) => s.name).join(' ');
  const langOf = (ctx: { oidc?: { params?: { ui_locales?: unknown } } }): Lang =>
    String(ctx.oidc?.params?.ui_locales ?? '').startsWith('ar') ? 'ar' : 'en';

  // eslint-disable-next-line prefer-const
  let provider: Provider;
  const configuration: Configuration = {
    adapter: makePgAdapter(pool),
    clients: buildClients(cfg),
    jwks: { keys: [key.privateJwk as never] },
    cookies: { keys: deps.cookieKeys?.length ? deps.cookieKeys : ['kx-dev-cookie-key-1-not-a-secret', 'kx-dev-cookie-key-2-not-a-secret'] },
    claims,
    scopes: cfg.scopes.map((s) => s.name),
    conformIdTokenClaims: false,
    pkce: { required: () => true },
    // `intent=register|login` (which tab the Passport opens on) and `return_to` (where Go back returns to; validated against the client's registered URIs when used)
    extraParams: ['intent', 'return_to'],
    ttl: {
      AccessToken: L.accessTokenSeconds,
      IdToken: L.idTokenSeconds,
      AuthorizationCode: L.authorizationCodeSeconds,
      RefreshToken: L.refreshTokenDays * 86400,
      Grant: L.refreshTokenDays * 86400,
      Session: L.sessionDays * 86400,
      Interaction: L.interactionSeconds,
    },
    rotateRefreshToken: () => true, // KA-04: rotation; reuse of a rotated token revokes the whole grant
    issueRefreshToken: async (_ctx, client) => client.grantTypeAllowed('refresh_token'),
    findAccount: async (_ctx, id) => {
      const a = await accounts.findBySub(id);
      if (!a) return undefined;
      // ID token and userinfo: identity claims, plus the organisation hints (kx_orgs with product types) when scope kx_org was granted, so a product that
      // verifies only the ID token (Kiorly Radiology and Dental, staff app) sees them too; oidc-provider still filters every claim by the granted scopes
      return {
        accountId: a.sub,
        claims: async (_use: string, scope: string) => {
          const base = { ...identityClaims(a) } as Record<string, unknown>;
          // FINAL-GAP-04: structured seats from Passport SoR (not flat-role derivation).
          applyWorkforceAssignmentClaims(base, await workforce.claimsForToken(a.sub, a.roles));
          if (orgClaims && String(scope ?? '').split(' ').includes('kx_org')) {
            base.kx_orgs = await orgClaims(a.sub);
          }
          return base as never;
        },
      };
    },
    extraTokenClaims: async (_ctx, token) => {
      // G-XP-01: a service token says how it was granted; the Radiology partner API (contracts 1.35.0) accepts only client-credentials tokens
      if ((token as { kind?: string }).kind === 'ClientCredentials') return { gty: 'client_credentials' };
      const accountId = (token as { accountId?: string }).accountId;
      if (!accountId || (token as { kind?: string }).kind !== 'AccessToken') return undefined;
      const a = await accounts.findBySub(accountId);
      if (!a) return undefined;
      const { sub: _sub, ...rest } = identityClaims(a); // sub is set by the library
      void _sub;
      // email and email_verified travel only to a client that asked for the `email` scope (data minimisation); an unverified address never appears (identityClaims)
      if (!String((token as { scope?: string }).scope ?? '').split(' ').includes('email')) { delete rest.email; delete rest.email_verified; }
      const sid = (token as { sid?: string }).sid;
      const out: Record<string, unknown> = sid ? { ...rest, sid } : { ...rest }; // sid lets products match back-channel logout tokens
      // KA-10: assurance signal (acr/amr/auth_time) from the login session; products require acr=mfa for money/clinical/ops actions
      const sessionUid = (token as { sessionUid?: string }).sessionUid;
      const session = sessionUid ? await provider.Session.findByUid(sessionUid) : undefined;
      if (session) {
        if (session.acr) out.acr = session.acr;
        if (session.amr) out.amr = session.amr;
        if (session.loginTs) out.auth_time = session.loginTs;
      }
      // MFA-required roles only travel in a token whose session passed the second factor (refresh after a role was added mid-session)
      const gate = mfaGatedRoles(a.roles, (cfg.mfaPolicy as { requiredForRoles: string[] }).requiredForRoles, out.acr, cfg.stepUp.acr.mfa);
      if (gate.withheld.length) { out.kx_roles = gate.roles; out.kx_mfa_required = true; }
      // FINAL-GAP-04 / R-06: structured seats from Passport SoR, filtered to roles that travel after MFA gate
      const traveling = Array.isArray(out.kx_roles) ? (out.kx_roles as string[]) : gate.roles;
      applyWorkforceAssignmentClaims(out, await workforce.claimsForToken(a.sub, traveling));
      // KA-09: membership hints only when the client asked for scope kx_org (no clinical data, ADR-013)
      const scope = String((token as { scope?: string }).scope ?? '');
      if (orgClaims && scope.split(' ').includes('kx_org')) out.kx_orgs = await orgClaims(accountId);
      return out;
    },
    interactions: { url: (_ctx, interaction) => `/interaction/${interaction.uid}` },
    features: {
      devInteractions: { enabled: false },
      introspection: { enabled: true },
      revocation: { enabled: true },
      backchannelLogout: { enabled: true },
      rpInitiatedLogout: {
        enabled: true,
        logoutSource: async (ctx, form) => {
          ctx.type = 'html';
          const hinted = typeof (ctx as { oidc?: { params?: { id_token_hint?: unknown } } }).oidc?.params?.id_token_hint === 'string';
          ctx.body = logoutPage(langOf(ctx as never), form, hinted);
        },
        postLogoutSuccessSource: async (ctx) => {
          ctx.type = 'html';
          ctx.body = loggedOutPage(langOf(ctx as never));
        },
      },
      clientCredentials: { enabled: true }, // G-XP-01 2b-A: only clients whose grant_types include it (the service identities) can use it
      resourceIndicators: {
        enabled: true,
        defaultResource: (_ctx, client) => serviceResourceFor(client?.clientId) ?? RESOURCE_INDICATOR,
        useGrantedResource: () => true,
        getResourceServerInfo: async (_ctx, resourceIndicator, client) => {
          const rs = serviceResources.find((r) => r.indicator === resourceIndicator);
          if (rs) { // a service resource: only its listed clients, only its scopes, short-lived token
            if (!client || !rs.clients.includes(client.clientId)) throw new errors.InvalidTarget('resource not allowed for this client');
            return { scope: rs.scopes.join(' '), audience: rs.identifier, accessTokenFormat: 'jwt', accessTokenTTL: Math.min(L.accessTokenSeconds, 900), jwt: { sign: { alg: 'RS256' } } };
          }
          if (resourceIndicator !== RESOURCE_INDICATOR) throw new errors.InvalidTarget('unknown resource');
          if (client && serviceClientIds.has(client.clientId)) throw new errors.InvalidTarget('a service identity has no access to the Kiorly API resource');
          return { scope: allScopes, audience: aud, accessTokenFormat: 'jwt', accessTokenTTL: L.accessTokenSeconds, jwt: { sign: { alg: 'RS256' } } };
        },
      },
    },
    renderError: async (ctx, out) => {
      ctx.type = 'application/json';
      ctx.body = out;
    },
  };
  provider = new Provider(issuer, configuration);
  // CORS allow-list. The library answers a CORS request with the caller's Origin and only withdraws it once a registered client is known and
  // refuses the origin (shared/cors.js); a request that fails BEFORE a client is known (no or invalid bearer token on /me, bad introspection input)
  // therefore reflected any Origin. Strip every CORS header unless the Origin is one of the origins of the registered clients' redirect and
  // post-logout URIs (derived from the same registry-generated client config, never typed here).
  const allowed = corsAllowList(configuration.clients as ClientMetadata[]);
  provider.use(async (ctx, next) => {
    await next();
    const origin = ctx.get('origin');
    if (origin && !allowed.has(origin)) {
      for (const h of ['Access-Control-Allow-Origin', 'Access-Control-Allow-Credentials', 'Access-Control-Allow-Methods', 'Access-Control-Allow-Headers', 'Access-Control-Expose-Headers', 'Access-Control-Max-Age']) ctx.remove(h);
    }
  });
  return provider;
}
