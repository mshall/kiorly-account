import { EmailVerification } from './email.js';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type Provider from 'oidc-provider';
import { createOtpChannelFromEnv, genericStatusBody, HttpMessagingTransport, isRealOtp, LogChannel, providerEnv, signedWebhookHeaders, type OtpChannel } from '@kiorly/otp-sender';
import { DeliveryStatus } from './delivery.js';
import { loadIdpConfig, loadSeedUsers, BRAND_FILES, brandBytes, REPO_ROOT, type IdpConfig, type RuntimeOptions, type SeedUser } from './config.js';
import { assertRecoveryEnvSafeAtStartup, createPassportIdpPersistence } from '@kiorly/idp-provider';
import { createPool, migrate, type Pool } from './db.js';
import { IdpControlPlane } from './idp-control-plane.js';
import { Accounts } from './accounts.js';
import { Audit } from './audit.js';
import { requestStats } from '@kiorly/engines';
import { loadOrCreateSigningKey, type SigningKey } from './keys.js';
import { OtpService } from './otp.js';
import { Passkeys } from './passkeys.js';
import { PasskeyNotices } from './passkey-notices.js';
import { createProvider } from './provider.js';
import { LogoutDispatcher } from './logout.js';
import { handleInteraction } from './interactions.js';
import { handleApi, revokeAllSessions, revokeOtherSessions, type ApiDeps } from './api.js';
import { DevInbox, Notifier, TeeChannel } from './notify.js';
import { COMMS_OTP_FLAG, HubOtpChannel, hubOtpConfigFromEnv } from './comms-otp.js';
import { KeycloakPhoneOtpBridge } from './keycloak-phone-otp-bridge.js';
import { Events } from './events.js';
import { Totp } from './totp.js';
import { TotpFirstFactor } from './totp-first-factor.js';
import { MfaPolicy } from './mfa-policy.js';
import { SigninLimits } from './signin-limits.js';
import { Guardianship } from './guardian.js';
import { AccountLinking } from './links.js';
import { PhoneChange } from './phone-change.js';
import { Orgs } from './orgs.js';
import { Federation } from './federation.js';
import { Scim } from './scim.js';
import { FakeUpstreamIdp } from './fake-upstream.js';
import type { Ctx } from './services.js';
import { configureViews, notFoundPage } from './views.js';
import { send, redirect, readBody, setNativeFormActionSchemes } from './http.js';
import { deploymentFromEnv, HttpError } from './services.js';
import { purgeExpired } from './adapter.js';
import { PASSPORT_CLIENT_ID, handleAccountUi } from './account-ui.js';
import { ActivityStore } from './activity/store.js';
import { ActivityService } from './activity/service.js';
import { createActivityApiFromEnv, handleActivityApi } from './activity/routes.js';

export interface DevIdp {
  server: http.Server;
  provider: Provider;
  pool: Pool;
  issuer: string;
  port: number;
  otpChannel: OtpChannel;
  otp: OtpService;
  inbox: DevInbox;
  events: Events;
  upstream?: FakeUpstreamIdp;
  ctx: Ctx;
  testNumbers: string[];
  seedUsers: SeedUser[];
  key: SigningKey;
  /** E48: the auth event log, sealed by the engines auditChain. */
  audit: Audit;
  /** E50: this process's per-route request statistics (engines requestStats). */
  stats: requestStats.ApiStats;
  /** FINAL-GAP-02 / CLOSE-013: durable IdP persistence (bindings for coexistence verifier). */
  idpPersistence: Awaited<ReturnType<typeof createPassportIdpPersistence>>;
  idpControlPlane: IdpControlPlane;
  close(): Promise<void>;
}

const readRaw = async (req: http.IncomingMessage): Promise<string> => (await readBody(req)).toString('utf8');

export interface CreateAppOptions {
  runtime: RuntimeOptions;
  cfg?: IdpConfig;
  seedUsers?: SeedUser[];
  otpChannel?: OtpChannel;
  /** Provider env (SMS_MODE, WHATSAPP_MODE, ...). Defaults to process.env; tests inject it. */
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** Override OTP policy numbers, e.g. for fast tests. */
  quiet?: boolean;
  /** Epoch-seconds clock for tests (TOTP windows, guardian expiry, invitation expiry). Defaults to real time. */
  now?: () => number;
  /** Separate clock for TOTP windows so tests can step through many 30 s windows without ageing bearer tokens. */
  totpNow?: () => number;
}

export async function createApp(o: CreateAppOptions): Promise<DevIdp> {
  const rt = o.runtime;
  const cfg = o.cfg ?? loadIdpConfig();
  // The Passport web UI is served by this process: its redirect URIs follow the issuer origin (tests/E2E run on other ports).
  const passportClient = cfg.clients.find((c) => c.clientId === PASSPORT_CLIENT_ID);
  if (passportClient) {
    passportClient.environments.local.redirectUris = [`${rt.issuer}/account/callback`];
    passportClient.environments.local.postLogoutRedirectUris = [`${rt.issuer}/account`];
    // oidc-provider only puts `sid` in tokens for clients with a back-channel logout URI. The SPA has no server, so the IdP accepts
    // (and ignores) the logout token itself; the SPA notices a revoked session through a 401 on its next API call.
    passportClient.environments.local.backchannelLogoutUri ??= `${rt.issuer}/account/backchannel-logout`;
  }
  // ADR-038: Kiorly Home is a server-less SPA too and calls GET /api/workspaces with its own access token, which needs the `sid` claim.
  const homeClient = cfg.clients.find((c) => c.clientId === 'kiorly-home');
  if (homeClient) homeClient.environments.local.backchannelLogoutUri ??= `${rt.issuer}/account/backchannel-logout`;
  configureViews({ hosted: rt.publicMode === true, termsUrl: (o.env ?? process.env).KX_TERMS_URL ?? '', privacyUrl: (o.env ?? process.env).KX_PRIVACY_URL ?? '' });
  setNativeFormActionSchemes(cfg.clients.flatMap((c) => [...c.environments.local.redirectUris, ...c.environments.local.postLogoutRedirectUris]));
  const seedUsers = o.seedUsers ?? loadSeedUsers(undefined, { totp: rt.publicMode ? 'none' : 'local' });
  const seedNumbers = seedUsers.map((u) => u.phone);
  /** Numbers for which the demo OTP 000000 is accepted. Empty when the bypass is off (public DEV deployment default). */
  // KX_DEV_OTP_BYPASS_PHONES (comma separated, E.164) narrows the bypass to those numbers, so a hosted test environment can offer a fixed
  // code for its patient personas without ever accepting it for ops or staff numbers. Unset = every seeded number (local default).
  const only = ((o.env ?? process.env).KX_DEV_OTP_BYPASS_PHONES ?? '').split(',').map((n) => n.trim()).filter(Boolean);
  const testNumbers = rt.devOtpBypass === false ? [] : only.length ? seedNumbers.filter((n) => only.includes(n)) : seedNumbers;
  const pool = createPool(rt.databaseUrl, rt.schema);
  await migrate(pool, rt.schema);
  const idpPersistence = await createPassportIdpPersistence(pool, { ensureSchema: false });
  const accounts = new Accounts(pool);
  await accounts.seed(seedUsers, { hosted: rt.publicMode === true });
  const audit = new Audit(pool);
  const key = await loadOrCreateSigningKey(pool);
  const now = o.now ?? (() => Math.floor(Date.now() / 1000));
  // Messaging is MOCKED: OTPs are logged (injected/log channel) AND written to the DB dev inbox (GET /dev/inbox).
  // REAL providers (SMS_MODE / WHATSAPP_MODE=real): OTP and notifications go out through the generic HTTP providers only. The dev inbox,
  // the log channel (which prints codes) and the dev simulators are all disabled, so no code is ever logged or readable over HTTP.
  const env = o.env ?? process.env;
  const realMessaging = isRealOtp(env);
  const delivery = new DeliveryStatus(pool, env);
  const inbox = new DevInbox(pool);
  const onSent = (s: { channel: string; providerRef: string; phone: string }) => delivery.recordSent(s.channel, s.providerRef, s.phone).catch(() => undefined);
  const legacyOtp = realMessaging ? createOtpChannelFromEnv({ nodeEnv: rt.nodeEnv, env, onSent }) : (o.otpChannel ?? new LogChannel((l) => { if (!o.quiet) console.log(l); }));
  // ADR-101 F4b: flag account.otp_via_hub (off by default; KX_FLAG_ACCOUNT_OTP_VIA_HUB overrides) sends codes through the Kiorly hub, the legacy channel as fallback
  const otpViaHub = env.KX_FLAG_ACCOUNT_OTP_VIA_HUB !== undefined ? env.KX_FLAG_ACCOUNT_OTP_VIA_HUB === 'true' : cfg.flags[COMMS_OTP_FLAG] ?? false;
  const hubCfg = otpViaHub ? hubOtpConfigFromEnv(env) : null;
  if (otpViaHub && !hubCfg && !o.quiet) console.warn('[otp] account.otp_via_hub is on but KIORLY_COMMS_URL, KIORLY_COMMS_PRODUCT_KEY or KIORLY_COMMS_SECRET_REF is missing: the legacy OTP channel stays');
  const primaryOtp: OtpChannel = hubCfg ? new HubOtpChannel(pool, hubCfg, legacyOtp) : legacyOtp;
  const otpChannel = realMessaging ? primaryOtp : new TeeChannel(primaryOtp, inbox.otpChannel());
  const notifier = new Notifier(inbox, realMessaging && providerEnv('WHATSAPP', env).mode === 'real' ? { transport: new HttpMessagingTransport('WHATSAPP', providerEnv('WHATSAPP', env)), onSent } : undefined);
  const otp = new OtpService(pool, cfg, otpChannel, { nodeEnv: rt.nodeEnv, testNumbers });
  const dispatcher = new LogoutDispatcher(rt.issuer, key, cfg, o.fetchImpl);
  const events = new Events(pool);
  const hooks: Ctx['hooks'] = { revokeSessions: async () => undefined };
  const deployment = deploymentFromEnv(env, rt.issuer);
  // R9-02: refuse synthetic isolation flags / deterministic attestation secrets in shared envs.
  assertRecoveryEnvSafeAtStartup({
    deploymentEnvironment: deployment.environment,
    processEnv: env,
  });
  const activityStore = new ActivityStore(pool);
  const activityService = new ActivityService(activityStore, audit, () => new Date(now() * 1000));
  hooks.captureActivityContext = (input) => activityService.captureInteractiveContext(input);
  const activityApi = createActivityApiFromEnv({
    store: activityStore,
    audit,
    env,
    now: () => new Date(now() * 1000),
  });
  const ctx: Ctx = { pool, cfg, accounts, audit, events, notifier, key, issuer: rt.issuer, dispatcher, now, hooks, deployment };
  const serviceKeys = new Map<string, string>();
  try {
    const raw = (env.KX_IDP_SERVICE_KEYS ?? '').trim();
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(parsed)) if (k && v) serviceKeys.set(k, v);
    }
  } catch {
    if (!o.quiet) console.warn('[idp] KX_IDP_SERVICE_KEYS is not valid JSON; S2S attestation disabled');
  }
  const allowInsecureLoopback = rt.nodeEnv !== 'production' && rt.publicMode !== true;
  const idpControlPlane = new IdpControlPlane(ctx, idpPersistence, serviceKeys, allowInsecureLoopback, env);
  const orgs = new Orgs(ctx);
  const provider = createProvider({ cfg, pool, accounts, key, issuer: rt.issuer, cookieKeys: rt.cookieKeys, orgClaims: (sub) => orgs.claimsFor(sub) });
  provider.proxy = rt.trustProxy;
  // behind the origin router the header holds the real client address as its LAST entry (see http.ts clientIp)
  if (rt.trustProxy) (provider as unknown as { maxIpsCount: number }).maxIpsCount = 1;

  // KA-11: second fake upstream IdP (dev), only when the flag account.provider_sso is on
  const upstreams = new Map<string, FakeUpstreamIdp>();
  if (rt.providerSsoEnabled) {
    for (const u of cfg.federation.upstreams) {
      const idp = new FakeUpstreamIdp({ id: u.id, name: u.name, clientId: u.local.clientId, clientSecret: u.local.clientSecret, users: u.local.users, redirectUris: [`${rt.issuer}/federation/callback`] });
      await idp.start(rt.upstreamPort);
      upstreams.set(u.id, idp);
    }
  }
  const federation = new Federation(ctx, rt.providerSsoEnabled, upstreams, o.fetchImpl);
  const totp = new Totp(pool, cfg, o.totpNow ?? now);
  const scim = new Scim(ctx);
  const mfaPolicy = new MfaPolicy(ctx);
  const totpFirst = new TotpFirstFactor(pool, cfg, accounts, mfaPolicy, rt.cookieKeys?.[0] ?? rt.issuer, o.totpNow ?? now);
  const signinLimits = new SigninLimits(ctx);
  otp.limitsSource = () => signinLimits.effective();
  const svc = { guardian: new Guardianship(ctx), linking: new AccountLinking(ctx, otp), phoneChange: new PhoneChange(ctx, otp, inbox), orgs, totp, mfaPolicy, signinLimits, federation, scim, email: new EmailVerification(pool, inbox, audit, now) };
  const origin = new URL(rt.issuer);
  const passkeyNotices = new PasskeyNotices(accounts, audit, notifier, inbox);
  const passkeys = new Passkeys(pool, { id: origin.hostname, name: cfg.passwordless.passkeys.rpName, origin: origin.origin }, {
    suspended: async (sub, credentialId, reason) => { await audit.record('passkey.clone_suspected', sub, { reason, credential: credentialId.slice(0, 8) }); await passkeyNotices.notify(sub, 'passkey_suspended', credentialId, { reason }); },
  });
  idpControlPlane.setPasskeys(passkeys);
  const suppressedSessions = new Set<string>();

  // Single code path for back-channel logout: RP-initiated logout (built-in feature) also goes through our dispatcher.
  const ClientCls = provider.Client as unknown as { prototype: { backchannelLogout: (sub: string, sid: string) => Promise<void>; clientId: string } };
  ClientCls.prototype.backchannelLogout = async function (this: { clientId: string }, sub: string, sid: string) {
    const r = await dispatcher.send(this.clientId, 'session.revoked', sub, sid);
    if (r && !r.ok) throw new Error(`back-channel logout to ${this.clientId} failed (${r.status ?? r.error})`);
  };

  provider.on('authorization.success', (ctx) => {
    const s = ctx.oidc.session;
    if (!s?.accountId) return;
    pool.query(
      `INSERT INTO session_meta (session_uid, sub, user_agent, ip) VALUES ($1,$2,$3,$4)
       ON CONFLICT (session_uid) DO UPDATE SET last_seen_at=now()`,
      [s.uid, s.accountId, String(ctx.get('user-agent') ?? '').slice(0, 200), ctx.ip],
    ).catch(() => undefined);
  });
  provider.on('end_session.success', (ctx) => {
    const sub = ctx.oidc.session?.accountId;
    void audit.record('logout.rp_initiated', sub ?? null, {}).catch(() => undefined);
  });
  provider.on('server_error', (_ctx, err) => { if (!o.quiet) console.error('[dev-idp] server_error', err); });

  const stats = new requestStats.ApiStats();
  // FINAL-GAP-08 / R9-04: Passport-mediated Keycloak phone OTP bridge (OFF unless KEYCLOAK_PHONE_OTP_BRIDGE=1).
  // Completes via authoritative Passport account / binding resolution — never client-supplied ownership of subjects.
  const keycloakPhoneOtpBridge = new KeycloakPhoneOtpBridge({
    audit,
    trustProxy: rt.trustProxy,
    activated: env.KEYCLOAK_PHONE_OTP_BRIDGE === '1',
    sessionSecret: env.KEYCLOAK_PHONE_OTP_SESSION_SECRET,
    spiKey: env.KEYCLOAK_PHONE_OTP_SPI_KEY,
    processEnv: env,
    db: pool,
    resolveCanonicalIdentity: async ({ phone, clientCanonicalSub, clientKeycloakSubject }) => {
      const account = await accounts.findByPhone(phone);
      if (clientCanonicalSub && account && clientCanonicalSub !== account.sub) {
        return {
          ok: false as const,
          reason: 'canonical_sub_mismatch' as const,
          message: {
            en: 'Client-supplied canonical subject does not match Passport SoR for this phone.',
            ar: 'معرّف الهوية المُرسل من العميل لا يطابق سجل جواز السفر لهذا الهاتف.',
          },
        };
      }
      if (clientCanonicalSub && !account) {
        return {
          ok: false as const,
          reason: 'client_canonical_untrusted' as const,
          message: {
            en: 'Client-supplied canonical subject is not accepted as ownership proof.',
            ar: 'معرّف الهوية المُرسل من العميل غير مقبول كإثبات ملكية.',
          },
        };
      }
      let canonicalSub = account?.sub;
      if (!canonicalSub) {
        // Synthetic / first-seen consumer path: mint server-side only (never from client body).
        const created = await accounts.create(phone, 'en', null);
        canonicalSub = created.sub;
      }
      const issuer =
        env.KEYCLOAK_ISOLATED_ISSUER?.trim() || 'http://127.0.0.1:8088/realms/kiorly-consumer';
      const existing = await idpPersistence.registry.listBindings(canonicalSub);
      const kc = existing.find((b) => b.provider === 'keycloak' && b.status === 'active' && b.issuer === issuer);
      if (clientKeycloakSubject && kc && clientKeycloakSubject !== kc.subject) {
        return {
          ok: false as const,
          reason: 'keycloak_subject_mismatch' as const,
          message: {
            en: 'Client-supplied Keycloak subject does not match Passport binding.',
            ar: 'معرّف Keycloak المُرسل من العميل لا يطابق الربط في جواز السفر.',
          },
        };
      }
      if (clientKeycloakSubject && !kc) {
        return {
          ok: false as const,
          reason: 'client_keycloak_subject_untrusted' as const,
          message: {
            en: 'Client-supplied Keycloak subject is not accepted as ownership proof.',
            ar: 'معرّف Keycloak المُرسل من العميل غير مقبول كإثبات ملكية.',
          },
        };
      }
      const keycloakSubject = kc?.subject ?? `kc-otp-${canonicalSub.slice(0, 8)}`;
      if (!kc) {
        const existingIdentity = await idpPersistence.registry.get(canonicalSub);
        if (!existingIdentity) {
          await idpPersistence.registry.createIdentity({ sub: canonicalSub });
        }
        await idpPersistence.registry.linkBinding(canonicalSub, {
          issuer,
          subject: keycloakSubject,
          provider: 'keycloak',
          status: 'active',
        });
      }
      return {
        ok: true as const,
        canonicalSub,
        keycloakSubject,
        keycloakIssuer: issuer,
        source: account ? ('passport_account' as const) : ('server_minted' as const),
      };
    },
  });
  const apiDeps: ApiDeps = {
    provider, pool, accounts, dispatcher, passkeys, passkeyNotices, audit, key, issuer: rt.issuer,
    audience: cfg.defaultAudience, passkeysEnabled: rt.passkeysEnabled, passkeySigninEnabled: rt.passkeySigninEnabled, stepUpAltFactorsEnabled: rt.stepUpAltFactorsEnabled, totpFirstFactorEnabled: rt.totpFirstFactorEnabled, phoneChangeEnabled: rt.phoneChangeEnabled !== false, totpFirst, i18nSupport: rt.i18nSupport, suppressedSessions,
    cfg, svc, ctx, trustProxy: rt.trustProxy, now, stats, idpPersistence, idpControlPlane,
    keycloakPhoneOtpBridge,
    activityApi,
  };
  hooks.revokeSessions = (sub) => revokeAllSessions(apiDeps, sub);
  hooks.revokeOtherSessions = (sub, keep) => revokeOtherSessions(apiDeps, sub, keep);
  const iDeps = { provider, accounts, otp, passkeys, passkeyNotices, audit, passkeysEnabled: rt.passkeysEnabled, passkeySigninEnabled: rt.passkeySigninEnabled, totpFirstFactorEnabled: rt.totpFirstFactorEnabled, totpFirst, i18nSupport: rt.i18nSupport, trustProxy: rt.trustProxy, pool, cfg, totp, mfaPolicy, federation };

  const swBrowser = path.join(REPO_ROOT, 'node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js');
  const swScript = readFileSync(swBrowser, 'utf8');
  const providerCb = provider.callback();

  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', rt.issuer);
      const p = url.pathname;
      // E50: per-route latency and 5xx counts for the availability SLO (probes and the operator SLO and audit routes themselves are not counted)
      const t0 = performance.now();
      if (p !== '/healthz' && !p.startsWith('/api/ops/')) res.once('finish', () => stats.record(req.method ?? 'GET', p, res.statusCode, performance.now() - t0));
      res.setHeader('x-robots-tag', 'noindex, nofollow'); // Passport is never indexed (every response, also the provider's own pages)
      try {
        if (p === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600', 'x-robots-tag': 'noindex, nofollow' }); return void res.end('User-agent: *\nDisallow: /\n'); }
        if (p === '/healthz') return send(res, 200, { status: 'ok', env: 'dev-only', providers: { sms: providerEnv('SMS', env).mode, whatsapp: providerEnv('WHATSAPP', env).mode }, issuer: rt.issuer, upstream_issuer: [...upstreams.values()][0]?.issuer ?? null });
        // what product APIs (Pharmacy, Lab) may know about the MFA policy: per organisation type and role hint only, no person or organisation
        if (p === '/.well-known/kiorly-mfa-policy' && req.method === 'GET') return send(res, 200, await mfaPolicy.publicCoverage());
        // dev inbox / event outbox for E2E tests (mock messaging, CLAUDE.md founder decision); dev IdP never runs in production
        // provider delivery-status webhooks (SMS / WhatsApp): HMAC verified, idempotent, forward-only statuses; reachable in every mode
        if ((p === '/webhooks/sms' || p === '/webhooks/whatsapp') && req.method === 'POST') {
          const raw = await readRaw(req);
          const r = await delivery.handleWebhook(p.slice('/webhooks/'.length), raw, req.headers);
          return r ? send(res, 200, r) : send(res, 401, { error: 'invalid_signature' });
        }
        if (rt.devEndpoints === false && p.startsWith('/dev/')) return send(res, 404, { error: 'not_found' });
        if (realMessaging && (p.startsWith('/dev/inbox') || p.startsWith('/dev/webhooks') || p.startsWith('/dev/delivery-status') || p === '/dev/reset-rate-limits')) return send(res, 404, { error: 'not_found' });
        if (p === '/dev/delivery-status' && req.method === 'GET') return send(res, 200, { statuses: await delivery.list() });
        if (p === '/dev/webhooks/simulate' && req.method === 'POST') {
          // DEV: deliver a SIGNED status webhook for a dev-inbox message through the same verified handler a real provider hits
          const body = JSON.parse((await readRaw(req)) || '{}') as { providerRef?: string; state?: string };
          const status = ({ DELIVERED: 'delivered', READ: 'read', FAILED: 'failed' } as Record<string, 'delivered' | 'read' | 'failed'>)[String(body.state ?? '').toUpperCase()];
          const ref = String(body.providerRef ?? '');
          const m = /^mock_(whatsapp|sms)_\d+$/.exec(ref);
          if (!status || !m) return send(res, 400, { error: 'invalid_request' });
          const kind = m[1].toUpperCase() as 'SMS' | 'WHATSAPP';
          const payload = genericStatusBody(ref, status, status === 'failed' ? 'SIMULATED_FAILURE' : undefined);
          const r = await delivery.handleWebhook(m[1], payload, signedWebhookHeaders(providerEnv(kind, env).webhookSecret, payload));
          return send(res, r ? 200 : 401, r ?? { error: 'invalid_signature' });
        }
        if (p === '/dev/inbox' && req.method === 'GET') {
          const q = url.searchParams;
          return send(res, 200, { messages: await inbox.list({ to: q.get('to') ?? undefined, channel: q.get('channel') ?? undefined, template: q.get('template') ?? undefined, afterId: Number(q.get('after') ?? 0) || undefined }) });
        }
        if (p === '/dev/inbox' && req.method === 'DELETE') { await inbox.clear(); return send(res, 200, { ok: true }); }
        if (p === '/dev/events' && req.method === 'GET') return send(res, 200, { events: await events.list(Number(url.searchParams.get('after') ?? 0) || 0, url.searchParams.get('type') ?? undefined) });
        // KA-11: upstream IdP redirects the browser here; we verify server-side, then resume the interaction
        if (p === '/federation/callback' && req.method === 'GET') {
          try {
            if (url.searchParams.get('error')) return send(res, 400, { error: 'upstream_error', detail: url.searchParams.get('error') });
            const uid = await federation.callback(url.searchParams.get('state') ?? '', url.searchParams.get('code') ?? '');
            return redirect(res, `/interaction/${uid}/federate/done`);
          } catch (e) {
            if (e instanceof HttpError) return send(res, e.status, { error: e.code, ...e.extra });
            throw e;
          }
        }
        // browsers and crawlers ask for these two at the root before reading any <link>: answer with the brand files instead of a 404
        if ((p === '/favicon.ico' || p === '/apple-touch-icon.png') && (req.method === 'GET' || req.method === 'HEAD')) {
          res.writeHead(200, { 'content-type': p === '/favicon.ico' ? 'image/x-icon' : 'image/png', 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' });
          return void res.end(req.method === 'HEAD' ? undefined : brandBytes(p.slice(1)));
        }
        if (p.startsWith('/static/brand/')) {
          const name = p.slice('/static/brand/'.length);
          const type = Object.prototype.hasOwnProperty.call(BRAND_FILES, name) ? BRAND_FILES[name] : undefined;
          if (!type) return send(res, 404, { error: 'not_found' });
          res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' });
          return void res.end(brandBytes(name));
        }
        if (p === '/static/simplewebauthn-browser.js') return send(res, 200, swScript, { 'content-type': 'application/javascript' });
        if (p === '/dev/reset-rate-limits' && req.method === 'POST') { await otp.resetRateLimits(); return send(res, 200, { ok: true }); }
        if (p === '/account' || p.startsWith('/account/')) return await handleAccountUi(rt.issuer, req, res, p, rt.i18nSupport);
        if (p.startsWith('/interaction/')) return await handleInteraction(iDeps, req, res, url);
        if (p === '/scim/v2' || p.startsWith('/scim/v2/')) return await scim.handle(req, res, url); // KA-11 SCIM 2.0 (org bearer token)
        if (p.startsWith('/api/')) return await handleApi(apiDeps, req, res, url);
        if (p === '/' && (req.method === 'GET' || req.method === 'HEAD')) { res.writeHead(302, { location: '/account' }); return void res.end(); }
        if (req.method === 'GET' && String(req.headers.accept ?? '').includes('text/html')) {
          // the provider answers unknown paths with a bare "Not Found": swap it for the branded page (browser navigations only)
          const origEnd = res.end.bind(res) as (...a: unknown[]) => unknown;
          (res as { end: unknown }).end = (chunk?: unknown, ...rest: unknown[]) => {
            if (res.statusCode === 404 && !res.headersSent && (chunk === undefined || String(chunk).trim() === 'Not Found')) {
              const ck = /(?:^|;\s*)kx-lang=(ar|en)/.exec(String(req.headers.cookie ?? ''));
              const lang = ck ? (ck[1] as 'ar' | 'en') : String(req.headers['accept-language'] ?? '').toLowerCase().startsWith('ar') ? 'ar' : 'en';
              const html = notFoundPage(lang);
              res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('content-length', Buffer.byteLength(html)); res.setHeader('cache-control', 'no-store');
              return origEnd(html);
            }
            return origEnd(chunk, ...rest);
          };
        }
        return providerCb(req, res);
      } catch (e) {
        if (!o.quiet) console.error('[dev-idp] unhandled', e);
        if (!res.headersSent) send(res, 500, { error: 'server_error' });
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(rt.port, rt.host ?? '127.0.0.1', resolve);
  });
  const port = (server.address() as { port: number }).port;
  const purge = setInterval(() => { void purgeExpired(pool).catch(() => undefined); void svc.guardian.expireDue().catch(() => undefined); void audit.seal().catch(() => undefined); }, 10 * 60_000); // E48 verify-then-seal every 10 minutes
  purge.unref();

  return {
    server, provider, pool, issuer: rt.issuer, port, otpChannel, otp, inbox, events, upstream: [...upstreams.values()][0], ctx, testNumbers, seedUsers, key, audit, stats,
    idpPersistence, idpControlPlane,
    close: async () => {
      clearInterval(purge);
      for (const u of upstreams.values()) await u.stop();
      await new Promise<void>((r) => server.close(() => r()));
      server.closeAllConnections?.();
      await pool.end();
    },
  };
}
