/**
 * Stable internal contracts for IdP backends (IDP-01).
 * Adapters implement this interface; Passport governance stays above them.
 */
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
} from './types.js';

export interface IdpProviderAdapter {
  readonly kind: IdpBackendKind;

  /** Capability discovery — must match the published matrix for this adapter. */
  discoverCapabilities(): CapabilityEntry[];

  healthCheck(): Promise<HealthCheckResult>;

  getOidcDiscovery(): Promise<OidcDiscoveryDocument>;

  initiateAuth(req: AuthInitiationRequest): Promise<AuthInitiationResult>;

  exchangeAuthorizationCode(req: CodeExchangeRequest): Promise<TokenSet>;

  validateToken(input: TokenValidationInput): Promise<ValidatedTokenClaims>;

  getJwks(): Promise<JwksDocument>;

  refresh(refreshToken: string, clientId: string, clientSecretRef?: string): Promise<TokenSet>;

  logout(opts: { idTokenHint?: string; postLogoutRedirectUri?: string; clientId?: string }): Promise<{ endSessionUrl?: string }>;

  revokeSession(opts: { providerSubject: string; sid?: string }): Promise<void>;

  listSessions?(providerSubject: string): Promise<Array<{ sid: string; createdAt?: string }>>;

  provision(input: ProvisioningInput): Promise<{ providerSubject: string }>;

  activate(providerSubject: string): Promise<void>;

  suspend(providerSubject: string): Promise<void>;

  recover(providerSubject: string): Promise<void>;

  enrollMfa(providerSubject: string, method: 'totp' | 'passkey'): Promise<MfaEnrollResult>;

  verifyMfa(providerSubject: string, method: 'totp' | 'passkey', proof: string): Promise<{ verified: boolean }>;

  stepUp(providerSubject: string, method: 'totp' | 'passkey', proof: string): Promise<StepUpResult>;

  mapExternalIdentity(binding: Omit<ExternalIdentityBinding, 'canonicalSub' | 'status'>): Promise<ExternalIdentityBinding>;

  assessMigrationEligibility(canonicalSub: CanonicalSubjectId): Promise<MigrationEligibility>;
}
