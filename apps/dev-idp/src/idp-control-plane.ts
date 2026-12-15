/**
 * Passport IdP control plane (CLOSE-009/010): system of record for provider configs, modes, approvals, synthetic migration.
 */
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import {
  type DurableIdpPersistence,
  IDP_APPROVAL_KINDS,
  IDP_APPROVAL_POLICY,
  MigrationEngine,
  assertModeTransition,
  checkIdpApprovalForExecution,
  discoveryUrlFor,
  findClientTrustFields,
  getAuthRoutingPolicy,
  hasIdentityProviderPermission,
  IDENTITY_PROVIDER_PERMISSIONS,
  isFounderOnlyIdpEnvironment,
  isValidConfigTransition,
  parseMultiProviderConfig,
  payloadDigest,
  REAL_USER_MIGRATION_GATE,
  safeFetchJson,
  summarizeCompatibility,
  planRollbackFromSnapshot,
  validateProviderDraft,
  parseAdminRecoveryConfig,
  validateAdminRecoveryConfig,
  runTransitionPreflight,
  runRecoveryDrill,
  executeAdministrativeRecovery,
  authorizeRecoveryWorkflow,
  defaultAdminRecoveryConfig,
  deriveRecoveryActorFromSession,
  deriveReadinessFromServerFacts,
  createDrillEvidenceRecord,
  evaluateSyntheticRecoveryIsolation,
  isDrillEvidenceValidForReadiness,
  runRecoveryReadinessProbes,
  PassportDbRecoveryDrillStore,
  PassportDbInfraAttestationStore,
  sharedEffectiveConfigCache,
  ADMIN_RECOVERY_POLICY_VERSION,
  type AdminRecoveryConfig,
  type DurableProviderRevision,
  type IdpApprovalKind,
  type IdpOperatingMode,
  type ProviderConfigBody,
  type RecoveryProbeReport,
  type RecoveryWorkflowActor,
  type RollbackConfigSnapshot,
  type SyntheticRecoveryIsolationResult,
} from '@kiorly/idp-provider';
import type { Account } from './accounts.js';
import { REPO_ROOT } from './config.js';
import { HttpError, nowDate, type Ctx, type Deployment } from './services.js';
import type { Pool } from './db.js';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { Passkeys } from './passkeys.js';

/** Server-verified session claims for recovery (FINAL-SEC-01) — never from request body. */
export interface RecoveryCallerSession {
  sub: string;
  acr?: string;
  amr?: string[];
  authTime?: number;
}

export const IDP_SERVICE_KEY_HEADER = 'x-kiorly-idp-service';
export const IDP_SERVICE_SECRET_HEADER = 'x-kiorly-idp-service-key';

export type IdpScope = { kind: 'environment' | 'market' | 'population'; key: string };

const CONFIG_ID_RE = /^IDPCFG-[0-9A-HJKMNP-TV-Z]{26}$/;
const APPROVAL_ID_RE = /^IDPAPR-[0-9A-HJKMNP-TV-Z]{26}$/;
const COHORT_ID_RE = /^IDPCOH-[0-9A-HJKMNP-TV-Z]{26}$/;
const JOB_ID_RE = /^MIGJ-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DIGEST_RE = /^[0-9a-f]{64}$/;

const SECRET_VALUE_KEYS = new Set([
  'password',
  'passwordhash',
  'otp',
  'otpsecret',
  'totpsecret',
  'secret',
  'clientsecret',
  'client_secret',
  'refreshtoken',
  'refresh_token',
  'recoverycode',
  'recovery_code',
  'recoverycodes',
  'signingkey',
  'signing_key',
  'privatekey',
  'private_key',
]);

/** Strip secret *values* from public control-plane payloads (defense in depth). Policy booleans like passwordMigration stay. */
function redactSecrets<T>(value: T): T {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = k.toLowerCase().replace(/[^a-z0-9_]/g, '');
    const looksSecretKey =
      SECRET_VALUE_KEYS.has(key) ||
      ((key.includes('password') || key.includes('otp') || key.includes('secret') || key.includes('refresh') || key.includes('recovery') || key.includes('signing') || key.includes('privatekey')) &&
        !key.includes('secretref') &&
        !key.includes('migration') &&
        !key.includes('transfer') &&
        !key.includes('claims') &&
        typeof v === 'string' &&
        v.length > 0);
    if (looksSecretKey && typeof v === 'string') continue;
    if (SECRET_VALUE_KEYS.has(key) && v != null && typeof v !== 'boolean' && typeof v !== 'number') continue;
    out[k] = redactSecrets(v);
  }
  return out as T;
}

function defaultScope(dep: Deployment): IdpScope {
  return { kind: 'environment', key: dep.environment };
}

function loadMultiProvider() {
  const raw = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config/idp.json'), 'utf8')) as { multiProvider?: unknown };
  return parseMultiProviderConfig(raw.multiProvider ?? { schemaVersion: 1, defaultOperatingMode: 'COGNITO_ONLY', scopes: [] });
}

function loadAdminRecoveryFromDisk(): AdminRecoveryConfig {
  const raw = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config/idp.json'), 'utf8')) as {
    multiProvider?: { adminRecovery?: unknown };
  };
  const envOverlay = process.env.KX_IDP_ADMIN_RECOVERY_JSON;
  if (envOverlay) {
    try {
      return parseAdminRecoveryConfig(JSON.parse(envOverlay));
    } catch {
      /* fall through to file */
    }
  }
  try {
    return parseAdminRecoveryConfig(raw.multiProvider?.adminRecovery);
  } catch {
    return defaultAdminRecoveryConfig();
  }
}

function configDigest(body: ProviderConfigBody): string {
  return payloadDigest(body);
}

function newId(prefix: string): string {
  return `${prefix}-${ulid()}`;
}

function refuseTrust(body: unknown): void {
  const fields = findClientTrustFields(body);
  if (fields.length) throw new HttpError(400, 'CLIENT_SUPPLIED_TRUST_FIELD', { fields });
}

function requirePerm(actor: Account, perm: (typeof IDENTITY_PROVIDER_PERMISSIONS)[keyof typeof IDENTITY_PROVIDER_PERMISSIONS]): void {
  if (!hasIdentityProviderPermission({ roles: actor.roles }, perm)) throw new HttpError(403, 'IDP_PERMISSION_DENIED', { permission: perm });
}

export class IdpControlPlane {
  private readonly mp = loadMultiProvider();
  private engine: MigrationEngine | null = null;
  private recoveryCfg = loadAdminRecoveryFromDisk();
  private readonly drillStore: PassportDbRecoveryDrillStore;
  private readonly infraAttestations: PassportDbInfraAttestationStore;
  private passkeys: Passkeys | null = null;
  private readonly processEnv: NodeJS.ProcessEnv | Record<string, string | undefined>;

  constructor(
    private readonly c: Ctx,
    readonly persistence: DurableIdpPersistence,
    private readonly serviceKeys: ReadonlyMap<string, string>,
    private readonly allowInsecureLoopback: boolean,
    processEnv: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  ) {
    this.processEnv = processEnv;
    this.drillStore = new PassportDbRecoveryDrillStore(persistence.db);
    this.infraAttestations = new PassportDbInfraAttestationStore(persistence.db);
  }

  /** Optional WebAuthn verifier for recovery assertions (wired from app after Passkeys exist). */
  setPasskeys(passkeys: Passkeys): void {
    this.passkeys = passkeys;
  }

  /** R9-02: explicit isolation controls + synthetic dataset + env verification. */
  private evaluateIsolation(): SyntheticRecoveryIsolationResult {
    return evaluateSyntheticRecoveryIsolation({
      deploymentEnvironment: this.c.deployment.environment,
      processEnv: this.processEnv,
      keycloakCutover: this.recoveryCfg.keycloakCutover,
      liveRealUserMigration: this.recoveryCfg.liveRealUserMigration,
    });
  }

  private isIsolatedRehearsal(): boolean {
    return this.evaluateIsolation().ok;
  }

  private requireIsolatedRehearsal(): void {
    const iso = this.evaluateIsolation();
    if (!iso.ok) throw new HttpError(403, iso.code, { reasons: iso.reasons, isolation: iso.version });
  }

  private infraAttestationSecret(): string {
    const fromEnv = String(this.processEnv.KX_IDP_RECOVERY_ATTESTATION_SECRET ?? '').trim();
    if (fromEnv) {
      // Deterministic fallback material must never be used as an explicit shared-env secret.
      if (fromEnv.startsWith('isolated-recovery-attest:')) {
        const iso = this.evaluateIsolation();
        if (!iso.ok || !iso.allowDeterministicAttestationFallback) {
          throw new HttpError(503, 'RECOVERY_ATTESTATION_SECRET_FORBIDDEN');
        }
      }
      return fromEnv;
    }
    // Deterministic fallback only when R9-02 isolation is fully verified — never in shared envs.
    const iso = this.evaluateIsolation();
    if (iso.ok && iso.allowDeterministicAttestationFallback) {
      return `isolated-recovery-attest:${this.c.deployment.environment}:${this.c.issuer}`;
    }
    throw new HttpError(503, 'RECOVERY_ATTESTATION_SECRET_REQUIRED');
  }

  /**
   * R9-03: only durable, binding-valid drill evidence counts.
   * Never fall back to an unqualified historical config timestamp.
   */
  private async latestBoundDrillAt(): Promise<string | null> {
    const binding = await this.currentDrillBindingContext();
    const latest = await this.drillStore.latestValidForReadiness(binding);
    return latest?.at ?? null;
  }

  private async currentDrillBindingContext() {
    const sc = this.scope();
    const market = sc.kind === 'market' ? sc.key : 'EG';
    const population = sc.kind === 'population' ? sc.key : 'all';
    const mode = await this.ensureModeRow();
    const activeCfg = await this.pool().query<{ config_digest: string }>(
      `SELECT config_digest FROM idp_provider_configs
        WHERE scope_kind=$1 AND scope_key=$2 AND state='ACTIVE' ORDER BY updated_at DESC LIMIT 1`,
      [sc.kind, sc.key],
    );
    return {
      environment: this.c.deployment.environment,
      market,
      population,
      providerMode: mode,
      configDigest: activeCfg.rows[0]?.config_digest ?? null,
      policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      now: new Date(this.c.now() * 1000),
    };
  }

  /** Effective recovery config; binds the steward into principals for local isolated rehearsals only. */
  private async effectiveRecovery(actor?: Account): Promise<AdminRecoveryConfig> {
    const lastSuccessfulDrillAt = await this.latestBoundDrillAt();
    const base: AdminRecoveryConfig = {
      ...this.recoveryCfg,
      lastSuccessfulDrillAt,
      outOfBandBoundary: this.recoveryCfg.outOfBandBoundary,
      principals: this.recoveryCfg.principals.slice(),
    };
    if (!actor || !this.isIsolatedRehearsal()) return base;
    if (!actor.roles.some((r) => r === 'platform_owner' || r === 'identity_provider_steward' || r === 'super_admin')) {
      return base;
    }
    if (base.principals.some((p) => p.passportSub === actor.sub)) return base;
    const roles = new Set<string>();
    for (const r of actor.roles) {
      if (r === 'platform_owner' || r === 'identity_provider_steward') roles.add(r);
      // Legacy Passport ops seed uses super_admin as platform_owner alias (isolated only).
      if (r === 'super_admin') roles.add('platform_owner');
    }
    if (!roles.size) return base;
    base.principals = [
      {
        passportSub: actor.sub,
        label: 'isolated-steward-bootstrap',
        authenticators: ['hardware_webauthn', 'infra_console_session', 'totp_privileged'],
        roles: [...roles],
        expiresAt: null,
        approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT0',
      },
      ...base.principals,
    ];
    return base;
  }

  /**
   * FINAL-SEC-01 / R9-03 / R10-21: derive readiness from actual non-destructive probes.
   * Config-shaped checks (kid&&issuer, clients JSON presence, row counts alone) are insufficient.
   * Missing / failed probe evidence = false (fail closed). Never invent hosted PASS.
   */
  private async deriveServerReadiness(actor?: Account): Promise<ReturnType<typeof deriveReadinessFromServerFacts>> {
    const report = await this.runRecoveryProbes(actor);
    return deriveReadinessFromServerFacts({
      hasPreviousConfigRevision: report.readiness.previousConfigRecoverable,
      identityMappingsIntact: report.readiness.identityMappingsIntact,
      signingKeysAndClientsReady: report.readiness.signingKeysAndClientsReady,
      sessionInvalidationReady: report.readiness.sessionInvalidationReady,
      rollbackFeasible: report.readiness.rollbackFeasible,
    });
  }

  /** R10-21: run bound recovery readiness probes and return the full evidence report. */
  private async runRecoveryProbes(actor?: Account): Promise<RecoveryProbeReport> {
    const sc = this.scope();
    const market = sc.kind === 'market' ? sc.key : 'EG';
    const population = sc.kind === 'population' ? sc.key : 'all';
    const mode = await this.ensureModeRow();
    const modeMeta = await this.pool().query<{ previous_mode: string | null }>(
      `SELECT previous_mode FROM idp_operating_modes WHERE scope_kind=$1 AND scope_key=$2`,
      [sc.kind, sc.key],
    );
    const previousMode = modeMeta.rows[0]?.previous_mode ?? null;

    const activeRows = await this.pool().query<{
      id: string;
      provider: string;
      revision: number;
      state: string;
      config_digest: string;
      config: ProviderConfigBody;
    }>(
      `SELECT id, provider, revision, state, config_digest, config
         FROM idp_provider_configs
        WHERE scope_kind=$1 AND scope_key=$2 AND state IN ('ACTIVE','PAUSED')
          AND config_digest IS NOT NULL AND length(config_digest) > 0
        ORDER BY updated_at DESC`,
      [sc.kind, sc.key],
    );
    const previousRows = await this.pool().query<{
      id: string;
      provider: string;
      revision: number;
      state: string;
      config_digest: string;
      config: ProviderConfigBody;
    }>(
      `SELECT id, provider, revision, state, config_digest, config
         FROM idp_provider_configs
        WHERE scope_kind=$1 AND scope_key=$2 AND state IN ('SUPERSEDED','ROLLED_BACK','PAUSED')
          AND config_digest IS NOT NULL AND length(config_digest) > 0
        ORDER BY updated_at DESC
        LIMIT 5`,
      [sc.kind, sc.key],
    );

    const identities = await this.pool().query<{ sub: string; status: string }>(
      `SELECT sub, status FROM idp_canonical_identities`,
    );
    const bindings = await this.pool().query<{
      canonical_sub: string;
      issuer: string;
      provider_subject: string;
      provider: string;
      status: string;
    }>(
      `SELECT canonical_sub, issuer, provider_subject, provider, status FROM provider_identity_bindings`,
    );

    let rollbackSnapshots: RollbackConfigSnapshot[] = [];
    try {
      const snaps = await this.pool().query<{
        snapshot_id: string;
        recorded_at: Date | string;
        previous_operating_mode: string;
        previous_primary_provider: string;
        previous_config_schema_version: number;
        previous_trusted_issuers: unknown;
        job_id: string;
        live_cutover_claimed: boolean;
      }>(`SELECT * FROM idp_rollback_snapshots`);
      rollbackSnapshots = snaps.rows
        .filter((r) => r.live_cutover_claimed === false)
        .map((r) => {
          const issuers = Array.isArray(r.previous_trusted_issuers)
            ? r.previous_trusted_issuers.map(String)
            : typeof r.previous_trusted_issuers === 'string'
              ? (JSON.parse(r.previous_trusted_issuers) as unknown[]).map(String)
              : [];
          return {
            snapshotId: r.snapshot_id,
            recordedAt: typeof r.recorded_at === 'string' ? r.recorded_at : r.recorded_at.toISOString(),
            previousOperatingMode: r.previous_operating_mode as IdpOperatingMode,
            previousPrimaryProvider: r.previous_primary_provider as 'cognito' | 'keycloak',
            previousConfigSchemaVersion: Number(r.previous_config_schema_version),
            previousTrustedIssuers: issuers,
            jobId: r.job_id,
            liveCutoverClaimed: false as const,
          };
        });
    } catch {
      rollbackSnapshots = [];
    }

    const active = activeRows.rows[0]
      ? {
          id: activeRows.rows[0].id,
          provider: activeRows.rows[0].provider,
          revision: Number(activeRows.rows[0].revision),
          state: activeRows.rows[0].state,
          configDigest: activeRows.rows[0].config_digest,
          config: activeRows.rows[0].config,
        }
      : null;
    const previousProviders = previousRows.rows.map((r) => ({
      id: r.id,
      provider: r.provider,
      revision: Number(r.revision),
      state: r.state,
      configDigest: r.config_digest,
      config: r.config,
    }));

    const recovery = await this.effectiveRecovery(actor);
    const clientEnv =
      this.c.deployment.environment === 'local' || this.c.deployment.environment === 'test' || this.c.deployment.environment === 'dev'
        ? 'local'
        : this.c.deployment.environment;
    const clients = (this.c.cfg.clients ?? []).map((c) => ({
      clientId: c.clientId,
      type: c.type,
      grantTypes: c.grantTypes,
      redirectUris: c.environments?.local?.redirectUris ?? [],
      postLogoutRedirectUris: c.environments?.local?.postLogoutRedirectUris ?? [],
      backchannelLogoutUri: c.environments?.local?.backchannelLogoutUri,
      environments: c.environments as Record<
        string,
        { redirectUris?: readonly string[]; postLogoutRedirectUris?: readonly string[]; backchannelLogoutUri?: string }
      >,
    }));

    const signingKey =
      this.c.key?.kid && this.c.issuer
        ? {
            kid: this.c.key.kid,
            privateKey: this.c.key.privateKey,
            publicJwk: this.c.key.publicJwk,
            issuer: this.c.issuer,
          }
        : null;

    return runRecoveryReadinessProbes({
      binding: {
        configurationRevision: active ? String(active.revision) : null,
        configurationDigest: active?.configDigest ?? null,
        provider: active?.provider ?? (signingKey ? 'cognito' : null),
        environment: this.c.deployment.environment,
        market,
        population,
        scope: { kind: sc.kind, key: sc.key },
        recoveryPrincipal: actor?.sub ?? null,
        transition: { from: previousMode, to: mode },
      },
      isolation: {
        deploymentEnvironment: this.c.deployment.environment,
        // Must use the control-plane process env (harness isolation flags), not the
        // vitest/CI global process.env — otherwise probes see isolationOk=false while
        // requireIsolatedRehearsal() still passes, and synthetic readiness fails closed.
        processEnv: this.processEnv,
        keycloakCutover: recovery.keycloakCutover,
        liveRealUserMigration: recovery.liveRealUserMigration,
      },
      activeProvider: active,
      previousProviders,
      mode,
      previousMode,
      recovery,
      clients,
      clientEnvironment: clientEnv,
      identities: identities.rows.map((r) => ({ sub: r.sub, status: r.status })),
      bindings: bindings.rows.map((r) => ({
        canonicalSub: r.canonical_sub,
        issuer: r.issuer,
        subject: r.provider_subject,
        provider: r.provider,
        status: r.status,
      })),
      rollbackSnapshots,
      signingKey,
      outboundPolicy: {
        allowHttp: this.allowInsecureLoopback,
        allowPrivateHosts: this.outboundHosts(),
        // Prefer IPv4 for localhost so self-probes hit 127.0.0.1-bound harness listeners.
        lookup: async (host) => {
          const { lookup } = await import('node:dns/promises');
          const all = await lookup(host, { all: true, verbatim: true });
          const v4 = all.filter((a) => a.family === 4);
          return (v4.length ? v4 : all).map((a) => ({ address: a.address, family: a.family }));
        },
      },
      revokeSessionsSynthetic: async (subject) => {
        if (!this.isIsolatedRehearsal()) {
          return { ok: false, detail: 'synthetic revoke refused outside isolation' };
        }
        if (typeof this.c.hooks?.revokeSessions !== 'function') {
          return { ok: false, detail: 'revokeSessions hook not wired' };
        }
        await this.c.hooks.revokeSessions(subject);
        return { ok: true };
      },
      now: new Date(this.c.now() * 1000),
    });
  }

  private async workforceActiveForRecovery(actor: Account): Promise<boolean> {
    try {
      const r = await this.pool().query<{ n: string }>(
        `SELECT COUNT(*)::text AS n FROM workforce_role_assignments
          WHERE passport_sub=$1 AND status='ACTIVE'
            AND role IN ('platform_owner','identity_provider_steward')`,
        [actor.sub],
      );
      if (Number(r.rows[0]?.n ?? 0) > 0) return true;
    } catch {
      /* table may be absent in older test schemas — fall through */
    }
    if (!this.isIsolatedRehearsal()) return false;
    return actor.roles.some((r) => r === 'platform_owner' || r === 'identity_provider_steward' || r === 'super_admin');
  }

  private stepUpPolicy() {
    return {
      freshnessSeconds: this.c.cfg.stepUp.freshnessSeconds,
      mfaAcr: this.c.cfg.stepUp.acr.mfa,
    };
  }

  /**
   * Derive recovery actor from server-verified session + optional server-verified proofs.
   * Client assertedAuthenticator / stepUpFresh are refused by refuseTrust and never read here.
   */
  private async deriveRecoveryActor(
    actor: Account,
    session: RecoveryCallerSession,
    opts?: { infraAttestationVerified?: boolean; webauthnAssertionVerified?: boolean },
  ): Promise<RecoveryWorkflowActor> {
    const derived = deriveRecoveryActorFromSession(
      {
        passportSub: actor.sub,
        roles: actor.roles,
        acr: session.acr,
        amr: session.amr,
        authTime: session.authTime,
        accountStatus: actor.status,
        workforceActive: await this.workforceActiveForRecovery(actor),
      },
      this.stepUpPolicy(),
      this.c.now(),
      opts,
    );
    if (!derived.ok) throw new HttpError(403, derived.code, { message: derived.message });
    return derived.actor;
  }

  private async verifyWebauthnRecoveryAssertion(
    actor: Account,
    body: Record<string, unknown>,
  ): Promise<boolean> {
    if (!this.passkeys) return false;
    const assertion = body.webauthnAssertion;
    if (!assertion || typeof assertion !== 'object' || Array.isArray(assertion)) return false;
    const key = `recovery:${actor.sub}`;
    const result = await this.passkeys.loginVerify(key, assertion as AuthenticationResponseJSON, actor.sub);
    return Boolean(result?.userVerified);
  }

  private pool(): Pool {
    return this.c.pool;
  }

  private scope(): IdpScope {
    return defaultScope(this.c.deployment);
  }

  private outboundHosts(): string[] {
    const raw = String(this.processEnv.KX_IDP_OUTBOUND_ALLOW_HOSTS ?? 'localhost,127.0.0.1,[::1]')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    return raw;
  }

  private migrationEngine(): MigrationEngine {
    if (this.engine) return this.engine;
    const mp = this.mp;
    const scope = this.scope();
    const prov = mp.scopes.find((s) => s.scope === scope.kind && s.key === scope.key);
    const issuers = { cognito: prov?.providers.find((p) => p.kind === 'cognito')?.issuer ?? 'http://localhost:4400', keycloak: prov?.providers.find((p) => p.kind === 'keycloak')?.issuer ?? 'http://127.0.0.1:8088/realms/kiorly-consumer' };
    this.engine = new MigrationEngine({
      registry: this.persistence.registry,
      jobs: this.persistence.jobs,
      audit: this.persistence.audit,
      reenroll: this.persistence.reenroll,
      rollback: this.persistence.rollback,
      lifecycle: this.persistence.lifecycle,
      targetIssuers: issuers,
    });
    return this.engine;
  }

  assertServiceAttestation(req: { headers: Record<string, string | string[] | undefined> }, clientId: string): void {
    if (!this.serviceKeys.size) return;
    if (clientId === 'kiorex-passport-web') return;
    const svc = String(req.headers[IDP_SERVICE_KEY_HEADER] ?? '');
    const key = String(req.headers[IDP_SERVICE_SECRET_HEADER] ?? '');
    const expect = this.serviceKeys.get(svc);
    if (!expect) throw new HttpError(403, 'IDP_SERVICE_ATTESTATION_REQUIRED');
    const a = Buffer.from(expect);
    const b = Buffer.from(key);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, 'IDP_SERVICE_ATTESTATION_INVALID');
  }

  async ensureModeRow(): Promise<IdpOperatingMode> {
    const sc = this.scope();
    const r = await this.pool().query<{ mode: string }>(`SELECT mode FROM idp_operating_modes WHERE scope_kind=$1 AND scope_key=$2`, [sc.kind, sc.key]);
    if (r.rows[0]?.mode) return r.rows[0].mode as IdpOperatingMode;
    const mode = this.mp.defaultOperatingMode;
    await this.pool().query(
      `INSERT INTO idp_operating_modes (scope_kind, scope_key, mode, updated_by) VALUES ($1,$2,$3,'system') ON CONFLICT DO NOTHING`,
      [sc.kind, sc.key, mode],
    );
    return mode;
  }

  /**
   * FINAL-SEC-02: ACTIVE/PAUSED durable revisions that must govern auth runtime
   * (not only control-plane listings / mode state).
   */
  async listRuntimeProviderRevisions(): Promise<DurableProviderRevision[]> {
    const sc = this.scope();
    const res = await this.pool().query<{
      id: string;
      provider: string;
      revision: number;
      state: string;
      scope_kind: string;
      scope_key: string;
      config: ProviderConfigBody;
      config_digest: string;
    }>(
      `SELECT id, provider, revision, state, scope_kind, scope_key, config, config_digest
       FROM idp_provider_configs
       WHERE scope_kind=$1 AND scope_key=$2 AND state IN ('ACTIVE','PAUSED')
       ORDER BY provider, revision DESC`,
      [sc.kind, sc.key],
    );
    return res.rows.map((row) => ({
      id: row.id,
      provider: row.provider as DurableProviderRevision['provider'],
      revision: row.revision,
      state: row.state as DurableProviderRevision['state'],
      scopeKind: row.scope_kind as DurableProviderRevision['scopeKind'],
      scopeKey: row.scope_key,
      config: row.config,
      configDigest: row.config_digest,
    }));
  }

  /** Invalidate effective-config cache after activation / pause / rollback / mode change. */
  invalidateEffectiveConfigCache(reason: string): number {
    return sharedEffectiveConfigCache.invalidate(reason);
  }

  /** Bootstrap multi-provider config (static). Prefer listRuntimeProviderRevisions + resolveEffectiveConfig at auth time. */
  bootstrapMultiProviderConfig() {
    return this.mp;
  }

  async breakGlassModeFlags(): Promise<{ breakGlass: boolean; pausedProviders: Array<'cognito' | 'keycloak'> }> {
    const sc = this.scope();
    const r = await this.pool().query<{ break_glass: boolean }>(
      `SELECT break_glass FROM idp_operating_modes WHERE scope_kind=$1 AND scope_key=$2`,
      [sc.kind, sc.key],
    );
    const paused = await this.pool().query<{ provider: string }>(
      `SELECT provider FROM idp_provider_configs WHERE scope_kind=$1 AND scope_key=$2 AND state='PAUSED'`,
      [sc.kind, sc.key],
    );
    return {
      breakGlass: Boolean(r.rows[0]?.break_glass),
      pausedProviders: paused.rows
        .map((x) => x.provider)
        .filter((p): p is 'cognito' | 'keycloak' => p === 'cognito' || p === 'keycloak'),
    };
  }

  async health() {
    const mode = await this.ensureModeRow();
    const sc = this.scope();
    const configs = await this.pool().query(`SELECT provider, state, revision FROM idp_provider_configs WHERE scope_kind=$1 AND scope_key=$2 ORDER BY provider, revision DESC`, [sc.kind, sc.key]);
    return {
      evidence: 'BUILT',
      persistence: 'passport_db',
      realUserMigrationGate: REAL_USER_MIGRATION_GATE,
      allowRealUsers: false,
      cognitoForcedCutover: false,
      scope: sc,
      operatingMode: mode,
      routing: getAuthRoutingPolicy(mode),
      providerRevisions: configs.rows,
      approvalsPolicy: IDP_APPROVAL_POLICY.version,
    };
  }

  async summary(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const mode = await this.ensureModeRow();
    const management = await this.providerManagement(actor);
    return {
      operatingMode: mode,
      compatibility: summarizeCompatibility('cognito->keycloak'),
      capabilities: summarizeCompatibility('keycloak->cognito'),
      approvalKinds: IDP_APPROVAL_KINDS,
      me: { sub: actor.sub, roles: actor.roles },
      providerManagement: management,
    };
  }

  /**
   * FINAL-GAP-09: operator-facing provider management projection (secret refs only).
   * Cognito remains default; cutover stays OFF; real-user migration remains BLOCKED_FOUNDER.
   */
  async providerManagement(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const mode = await this.ensureModeRow();
    const sc = this.scope();
    const mp = this.mp;
    const scopeCfg = mp.scopes.find((s) => s.scope === sc.kind && s.key === sc.key) ?? mp.scopes[0];
    const providers = (scopeCfg?.providers ?? []).map((p) => ({
      kind: p.kind,
      enabled: Boolean(p.enabled),
      issuer: p.issuer ?? null,
      clientId: p.clientId ?? null,
      clientSecretRef: p.clientSecretRef ?? null,
      poolOrRealm: p.poolOrRealm ?? null,
    }));
    const configs = await this.pool().query<{
      id: string;
      provider: string;
      revision: number;
      state: string;
      config_digest: string;
      updated_at: Date;
    }>(
      `SELECT id, provider, revision, state, config_digest, updated_at
       FROM idp_provider_configs WHERE scope_kind=$1 AND scope_key=$2
       ORDER BY provider, revision DESC`,
      [sc.kind, sc.key],
    );
    const activeByProvider = new Map<string, (typeof configs.rows)[0]>();
    const previousByProvider = new Map<string, (typeof configs.rows)[0]>();
    for (const row of configs.rows) {
      if (row.state === 'ACTIVE' && !activeByProvider.has(row.provider)) activeByProvider.set(row.provider, row);
      else if (
        (row.state === 'SUPERSEDED' || row.state === 'ROLLED_BACK' || row.state === 'PAUSED') &&
        !previousByProvider.has(row.provider) &&
        activeByProvider.has(row.provider)
      ) {
        previousByProvider.set(row.provider, row);
      }
    }
    const modeRow = await this.pool().query<{
      mode: string;
      previous_mode: string | null;
      break_glass: boolean;
      updated_at: Date;
    }>(
      `SELECT mode, previous_mode, break_glass, updated_at FROM idp_operating_modes WHERE scope_kind=$1 AND scope_key=$2`,
      [sc.kind, sc.key],
    );
    const pendingApprovals = await this.pool().query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM idp_change_approvals WHERE status='pending'`,
    );
    const jobs = await this.persistence.jobs.list();
    const jobCounts = {
      pending: jobs.filter((j) => j.status === 'draft' || j.status === 'dry_run').length,
      running: jobs.filter((j) => j.status === 'running').length,
      paused: jobs.filter((j) => j.status === 'paused').length,
      completed: jobs.filter((j) => j.status === 'completed').length,
      failed: jobs.filter((j) => j.status === 'failed').length,
      cancelled: jobs.filter((j) => j.status === 'cancelled').length,
    };
    const mfaRaw = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config/idp.json'), 'utf8')) as {
      mfaPolicy?: { requiredForRoles?: string[]; method?: string; stepUpAcr?: string };
    };
    const mfaPolicy = {
      method: mfaRaw.mfaPolicy?.method ?? 'totp',
      stepUpAcr: mfaRaw.mfaPolicy?.stepUpAcr ?? 'urn:kiorex:acr:mfa',
      requiredRoleCount: Array.isArray(mfaRaw.mfaPolicy?.requiredForRoles) ? mfaRaw.mfaPolicy!.requiredForRoles!.length : 0,
      note: 'Privileged Control Center roles require MFA; recovery codes and OTP secrets are never exported.',
    };
    const readiness = {
      cognitoDefault: mode === 'COGNITO_ONLY' || Boolean(activeByProvider.get('cognito')),
      cutoverOff: mode !== 'KEYCLOAK_ONLY' && mode !== 'MIGRATION_IN_PROGRESS',
      realUserMigration: REAL_USER_MIGRATION_GATE,
      allowRealUsers: false as const,
      syntheticOnly: true as const,
      passwordMigration: false as const,
      mfaSecretMigration: false as const,
      booleanToggleActivation: false as const,
      aiAssisted: false as const,
      rollbackFeasible: true,
      notes: [
        'Synthetic cohorts only — real-user migration is BLOCKED_FOUNDER.',
        'Passwords, OTP secrets, refresh tokens and recovery codes are never transferred or exposed.',
        'MFA / passkey / phone OTP require verified re-enrollment on the target provider.',
        'No immediate switch toggle — mode and config activation require trusted maker-checker approvals.',
      ],
    };
    const recovery = {
      status: modeRow.rows[0]?.break_glass ? 'break_glass' : mode === 'ROLLBACK_IN_PROGRESS' ? 'rollback_in_progress' : 'nominal',
      previousMode: modeRow.rows[0]?.previous_mode ?? null,
      breakGlass: Boolean(modeRow.rows[0]?.break_glass),
      updatedAt: modeRow.rows[0]?.updated_at?.toISOString?.() ?? null,
    };
    return redactSecrets({
      evidence: 'BUILT',
      scope: sc,
      market: sc.kind === 'market' ? sc.key : 'EG',
      population: sc.kind === 'population' ? sc.key : 'all',
      environment: this.c.deployment.environment,
      operatingMode: mode,
      routing: getAuthRoutingPolicy(mode),
      activeProviders: [...activeByProvider.entries()].map(([provider, row]) => ({
        provider,
        configId: row.id,
        revision: row.revision,
        state: row.state,
        configDigest: row.config_digest,
        issuer: providers.find((p) => p.kind === provider)?.issuer ?? null,
        clientId: providers.find((p) => p.kind === provider)?.clientId ?? null,
        clientSecretRef: providers.find((p) => p.kind === provider)?.clientSecretRef ?? null,
      })),
      registeredProviders: providers,
      configVersions: configs.rows.map((r) => ({
        id: r.id,
        provider: r.provider,
        revision: r.revision,
        state: r.state,
        configDigest: r.config_digest,
        updatedAt: r.updated_at?.toISOString?.() ?? null,
      })),
      previousConfigs: [...previousByProvider.entries()].map(([provider, row]) => ({
        provider,
        configId: row.id,
        revision: row.revision,
        state: row.state,
        configDigest: row.config_digest,
      })),
      capabilityDifferences: {
        cognitoToKeycloak: summarizeCompatibility('cognito->keycloak'),
        keycloakToCognito: summarizeCompatibility('keycloak->cognito'),
      },
      mfaPolicy,
      migrationReadiness: readiness,
      pendingApprovals: Number(pendingApprovals.rows[0]?.n ?? 0),
      jobCounts,
      recovery,
      governance: {
        makerChecker: true,
        booleanToggleActivation: false,
        cognitoForcedCutover: false,
        productSupersAutoGrant: false,
      },
    });
  }

  async migrationReadiness(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const mgmt = await this.providerManagement(actor);
    return {
      evidence: 'BUILT',
      readiness: mgmt.migrationReadiness,
      risks: [
        { code: 'NO_PASSWORD_TRANSFER', severity: 'high', detail: 'Passwords cannot migrate; users must set credentials on the target.' },
        { code: 'MFA_REENROLL', severity: 'high', detail: 'TOTP/passkey/phone OTP require ownership verification and re-enrollment.' },
        { code: 'SESSION_REVOKE', severity: 'medium', detail: 'Active sessions and refresh tokens are revoked, never copied.' },
        { code: 'REAL_USER_BLOCKED', severity: 'critical', detail: `Real-user migration remains ${REAL_USER_MIGRATION_GATE}.` },
        { code: 'NO_IMMEDIATE_SWITCH', severity: 'critical', detail: 'Unsafe immediate provider switch toggle is disabled.' },
      ],
      rollbackFeasibility: { feasible: true, liveCutoverClaimed: false, note: 'Rollback planning uses prior provider/config snapshots; live cutover is not claimed.' },
      scope: mgmt.scope,
      operatingMode: mgmt.operatingMode,
    };
  }

  capabilities(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const roles = actor.roles;
    const h = (p: (typeof IDENTITY_PROVIDER_PERMISSIONS)[keyof typeof IDENTITY_PROVIDER_PERMISSIONS]) => hasIdentityProviderPermission({ roles }, p);
    return {
      view: h(IDENTITY_PROVIDER_PERMISSIONS.VIEW),
      configure: h(IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE),
      modeTransition: h(IDENTITY_PROVIDER_PERMISSIONS.MODE_TRANSITION),
      migratePlan: h(IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_PLAN),
      migrateApply: h(IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY),
      rollback: h(IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK),
      healthRead: h(IDENTITY_PROVIDER_PERMISSIONS.HEALTH_READ),
      bindingManage: h(IDENTITY_PROVIDER_PERMISSIONS.BINDING_MANAGE),
      recovery: h(IDENTITY_PROVIDER_PERMISSIONS.RECOVERY),
    };
  }

  async listConfigs(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const sc = this.scope();
    const rows = await this.pool().query(
      `SELECT id, provider, revision, state, config_digest AS "configDigest", maker_sub AS "makerSub", checker_sub AS "checkerSub", updated_at AS "updatedAt"
       FROM idp_provider_configs WHERE scope_kind=$1 AND scope_key=$2 ORDER BY provider, revision DESC`,
      [sc.kind, sc.key],
    );
    return { configs: rows.rows };
  }

  async createDraft(actor: Account, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE);
    const raw = body.config;
    const v = validateProviderDraft(raw, { allowInsecureLoopback: this.allowInsecureLoopback });
    if (!v.ok || !v.config) throw new HttpError(400, 'CONFIG_INVALID', { errors: v.errors, warnings: v.warnings });
    const sc = this.scope();
    const rev = await this.pool().query<{ n: number }>(
      `SELECT COALESCE(MAX(revision),0)+1 AS n FROM idp_provider_configs WHERE scope_kind=$1 AND scope_key=$2 AND provider=$3`,
      [sc.kind, sc.key, v.config.kind],
    );
    const revision = Number(rev.rows[0]?.n ?? 1);
    const id = newId('IDPCFG');
    const digest = configDigest(v.config);
    await this.pool().query(
      `INSERT INTO idp_provider_configs (id, scope_kind, scope_key, provider, revision, state, config, config_digest, maker_sub)
       VALUES ($1,$2,$3,$4,$5,'DRAFT',$6,$7,$8)`,
      [id, sc.kind, sc.key, v.config.kind, revision, v.config, digest, actor.sub],
    );
    await this.c.audit.record('idp.config.draft_created', actor.sub, { id, provider: v.config.kind, revision });
    return { id, provider: v.config.kind, revision, state: 'DRAFT', configDigest: digest, warnings: v.warnings };
  }

  async patchDraft(actor: Account, id: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE);
    if (!CONFIG_ID_RE.test(id)) throw new HttpError(404, 'CONFIG_UNKNOWN');
    const row = await this.getConfigRow(id, true);
    if (!['DRAFT', 'VALIDATED'].includes(row.state)) throw new HttpError(409, 'CONFIG_NOT_EDITABLE');
    const v = validateProviderDraft(body.config ?? row.config, { allowInsecureLoopback: this.allowInsecureLoopback });
    if (!v.ok || !v.config) throw new HttpError(400, 'CONFIG_INVALID', { errors: v.errors });
    const digest = configDigest(v.config);
    const nextState = row.state === 'VALIDATED' ? 'DRAFT' : row.state;
    await this.pool().query(
      `UPDATE idp_provider_configs SET config=$2, config_digest=$3, state=$4, maker_sub=$5, updated_at=now() WHERE id=$1`,
      [id, v.config, digest, nextState, actor.sub],
    );
    return { id, state: nextState, configDigest: digest };
  }

  private async getConfigRow(id: string, lock = false) {
    const q = `SELECT id, scope_kind, scope_key, provider, revision, state, config, config_digest, maker_sub, checker_sub FROM idp_provider_configs WHERE id=$1`;
    const client = lock ? await this.pool().connect() : null;
    try {
      const res = client ? await client.query(q + ' FOR UPDATE', [id]) : await this.pool().query(q, [id]);
      const row = res.rows[0] as { id: string; scope_kind: string; scope_key: string; provider: string; revision: number; state: string; config: ProviderConfigBody; config_digest: string; maker_sub: string | null; checker_sub: string | null } | undefined;
      if (!row) throw new HttpError(404, 'CONFIG_UNKNOWN');
      return row;
    } finally {
      if (client) client.release();
    }
  }

  async validateConfig(actor: Account, id: string) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE);
    const row = await this.getConfigRow(id);
    const v = validateProviderDraft(row.config, { allowInsecureLoopback: this.allowInsecureLoopback });
    if (!v.ok) throw new HttpError(400, 'CONFIG_INVALID', { errors: v.errors });
    if (!isValidConfigTransition(row.state as 'DRAFT', 'VALIDATED')) throw new HttpError(409, 'CONFIG_STATE_INVALID');
    await this.pool().query(`UPDATE idp_provider_configs SET state='VALIDATED', updated_at=now() WHERE id=$1`, [id]);
    return { id, state: 'VALIDATED', configDigest: row.config_digest, warnings: v.warnings };
  }

  async connectivity(actor: Account, id: string) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.HEALTH_READ);
    const row = await this.getConfigRow(id);
    const url = discoveryUrlFor(row.config);
    const policy = { allowHttp: this.allowInsecureLoopback, allowPrivateHosts: this.outboundHosts() };
    const { status, json } = await safeFetchJson<{ issuer?: string }>(url, policy);
    const issuerOk = json && json.issuer === row.config.issuer;
    const connectivity = { status, issuerOk, checkedAt: new Date().toISOString() };
    await this.pool().query(`UPDATE idp_provider_configs SET connectivity=$2::jsonb, updated_at=now() WHERE id=$1`, [id, connectivity]);
    if (!issuerOk) throw new HttpError(502, 'CONNECTIVITY_ISSUER_MISMATCH', { connectivity });
    return { id, connectivity };
  }

  async requestApproval(actor: Account, kind: IdpApprovalKind, subjectRef: string, payload: unknown) {
    refuseTrust(payload as Record<string, unknown>);
    const perm = kind === 'migration_execute' ? IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY : kind === 'mode_transition' ? IDENTITY_PROVIDER_PERMISSIONS.MODE_TRANSITION : IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE;
    requirePerm(actor, perm);
    const digest = payloadDigest(payload);
    const id = newId('IDPAPR');
    const exp = new Date(this.c.now() * 1000 + IDP_APPROVAL_POLICY.ttlSeconds * 1000);
    await this.pool().query(
      `INSERT INTO idp_change_approvals (id, kind, subject_ref, payload_digest, requested_by, target_environment, identity_realm, policy_version, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, kind, subjectRef, digest, actor.sub, this.c.deployment.environment, this.c.deployment.identityRealm, IDP_APPROVAL_POLICY.version, exp],
    );
    await this.c.audit.record('idp.approval.requested', actor.sub, { id, kind, subjectRef, payloadDigest: digest });
    return { id, kind, subjectRef, payloadDigest: digest, status: 'pending', expiresAt: exp.toISOString() };
  }

  async approve(actor: Account, id: string, body: Record<string, unknown>) {
    refuseTrust(body);
    if (!APPROVAL_ID_RE.test(id)) throw new HttpError(404, 'APPROVAL_UNKNOWN');
    const digest = typeof body.payloadDigest === 'string' ? body.payloadDigest.trim() : '';
    if (!DIGEST_RE.test(digest)) throw new HttpError(400, 'PAYLOAD_DIGEST_REQUIRED');
    if (!hasIdentityProviderPermission({ roles: actor.roles }, IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE) && !hasIdentityProviderPermission({ roles: actor.roles }, IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK)) {
      throw new HttpError(403, 'APPROVER_UNAUTHORIZED');
    }
    const client = await this.pool().connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(`SELECT * FROM idp_change_approvals WHERE id=$1 FOR UPDATE`, [id]);
      const rec = res.rows[0];
      if (!rec) throw new HttpError(404, 'APPROVAL_UNKNOWN');
      if (rec.requested_by === actor.sub) throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN');
      if (rec.status !== 'pending') throw new HttpError(409, 'APPROVAL_NOT_PENDING');
      if (rec.payload_digest !== digest) throw new HttpError(409, 'PAYLOAD_CHANGED_SINCE_APPROVAL');
      await client.query(`UPDATE idp_change_approvals SET status='approved', approved_by=$2, decided_at=$3 WHERE id=$1`, [id, actor.sub, nowDate(this.c)]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
    await this.c.audit.record('idp.approval.approved', actor.sub, { id, payloadDigest: digest });
    return this.getApproval(id);
  }

  async getApproval(id: string) {
    const res = await this.pool().query(`SELECT id, kind, subject_ref AS "subjectRef", payload_digest AS "payloadDigest", requested_by AS "requestedBy", approved_by AS "approvedBy", status, execution_status AS "executionStatus", expires_at AS "expiresAt" FROM idp_change_approvals WHERE id=$1`, [id]);
    if (!res.rows[0]) throw new HttpError(404, 'APPROVAL_UNKNOWN');
    return res.rows[0];
  }

  async listApprovals(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const res = await this.pool().query(
      `SELECT id, kind, subject_ref AS "subjectRef", status, execution_status AS "executionStatus", expires_at AS "expiresAt" FROM idp_change_approvals ORDER BY created_at DESC LIMIT 100`,
    );
    return { approvals: res.rows, policy: IDP_APPROVAL_POLICY };
  }

  private async loadApprovalForExecution(id: string, kind: IdpApprovalKind, subjectRef: string, digest: string) {
    const res = await this.pool().query(`SELECT * FROM idp_change_approvals WHERE id=$1`, [id]);
    const row = res.rows[0];
    if (!row) throw new HttpError(404, 'APPROVAL_UNKNOWN');
    const rec = {
      id: row.id as string,
      kind: row.kind as IdpApprovalKind,
      subjectRef: row.subject_ref as string,
      payloadDigest: row.payload_digest as string,
      requestedBy: row.requested_by as string,
      approvedBy: row.approved_by as string | null,
      status: row.status as 'pending' | 'approved' | 'rejected' | 'revoked',
      executionStatus: row.execution_status as 'not_executed' | 'executed',
      targetEnvironment: row.target_environment,
      identityRealm: row.identity_realm,
      policyVersion: row.policy_version,
      expiresAt: new Date(row.expires_at),
    };
    const check = checkIdpApprovalForExecution(rec, { kind, subjectRef, currentPayloadDigest: digest, environment: this.c.deployment.environment, identityRealm: this.c.deployment.identityRealm, now: nowDate(this.c) });
    if (!check.ok) throw new HttpError(check.status, check.code, { detail: check.message });
    return row;
  }

  async activateConfig(actor: Account, id: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE);
    const approvalId = String(body.approvalId ?? '');
    const row = await this.getConfigRow(id);
    const subjectRef = `config:${id}`;
    const digest = payloadDigest({ action: 'activate', configId: id, configDigest: row.config_digest });
    await this.loadApprovalForExecution(approvalId, 'config_activation', subjectRef, digest);
    await this.pool().query(`UPDATE idp_provider_configs SET state='SUPERSEDED', updated_at=now() WHERE scope_kind=$1 AND scope_key=$2 AND provider=$3 AND state IN ('ACTIVE','PAUSED')`, [row.scope_kind, row.scope_key, row.provider]);
    await this.pool().query(`UPDATE idp_provider_configs SET state='ACTIVE', checker_sub=$2, updated_at=now() WHERE id=$1`, [id, actor.sub]);
    const consumed = await this.pool().query(
      `UPDATE idp_change_approvals SET execution_status='executed', executed_at=$2 WHERE id=$1 AND execution_status='not_executed'`,
      [approvalId, nowDate(this.c)],
    );
    if (consumed.rowCount !== 1) throw new HttpError(409, 'APPROVAL_CONSUMED');
    this.invalidateEffectiveConfigCache(`config_activated:${id}`);
    await this.c.audit.record('idp.config.activated', actor.sub, { id, approvalId });
    return { id, state: 'ACTIVE' };
  }

  async createSyntheticCohort(actor: Account, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_PLAN);
    const source = body.sourceProvider === 'keycloak' ? 'keycloak' : 'cognito';
    const count = Math.min(50, Math.max(1, Number(body.count ?? 3)));
    const id = newId('IDPCOH');
    const mp = this.mp;
    const prov = mp.scopes.find((s) => s.scope === 'environment' && s.key === this.c.deployment.environment) ?? mp.scopes[0];
    const issuer = prov?.providers.find((p) => p.kind === source)?.issuer ?? (source === 'cognito' ? 'http://localhost:4400' : 'http://127.0.0.1:8088/realms/kiorly-consumer');
    await this.pool().query(`INSERT INTO idp_synthetic_cohorts (id, label, source_provider, created_by) VALUES ($1,$2,$3,$4)`, [id, String(body.label ?? 'synthetic-rehearsal'), source, actor.sub]);
    const accounts: Array<{ canonicalSub: string; sourceSubject: string }> = [];
    for (let i = 0; i < count; i++) {
      const canonicalSub = `synth-${randomUUID()}`;
      const sourceSubject = `synth-${source}-${i + 1}-${canonicalSub.slice(0, 8)}`;
      await this.persistence.registry.createIdentity({ sub: canonicalSub });
      await this.persistence.registry.linkBinding(canonicalSub, { issuer, subject: sourceSubject, provider: source, status: 'active' });
      await this.pool().query(
        `INSERT INTO idp_synthetic_cohort_accounts (cohort_id, canonical_sub, source_issuer, source_subject) VALUES ($1,$2,$3,$4)`,
        [id, canonicalSub, issuer, sourceSubject],
      );
      accounts.push({ canonicalSub, sourceSubject });
    }
    return { id, sourceProvider: source, count: accounts.length, accounts };
  }

  async createMigrationJob(actor: Account, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_PLAN);
    const cohortId = String(body.cohortId ?? '');
    if (!COHORT_ID_RE.test(cohortId)) throw new HttpError(400, 'COHORT_REQUIRED');
    const direction = body.direction === 'keycloak_to_cognito' ? 'keycloak_to_cognito' : 'cognito_to_keycloak';
    const source = direction === 'cognito_to_keycloak' ? 'cognito' : 'keycloak';
    const target = direction === 'cognito_to_keycloak' ? 'keycloak' : 'cognito';
    const job = await this.migrationEngine().createJob({ sourceProvider: source, targetProvider: target, batchSize: Number(body.batchSize ?? 25) });
    await this.pool().query(`INSERT INTO idp_migration_job_links (job_id, cohort_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [job.id, cohortId]);
    return { jobId: job.id, direction, status: job.status };
  }

  async migrationPreview(actor: Account, jobId: string) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_PLAN);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    const accounts = await this.cohortSnapshotsForJob(jobId);
    const report = await this.migrationEngine().dryRun(jobId, accounts);
    return redactSecrets({
      ...report,
      estimatedAccounts: accounts.length,
      credentialLimitations: {
        passwordTransfer: false,
        mfaSecretTransfer: false,
        refreshTokenTransfer: false,
        recoveryCodeTransfer: false,
        reenrollRequired: report.compatibilitySummary
          .filter((c) => c.transferability === 're_enroll_required')
          .map((c) => c.aspect),
      },
      rollbackFeasibility: { feasible: true, liveCutoverClaimed: false },
      unsafeImmediateSwitch: false,
      realUserMigrationGate: REAL_USER_MIGRATION_GATE,
    });
  }

  private async cohortSnapshotsForJob(jobId: string) {
    const link = await this.pool().query<{ cohort_id: string }>(`SELECT cohort_id FROM idp_migration_job_links WHERE job_id=$1`, [jobId]);
    const cohortId = link.rows[0]?.cohort_id;
    if (!cohortId) throw new HttpError(400, 'JOB_COHORT_MISSING');
    const rows = await this.pool().query<{ canonical_sub: string; source_issuer: string; source_subject: string; profile: Record<string, unknown> }>(
      `SELECT canonical_sub, source_issuer, source_subject, profile FROM idp_synthetic_cohort_accounts WHERE cohort_id=$1`,
      [cohortId],
    );
    const job = await this.persistence.jobs.get(jobId);
    if (!job) throw new HttpError(404, 'JOB_UNKNOWN');
    return rows.rows.map((r) => ({
      canonicalSub: r.canonical_sub,
      kind: 'passwordless_phone' as const,
      sourceProvider: job.sourceProvider,
      sourceIssuer: r.source_issuer,
      sourceSubject: r.source_subject,
      hasPassword: false,
      hasTotp: false,
      hasPasskey: false,
      isRealUser: false,
    }));
  }

  async migrationExecute(actor: Account, jobId: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    if (isFounderOnlyIdpEnvironment(this.c.deployment.environment)) {
      throw new HttpError(403, 'FOUNDER_ENVIRONMENT_BLOCKED', { detail: 'synthetic migration execute is refused in founder-only environments' });
    }
    const approvalId = String(body.approvalId ?? '');
    const digest = payloadDigest({ action: 'migration_execute', jobId });
    await this.loadApprovalForExecution(approvalId, 'migration_execute', `job:${jobId}`, digest);
    const accounts = await this.cohortSnapshotsForJob(jobId);
    const job = await this.migrationEngine().runBatch(jobId, accounts);
    const consumed = await this.pool().query(
      `UPDATE idp_change_approvals SET execution_status='executed', executed_at=$2 WHERE id=$1 AND execution_status='not_executed'`,
      [approvalId, nowDate(this.c)],
    );
    if (consumed.rowCount !== 1) throw new HttpError(409, 'APPROVAL_CONSUMED');
    await this.pool().query(`UPDATE idp_migration_job_links SET approval_id=$2 WHERE job_id=$1`, [jobId, approvalId]);
    await this.c.audit.record('idp.migration.batch_executed', actor.sub, { jobId, approvalId, status: job.status, progress: job.progress });
    return this.publicJob(job);
  }

  async migrationRollback(actor: Account, jobId: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    const approvalId = String(body.approvalId ?? '');
    const digest = payloadDigest({ action: 'migration_rollback', jobId });
    await this.loadApprovalForExecution(approvalId, 'migration_rollback', `job:${jobId}`, digest);
    const snap = await this.persistence.rollback.getByJob(jobId);
    if (!snap) throw new HttpError(404, 'ROLLBACK_SNAPSHOT_MISSING');
    const plan = planRollbackFromSnapshot(snap);
    const job = await this.persistence.jobs.get(jobId);
    if (job) {
      const targetIssuer = this.migrationEngine().targetIssuers[job.targetProvider];
      for (const item of job.items) {
        if (item.targetSubject) {
          await this.persistence.registry.setBindingStatus(targetIssuer, item.targetSubject, 'suspended');
        }
      }
      await this.persistence.jobs.setStatus(jobId, 'cancelled');
    }
    await this.pool().query(`UPDATE idp_change_approvals SET execution_status='executed', executed_at=$2 WHERE id=$1`, [approvalId, nowDate(this.c)]);
    await this.c.audit.record('idp.migration.rolled_back', actor.sub, { jobId, approvalId, mode: plan.toMode });
    return redactSecrets({ jobId, plan, risksAcknowledged: true });
  }

  private publicJob(job: Awaited<ReturnType<DurableIdpPersistence['jobs']['get']>>) {
    if (!job) return null;
    return redactSecrets({
      id: job.id,
      direction: job.direction,
      sourceProvider: job.sourceProvider,
      targetProvider: job.targetProvider,
      status: job.status,
      dryRun: job.dryRun,
      allowRealUsers: false as const,
      batchSize: job.batchSize,
      checkpoint: {
        cursor: job.checkpoint.cursor,
        completedCount: job.checkpoint.completedCanonicalSubs.length,
        failedCount: job.checkpoint.failedCanonicalSubs.length,
        updatedAt: job.checkpoint.updatedAt,
      },
      progress: job.progress,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      maprApprovalId: job.maprApprovalId ?? null,
      rollbackSnapshotId: job.rollbackSnapshotId ?? null,
      itemSummary: {
        total: job.items.length,
        migrated: job.items.filter((i) => i.status === 'migrated' || i.status === 'reconciled').length,
        reenrollPending: job.items.filter((i) => i.status === 'reenroll_pending').length,
        failed: job.items.filter((i) => i.status === 'failed').length,
        skipped: job.items.filter((i) => i.status === 'skipped').length,
      },
      // Item detail omits any credential material — reasons only.
      items: job.items.map((i) => ({
        canonicalSub: i.canonicalSub,
        status: i.status,
        reasons: i.reasons,
        targetSubject: i.targetSubject ?? null,
        reenrollWorkflowId: i.reenrollWorkflowId ?? null,
        errorIsolated: i.errorIsolated ?? false,
      })),
    });
  }

  async listMigrationJobs(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const jobs = await this.persistence.jobs.list();
    const links = await this.pool().query<{ job_id: string; cohort_id: string; approval_id: string | null }>(
      `SELECT job_id, cohort_id, approval_id FROM idp_migration_job_links`,
    );
    const byJob = new Map(links.rows.map((r) => [r.job_id, r]));
    return {
      evidence: 'BUILT',
      allowRealUsers: false,
      realUserMigrationGate: REAL_USER_MIGRATION_GATE,
      jobs: jobs
        .slice()
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .map((j) => {
          const link = byJob.get(j.id);
          const pub = this.publicJob(j)!;
          return {
            ...pub,
            cohortId: link?.cohort_id ?? null,
            approvalId: link?.approval_id ?? null,
          };
        }),
    };
  }

  async getMigrationJob(actor: Account, jobId: string) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    const job = await this.persistence.jobs.get(jobId);
    if (!job) throw new HttpError(404, 'JOB_UNKNOWN');
    const link = await this.pool().query<{ cohort_id: string; approval_id: string | null }>(
      `SELECT cohort_id, approval_id FROM idp_migration_job_links WHERE job_id=$1`,
      [jobId],
    );
    let rollbackPlan: unknown = null;
    try {
      rollbackPlan = await this.migrationEngine().rollbackPlan(jobId);
    } catch {
      rollbackPlan = null;
    }
    return {
      ...this.publicJob(job)!,
      cohortId: link.rows[0]?.cohort_id ?? null,
      approvalId: link.rows[0]?.approval_id ?? null,
      rollbackPlan,
      unsafeImmediateSwitch: false,
    };
  }

  async migrationResume(actor: Account, jobId: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    if (isFounderOnlyIdpEnvironment(this.c.deployment.environment)) {
      throw new HttpError(403, 'FOUNDER_ENVIRONMENT_BLOCKED', { detail: 'synthetic migration resume is refused in founder-only environments' });
    }
    const approvalId = String(body.approvalId ?? '');
    const digest = payloadDigest({ action: 'migration_resume', jobId });
    await this.loadApprovalForExecution(approvalId, 'migration_execute', `job:${jobId}`, digest);
    const accounts = await this.cohortSnapshotsForJob(jobId);
    const job = await this.migrationEngine().resume(jobId, accounts);
    await this.pool().query(`UPDATE idp_change_approvals SET execution_status='executed', executed_at=$2 WHERE id=$1 AND execution_status='not_executed'`, [
      approvalId,
      nowDate(this.c),
    ]);
    await this.c.audit.record('idp.migration.resumed', actor.sub, { jobId, approvalId, status: job.status, progress: job.progress });
    return this.publicJob(job);
  }

  async migrationRetry(actor: Account, jobId: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    if (isFounderOnlyIdpEnvironment(this.c.deployment.environment)) {
      throw new HttpError(403, 'FOUNDER_ENVIRONMENT_BLOCKED');
    }
    const approvalId = String(body.approvalId ?? '');
    const digest = payloadDigest({ action: 'migration_retry', jobId });
    await this.loadApprovalForExecution(approvalId, 'migration_execute', `job:${jobId}`, digest);
    const existing = await this.persistence.jobs.get(jobId);
    if (!existing) throw new HttpError(404, 'JOB_UNKNOWN');
    if (existing.status === 'completed' || existing.status === 'cancelled') {
      throw new HttpError(409, 'JOB_TERMINAL', { status: existing.status });
    }
    // Clear failed markers so the next batch can re-attempt those synthetic accounts.
    await this.persistence.jobs.update(jobId, (j) => {
      const failed = new Set(j.checkpoint.failedCanonicalSubs);
      j.items = j.items.filter((i) => i.status !== 'failed');
      j.checkpoint = {
        ...j.checkpoint,
        failedCanonicalSubs: [],
        // Rewind cursor to the earliest failed index when possible; otherwise keep cursor.
        cursor: failed.size ? Math.min(j.checkpoint.cursor, Math.max(0, j.checkpoint.cursor - failed.size)) : j.checkpoint.cursor,
        updatedAt: new Date().toISOString(),
      };
      if (j.status === 'failed') j.status = 'paused';
    });
    const accounts = await this.cohortSnapshotsForJob(jobId);
    const job = await this.migrationEngine().resume(jobId, accounts);
    await this.pool().query(`UPDATE idp_change_approvals SET execution_status='executed', executed_at=$2 WHERE id=$1 AND execution_status='not_executed'`, [
      approvalId,
      nowDate(this.c),
    ]);
    await this.c.audit.record('idp.migration.retried', actor.sub, { jobId, approvalId, status: job.status });
    return this.publicJob(job);
  }

  async migrationReconcile(actor: Account, jobId: string, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    const canonicalSub = String(body.canonicalSub ?? '').trim();
    if (!canonicalSub) throw new HttpError(400, 'CANONICAL_SUB_REQUIRED');
    try {
      const job = await this.migrationEngine().reconcileAfterReenroll(jobId, canonicalSub);
      await this.c.audit.record('idp.migration.reconciled', actor.sub, { jobId, canonicalSub });
      return this.publicJob(job);
    } catch (e) {
      throw new HttpError(409, 'RECONCILE_REFUSED', { detail: e instanceof Error ? e.message : String(e) });
    }
  }

  async migrationHistory(actor: Account, jobId: string) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    const job = await this.persistence.jobs.get(jobId);
    if (!job) throw new HttpError(404, 'JOB_UNKNOWN');
    const events = await this.persistence.audit.list(jobId);
    return redactSecrets({
      jobId,
      events: events.map((e) => ({
        seq: e.seq,
        type: e.type,
        at: e.at,
        canonicalSub: e.canonicalSub ?? null,
        detail: e.detail ?? {},
      })),
    });
  }

  async migrationEvidenceExport(actor: Account, jobId: string) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    if (!JOB_ID_RE.test(jobId)) throw new HttpError(404, 'JOB_UNKNOWN');
    const job = await this.getMigrationJob(actor, jobId);
    const history = await this.migrationHistory(actor, jobId);
    await this.c.audit.record('idp.migration.evidence_exported', actor.sub, { jobId });
    return redactSecrets({
      evidence: 'BUILT',
      exportedAt: new Date().toISOString(),
      exportedBy: actor.sub,
      authorization: 'identity.provider.view',
      realUserMigrationGate: REAL_USER_MIGRATION_GATE,
      secretsIncluded: false,
      passwordsIncluded: false,
      otpIncluded: false,
      refreshTokensIncluded: false,
      recoveryCodesIncluded: false,
      job,
      history: history.events,
    });
  }

  async modes(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    const mode = await this.ensureModeRow();
    const sc = this.scope();
    const row = await this.pool().query(`SELECT mode, previous_mode AS "previousMode", updated_at AS "updatedAt", break_glass AS "breakGlass" FROM idp_operating_modes WHERE scope_kind=$1 AND scope_key=$2`, [sc.kind, sc.key]);
    return { scope: sc, ...(row.rows[0] ?? { mode }), routing: getAuthRoutingPolicy(mode) };
  }

  async transitionModeExecute(actor: Account, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.MODE_TRANSITION);
    const to = String(body.to ?? '') as IdpOperatingMode;
    const approvalId = String(body.approvalId ?? '');
    const expectedVersion = typeof body.expectedRowVersion === 'number' ? body.expectedRowVersion : null;
    const from = await this.ensureModeRow();
    assertModeTransition(from, to);
    // FINAL-GAP-07 / FINAL-SEC-01 / R10-21: mandatory recovery preflight from probe-backed readiness.
    const readiness = await this.deriveServerReadiness(actor);
    const preflight = runTransitionPreflight({
      from,
      to,
      recovery: await this.effectiveRecovery(actor),
      ...readiness,
      isolatedEnv: this.isIsolatedRehearsal(),
      syntheticOnly: true,
    });
    if (!preflight.ok) {
      await this.c.audit.record('idp.recovery.preflight_blocked', actor.sub, {
        from,
        to,
        blockedCodes: preflight.blockedCodes,
      });
      throw new HttpError(409, 'RECOVERY_PREFLIGHT_FAILED', { preflight });
    }
    const subjectRef = `mode:${this.scope().key}`;
    const digest = payloadDigest({ action: 'mode_transition', from, to });
    await this.loadApprovalForExecution(approvalId, 'mode_transition', subjectRef, digest);
    if (isFounderOnlyIdpEnvironment(this.c.deployment.environment) && (to === 'KEYCLOAK_ONLY' || to === 'MIGRATION_IN_PROGRESS')) {
      throw new HttpError(403, 'FOUNDER_ENVIRONMENT_MODE_BLOCKED');
    }
    const sc = this.scope();
    const upd =
      expectedVersion == null
        ? await this.pool().query(
            `UPDATE idp_operating_modes SET previous_mode=$3, mode=$4, updated_by=$5, updated_at=now(), row_version=row_version+1
              WHERE scope_kind=$1 AND scope_key=$2 AND mode=$6`,
            [sc.kind, sc.key, from, to, actor.sub, from],
          )
        : await this.pool().query(
            `UPDATE idp_operating_modes SET previous_mode=$3, mode=$4, updated_by=$5, updated_at=now(), row_version=row_version+1
              WHERE scope_kind=$1 AND scope_key=$2 AND mode=$6 AND row_version=$7`,
            [sc.kind, sc.key, from, to, actor.sub, from, expectedVersion],
          );
    if ((upd.rowCount ?? 0) === 0) throw new HttpError(409, 'CONCURRENT_MODE_TRANSITION');
    await this.pool().query(`UPDATE idp_change_approvals SET execution_status='executed', executed_at=$2 WHERE id=$1`, [approvalId, nowDate(this.c)]);
    this.invalidateEffectiveConfigCache(`mode_transition:${from}->${to}`);
    await this.c.audit.record('idp.mode.transitioned', actor.sub, { from, to, approvalId, recoveryPreflight: true });
    return { from, to, recoveryPreflight: preflight };
  }

  /**
   * Resolve server-verified authenticator proofs for administrative recovery / break-glass.
   * Accepts opaque infraAttestationId (server-minted) or webauthnAssertion (verified via Passkeys).
   * Never trusts assertedAuthenticator / stepUpFresh / infra_console_session body strings.
   */
  private async resolveVerifiedRecoveryProofs(
    actor: Account,
    session: RecoveryCallerSession,
    body: Record<string, unknown>,
  ): Promise<{ actor: RecoveryWorkflowActor; infraVerified: boolean; webauthnVerified: boolean }> {
    const sc = this.scope();
    let infraVerified = false;
    const attestationId = typeof body.infraAttestationId === 'string' ? body.infraAttestationId : '';
    if (attestationId) {
      const consumed = await this.infraAttestations.consume({
        id: attestationId,
        principalSub: actor.sub,
        environment: this.c.deployment.environment,
        scopeKind: sc.kind,
        scopeKey: sc.key,
        secret: this.infraAttestationSecret(),
        now: new Date(this.c.now() * 1000),
      });
      if (!consumed.ok) throw new HttpError(403, consumed.code);
      infraVerified = true;
    }
    const webauthnVerified = await this.verifyWebauthnRecoveryAssertion(actor, body);
    const recoveryActor = await this.deriveRecoveryActor(actor, session, {
      infraAttestationVerified: infraVerified,
      webauthnAssertionVerified: webauthnVerified,
    });
    return { actor: recoveryActor, infraVerified, webauthnVerified };
  }

  async mintInfraConsoleAttestation(actor: Account, session: RecoveryCallerSession, body: Record<string, unknown> = {}) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    this.requireIsolatedRehearsal();
    const recovery = await this.effectiveRecovery(actor);
    const derived = await this.deriveRecoveryActor(actor, session);
    if (!derived.stepUpFresh) throw new HttpError(403, 'RECOVERY_STEP_UP_REQUIRED');
    const authz = authorizeRecoveryWorkflow('preflight', derived, recovery);
    if (!authz.ok) throw new HttpError(403, authz.code, { message: authz.message });
    if (!authz.principal.authenticators.includes('infra_console_session')) {
      throw new HttpError(403, 'INFRA_CONSOLE_NOT_GRANTED');
    }
    const sc = this.scope();
    const minted = await this.infraAttestations.mint({
      principalSub: actor.sub,
      environment: this.c.deployment.environment,
      scopeKind: sc.kind,
      scopeKey: sc.key,
      ttlSeconds: Math.min(this.c.cfg.stepUp.freshnessSeconds, 300),
      secret: this.infraAttestationSecret(),
      now: new Date(this.c.now() * 1000),
    });
    await this.c.audit.record('idp.recovery.infra_attestation_minted', actor.sub, {
      attestationId: minted.id,
      expiresAt: minted.expiresAt,
      outOfBandBoundary: recovery.outOfBandBoundary.kind,
    });
    return { attestationId: minted.id, expiresAt: minted.expiresAt, evidence: 'BUILT' as const };
  }

  async breakGlass(actor: Account, session: RecoveryCallerSession, body: Record<string, unknown>) {
    refuseTrust(body);
    if (!actor.roles.includes('platform_owner') && !actor.roles.includes('super_admin')) {
      throw new HttpError(403, 'PLATFORM_OWNER_REQUIRED');
    }
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.ROLLBACK);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    const recovery = await this.effectiveRecovery(actor);
    const proofs = await this.resolveVerifiedRecoveryProofs(actor, session, body);
    const authz = authorizeRecoveryWorkflow('break_glass_rollback', proofs.actor, recovery);
    if (!authz.ok) throw new HttpError(403, authz.code, { message: authz.message });
    const sc = this.scope();
    const from = await this.ensureModeRow();
    const to: IdpOperatingMode = from === 'COGNITO_ONLY' ? 'COGNITO_ONLY' : 'ROLLBACK_IN_PROGRESS';
    if (from !== 'COGNITO_ONLY') {
      assertModeTransition(from, to);
      const upd = await this.pool().query(
        `UPDATE idp_operating_modes SET previous_mode=$3, mode=$4, updated_by=$5, break_glass=true, updated_at=now(), row_version=row_version+1
          WHERE scope_kind=$1 AND scope_key=$2 AND mode=$6`,
        [sc.kind, sc.key, from, to, actor.sub, from],
      );
      if ((upd.rowCount ?? 0) === 0) throw new HttpError(409, 'CONCURRENT_MODE_TRANSITION');
      this.invalidateEffectiveConfigCache(`break_glass:${from}->${to}`);
    }
    await this.c.audit.record('idp.recovery.break_glass', actor.sub, {
      from,
      to,
      reason: String(body.reason ?? '').slice(0, 300),
      outOfBandBoundary: recovery.outOfBandBoundary.kind,
      authenticator: proofs.actor.assertedAuthenticator,
      permanentBackdoor: false,
    });
    return { from, to, breakGlass: true, outOfBandBoundary: recovery.outOfBandBoundary.kind, liveCutoverClaimed: false };
  }

  async recoveryConfig(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    const cfg = await this.effectiveRecovery(actor);
    return {
      evidence: 'BUILT',
      policyVersion: cfg.policyVersion,
      cognitoDefaultPreserved: cfg.cognitoDefaultPreserved,
      keycloakCutover: cfg.keycloakCutover,
      liveRealUserMigration: cfg.liveRealUserMigration,
      minLivePrincipals: cfg.minLivePrincipals,
      maxDrillAgeDays: cfg.maxDrillAgeDays,
      lastSuccessfulDrillAt: cfg.lastSuccessfulDrillAt,
      outOfBandBoundary: cfg.outOfBandBoundary,
      principalCount: cfg.principals.length,
      // Never return a standing secret — only labels + authenticator kinds.
      principals: cfg.principals.map((p) => ({
        label: p.label,
        authenticators: p.authenticators,
        roles: p.roles,
        expiresAt: p.expiresAt,
        drillOnly: Boolean(p.drillOnly),
        approvalRef: p.approvalRef,
      })),
    };
  }

  async validateRecovery(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    const v = validateAdminRecoveryConfig(await this.effectiveRecovery(actor));
    return v.ok ? { ok: true as const, policyVersion: v.config.policyVersion } : { ok: false as const, errors: v.errors };
  }

  async recoveryPreflight(actor: Account, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    const from = (typeof body.from === 'string' ? body.from : await this.ensureModeRow()) as IdpOperatingMode;
    const to = String(body.to ?? 'COEXISTENCE') as IdpOperatingMode;
    const readiness = await this.deriveServerReadiness(actor);
    const report = runTransitionPreflight({
      from,
      to,
      recovery: await this.effectiveRecovery(actor),
      ...readiness,
      isolatedEnv: this.isIsolatedRehearsal(),
      syntheticOnly: true,
    });
    await this.c.audit.record('idp.recovery.preflight', actor.sub, {
      from,
      to,
      ok: report.ok,
      blockedCodes: report.blockedCodes,
    });
    return report;
  }

  /** R10-21: expose bound recovery readiness probe evidence (non-destructive). */
  async recoveryProbes(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    const report = await this.runRecoveryProbes(actor);
    await this.c.audit.record('idp.recovery.probes', actor.sub, {
      ok: report.ok,
      policyRevision: report.policyRevision,
      blockedCodes: report.blockedCodes,
      probeStatuses: report.probes.map((p) => `${p.id}:${p.status}`),
      configurationDigest: report.binding.configurationDigest,
      environment: report.binding.environment,
      market: report.binding.market,
      population: report.binding.population,
      scope: report.binding.scope,
      timestamp: report.binding.timestamp,
      expiration: report.binding.expiration,
      residuals: report.residuals,
      liveCutoverClaimed: false,
    });
    return {
      evidence: 'FIXTURE_TESTED' as const,
      hostedPassClaimed: false,
      ...report,
    };
  }

  async recoveryDrill(actor: Account, session: RecoveryCallerSession, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    this.requireIsolatedRehearsal();
    const recovery = await this.effectiveRecovery(actor);
    const recoveryActor = await this.deriveRecoveryActor(actor, session);
    const probeReport = await this.runRecoveryProbes(actor);
    const readiness = deriveReadinessFromServerFacts({
      hasPreviousConfigRevision: probeReport.readiness.previousConfigRecoverable,
      identityMappingsIntact: probeReport.readiness.identityMappingsIntact,
      signingKeysAndClientsReady: probeReport.readiness.signingKeysAndClientsReady,
      sessionInvalidationReady: probeReport.readiness.sessionInvalidationReady,
      rollbackFeasible: probeReport.readiness.rollbackFeasible,
    });
    const transitionFrom = typeof body.from === 'string' ? body.from : await this.ensureModeRow();
    const transitionTo = typeof body.to === 'string' ? body.to : 'COEXISTENCE';
    const result = runRecoveryDrill({
      recovery,
      actor: recoveryActor,
      readiness,
    });
    const sc = this.scope();
    const market = sc.kind === 'market' ? sc.key : 'EG';
    const population = sc.kind === 'population' ? sc.key : 'all';
    const activeCfg = await this.pool().query<{ revision: number; config_digest: string }>(
      `SELECT revision, config_digest FROM idp_provider_configs
        WHERE scope_kind=$1 AND scope_key=$2 AND state='ACTIVE' ORDER BY updated_at DESC LIMIT 1`,
      [sc.kind, sc.key],
    );
    const mode = await this.ensureModeRow();
    const evidence = createDrillEvidenceRecord({
      drillId: result.drillId,
      at: result.at,
      environment: this.c.deployment.environment,
      market,
      population,
      providerMode: mode,
      transitionFrom: String(transitionFrom),
      transitionTo: String(transitionTo),
      configVersion: activeCfg.rows[0] ? String(activeCfg.rows[0].revision) : null,
      configDigest: activeCfg.rows[0]?.config_digest ?? null,
      policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
      principalSub: actor.sub,
      authenticator: recoveryActor.assertedAuthenticator,
      authMethod: recoveryActor.assertedAuthenticator,
      maxDrillAgeDays: recovery.maxDrillAgeDays,
      steps: result.checks.map((c) => `${c.id}:${c.status}`),
      result: result.ok ? 'pass' : 'fail',
      auditRef: `idp.recovery.drill:${result.drillId}`,
      isolatedEnv: true,
    });
    await this.drillStore.record(evidence);
    await this.c.audit.record('idp.recovery.drill', actor.sub, {
      ok: result.ok,
      drillId: result.drillId,
      liveCutoverClaimed: false,
      evidenceBound: true,
      environment: evidence.environment,
      market: evidence.market,
      population: evidence.population,
      configDigest: evidence.configDigest,
      policyVersion: evidence.policyVersion,
      principalSub: evidence.principalSub,
      authMethod: evidence.authMethod,
      transitionFrom: evidence.transitionFrom,
      transitionTo: evidence.transitionTo,
      at: evidence.at,
      expiresAt: evidence.expiresAt,
      auditRef: evidence.auditRef,
      probeStatuses: probeReport.probes.map((p) => `${p.id}:${p.status}`),
      probeBlockedCodes: probeReport.blockedCodes,
      isolationOk: probeReport.isolationOk,
      readiness: probeReport.readiness,
    });
    const binding = await this.currentDrillBindingContext();
    const stillValid = result.ok && isDrillEvidenceValidForReadiness(evidence, binding);
    const lastSuccessfulDrillAt = stillValid ? evidence.at : await this.latestBoundDrillAt();
    return {
      ...result,
      lastSuccessfulDrillAt,
      evidence: 'FIXTURE_TESTED' as const,
      evidenceBinding: {
        environment: evidence.environment,
        market: evidence.market,
        population: evidence.population,
        configDigest: evidence.configDigest,
        policyVersion: evidence.policyVersion,
        expiresAt: evidence.expiresAt,
        validForReadiness: stillValid,
      },
      // R10-21: expose probe breakdown so CI failures show which readiness probes failed.
      readinessProbes: {
        ok: probeReport.ok,
        isolationOk: probeReport.isolationOk,
        blockedCodes: probeReport.blockedCodes,
        readiness: probeReport.readiness,
        probes: probeReport.probes.map((p) => ({
          id: p.id,
          status: p.status,
          detail: p.detail,
          evidenceLabel: p.evidenceLabel,
        })),
      },
    };
  }

  async administrativeRecovery(actor: Account, session: RecoveryCallerSession, body: Record<string, unknown>) {
    refuseTrust(body);
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY);
    this.requireIsolatedRehearsal();
    const from = await this.ensureModeRow();
    const failedMode = (typeof body.failedMode === 'string' ? body.failedMode : from) as IdpOperatingMode;
    const restoreMode = (typeof body.restoreMode === 'string' ? body.restoreMode : 'ROLLBACK_IN_PROGRESS') as IdpOperatingMode;
    const proofs = await this.resolveVerifiedRecoveryProofs(actor, session, body);
    const readiness = await this.deriveServerReadiness(actor);
    const result = executeAdministrativeRecovery({
      failedMode,
      restoreMode,
      recovery: await this.effectiveRecovery(actor),
      actor: proofs.actor,
      previousConfigRecoverable: readiness.previousConfigRecoverable,
      rollbackFeasible: readiness.rollbackFeasible,
      isolatedEnv: true,
      syntheticOnly: true,
      reason: String(body.reason ?? 'administrative recovery after failed synthetic transition'),
    });
    if (!result.ok) throw new HttpError(409, result.code ?? 'ADMIN_RECOVERY_FAILED', { result });
    const sc = this.scope();
    if (failedMode !== restoreMode) {
      // Synthetic rehearsal may declare a failedMode that was never written; concurrency still binds to the live row.
      const live = await this.pool().query<{ mode: string; row_version: number }>(
        `SELECT mode, row_version FROM idp_operating_modes WHERE scope_kind=$1 AND scope_key=$2`,
        [sc.kind, sc.key],
      );
      const currentMode = live.rows[0]?.mode ?? from;
      const rowVersion = live.rows[0]?.row_version;
      const upd = await this.pool().query(
        `UPDATE idp_operating_modes SET previous_mode=$3, mode=$4, updated_by=$5, break_glass=true, updated_at=now(), row_version=row_version+1
          WHERE scope_kind=$1 AND scope_key=$2 AND mode=$6 AND row_version=$7`,
        [sc.kind, sc.key, failedMode, restoreMode, actor.sub, currentMode, rowVersion],
      );
      if ((upd.rowCount ?? 0) === 0) throw new HttpError(409, 'CONCURRENT_MODE_TRANSITION');
      this.invalidateEffectiveConfigCache(`admin_recovery:${failedMode}->${restoreMode}`);
    }
    // After recovery, revoke sessions for the acting principal as a session-invalidation proof path.
    if (typeof this.c.hooks?.revokeSessions === 'function') {
      // Do not revoke the caller's own sessions mid-request; revoke is exercised via readiness + audit.
      await this.c.audit.record('idp.recovery.sessions_invalidation_ready', actor.sub, {
        sessionInvalidationReady: readiness.sessionInvalidationReady,
      });
    }
    await this.c.audit.record(result.audit.type, actor.sub, {
      ...result.audit,
      from: result.from,
      to: result.to,
      outOfBandBoundary: result.outOfBandBoundary,
      liveCutoverClaimed: false,
      previousConfigRecoverable: readiness.previousConfigRecoverable,
      identityMappingsIntact: readiness.identityMappingsIntact,
    });
    return result;
  }

  auditRecent(actor: Account) {
    requirePerm(actor, IDENTITY_PROVIDER_PERMISSIONS.VIEW);
    return { note: 'Use Passport audit_events via ops console; idp.* types recorded on mutations' };
  }
}