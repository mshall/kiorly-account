import { getCapabilities, getCapability, isCapabilityUsable } from '../capabilities.js';
import type { IdpProviderAdapter } from '../contracts.js';
import type {
  AuthInitiationRequest,
  AuthInitiationResult,
  CapabilityEntry,
  CodeExchangeRequest,
  HealthCheckResult,
  IdpBackendKind,
  JwksDocument,
  MfaEnrollResult,
  MigrationEligibility,
  OidcDiscoveryDocument,
  ProvisioningInput,
  StepUpResult,
  TokenSet,
  TokenValidationInput,
  ValidatedTokenClaims,
  CanonicalSubjectId,
  ExternalIdentityBinding,
  IdpCapability,
} from '../types.js';
import { UnsupportedIdpCapabilityError } from '../types.js';
import { decodeJwtPayloadUnsafe, rejectUntrustedTokenClaims } from '../token-validation.js';

export interface AdapterEndpoints {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  endSessionEndpoint?: string;
  revocationEndpoint?: string;
}

export abstract class BaseIdpAdapter implements IdpProviderAdapter {
  abstract readonly kind: IdpBackendKind;
  protected abstract endpoints: AdapterEndpoints;

  discoverCapabilities(): CapabilityEntry[] {
    return getCapabilities(this.kind);
  }

  protected requireCapability(capability: IdpCapability): void {
    if (!isCapabilityUsable(this.kind, capability)) {
      throw new UnsupportedIdpCapabilityError(this.kind, capability);
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    this.requireCapability('health_checks');
    return {
      provider: this.kind,
      healthy: Boolean(this.endpoints.issuer),
      checkedAt: new Date().toISOString(),
      details: {
        issuer: this.endpoints.issuer,
        discoveryConfigured: Boolean(this.endpoints.authorizationEndpoint),
        supportLevel: getCapability(this.kind, 'health_checks').support,
      },
    };
  }

  async getOidcDiscovery(): Promise<OidcDiscoveryDocument> {
    this.requireCapability('oidc_discovery');
    return {
      issuer: this.endpoints.issuer,
      authorization_endpoint: this.endpoints.authorizationEndpoint,
      token_endpoint: this.endpoints.tokenEndpoint,
      jwks_uri: this.endpoints.jwksUri,
      end_session_endpoint: this.endpoints.endSessionEndpoint,
      revocation_endpoint: this.endpoints.revocationEndpoint,
    };
  }

  async initiateAuth(req: AuthInitiationRequest): Promise<AuthInitiationResult> {
    this.requireCapability('auth_initiation');
    this.requireCapability('auth_code_pkce');
    const url = new URL(this.endpoints.authorizationEndpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', req.clientId);
    url.searchParams.set('redirect_uri', req.redirectUri);
    url.searchParams.set('scope', req.scope);
    url.searchParams.set('state', req.state);
    url.searchParams.set('nonce', req.nonce);
    url.searchParams.set('code_challenge', req.codeChallenge);
    url.searchParams.set('code_challenge_method', req.codeChallengeMethod);
    if (req.loginHint) url.searchParams.set('login_hint', req.loginHint);
    if (req.acrValues) url.searchParams.set('acr_values', req.acrValues);
    return { authorizationUrl: url.toString(), provider: this.kind };
  }

  async exchangeAuthorizationCode(_req: CodeExchangeRequest): Promise<TokenSet> {
    this.requireCapability('auth_code_pkce');
    // Wave 1: contract only — live HTTP exchange is IDP-05/runtime wiring.
    throw new UnsupportedIdpCapabilityError(
      this.kind,
      'auth_code_pkce',
      `${this.kind} code exchange is not wired for live HTTP in Wave 1 (engineering contracts only)`,
    );
  }

  async validateToken(input: TokenValidationInput): Promise<ValidatedTokenClaims> {
    this.requireCapability('token_validation');
    const payload = decodeJwtPayloadUnsafe(input.token);
    rejectUntrustedTokenClaims(
      {
        iss: typeof payload.iss === 'string' ? payload.iss : undefined,
        aud: payload.aud as string | string[] | undefined,
        client_id: typeof payload.client_id === 'string' ? payload.client_id : undefined,
      },
      {
        expectedIssuers: input.expectedIssuers,
        expectedAudiences: input.expectedAudiences,
      },
    );
    return payload as ValidatedTokenClaims;
  }

  async getJwks(): Promise<JwksDocument> {
    this.requireCapability('jwks');
    return { keys: [] };
  }

  async refresh(_refreshToken: string, _clientId: string, _clientSecretRef?: string): Promise<TokenSet> {
    this.requireCapability('refresh');
    throw new UnsupportedIdpCapabilityError(
      this.kind,
      'refresh',
      `${this.kind} live refresh not wired in Wave 1`,
    );
  }

  async logout(opts: {
    idTokenHint?: string;
    postLogoutRedirectUri?: string;
    clientId?: string;
  }): Promise<{ endSessionUrl?: string }> {
    this.requireCapability('logout');
    if (!this.endpoints.endSessionEndpoint) return {};
    const url = new URL(this.endpoints.endSessionEndpoint);
    if (opts.idTokenHint) url.searchParams.set('id_token_hint', opts.idTokenHint);
    if (opts.postLogoutRedirectUri) url.searchParams.set('post_logout_redirect_uri', opts.postLogoutRedirectUri);
    if (opts.clientId) url.searchParams.set('client_id', opts.clientId);
    return { endSessionUrl: url.toString() };
  }

  abstract revokeSession(opts: { providerSubject: string; sid?: string }): Promise<void>;

  abstract provision(input: ProvisioningInput): Promise<{ providerSubject: string }>;

  abstract activate(providerSubject: string): Promise<void>;

  abstract suspend(providerSubject: string): Promise<void>;

  abstract recover(providerSubject: string): Promise<void>;

  abstract enrollMfa(providerSubject: string, method: 'totp' | 'passkey'): Promise<MfaEnrollResult>;

  abstract verifyMfa(
    providerSubject: string,
    method: 'totp' | 'passkey',
    proof: string,
  ): Promise<{ verified: boolean }>;

  abstract stepUp(
    providerSubject: string,
    method: 'totp' | 'passkey',
    proof: string,
  ): Promise<StepUpResult>;

  async mapExternalIdentity(
    binding: Omit<ExternalIdentityBinding, 'canonicalSub' | 'status'>,
  ): Promise<ExternalIdentityBinding> {
    this.requireCapability('federation_external_mapping');
    return {
      ...binding,
      provider: this.kind,
      canonicalSub: null,
      status: 'pending_link',
    };
  }

  async assessMigrationEligibility(canonicalSub: CanonicalSubjectId): Promise<MigrationEligibility> {
    this.requireCapability('migration_eligibility');
    // Adapters expose the contract hook; the IDP-08 MigrationEngine owns dry-run /
    // conflict / re-enroll assessment against synthetic snapshots. Without a cohort
    // context the adapter reports "needs engine" rather than claiming eligibility.
    return {
      canonicalSub,
      eligible: false,
      reasons: [
        'Use MigrationEngine.dryRun / assessAccountEligibility with a synthetic snapshot; adapter alone does not migrate users',
      ],
      sourceProvider: this.kind,
      targetProvider: this.kind === 'cognito' ? 'keycloak' : 'cognito',
    };
  }
}
