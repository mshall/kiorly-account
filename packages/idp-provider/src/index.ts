/**
 * @kiorly/idp-provider — Wave 1 multi-provider IdP abstraction for Kiorly Passport.
 *
 * Officially supports AWS Cognito and self-hosted Keycloak.
 * Default operating mode keeps Cognito continuation (COGNITO_ONLY).
 * No forced migration; no silent failover; Passport remains the branded governance layer.
 */

export * from './types.js';
export * from './contracts.js';
export * from './capabilities.js';
export * from './modes.js';
export * from './config.js';
export * from './permissions.js';
export * from './identity-mapping.js';
export * from './token-validation.js';
export * from './adapters/index.js';
export * from './migration/index.js';
export * from './lifecycle/index.js';
export * from './persistence/index.js';
export * from './control-plane/index.js';
export * from './security/secrets.js';
export * from './security/ssrf.js';
export * from './token-verification.js';
export * from './coexistence-verifier-factory.js';
export * from './effective-config.js';
export * from './recovery/index.js';
export * from './journeys/index.js';
