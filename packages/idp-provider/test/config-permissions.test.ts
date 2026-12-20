import { describe, expect, it } from 'vitest';
import {
  assertNoPlaintextSecrets,
  defaultMultiProviderConfig,
  isSecretRef,
  parseMultiProviderConfig,
  resolveScopeConfig,
} from '../src/config.js';
import {
  ALL_IDENTITY_PROVIDER_PERMISSIONS,
  assertMarketplaceDoesNotAutoGetIdpPerms,
  hasIdentityProviderPermission,
  IDENTITY_PROVIDER_PERMISSIONS,
} from '../src/permissions.js';
import { DEFAULT_IDP_OPERATING_MODE } from '../src/modes.js';

describe('IDP-03 configuration model', () => {
  it('defaults to Cognito continuation and secret references only', () => {
    // Issuers are passed from config/fixtures (ADR-059: no host literals in runtime src).
    const cfg = defaultMultiProviderConfig({
      cognitoIssuer: 'https://account.kiorly.com',
      keycloakIssuer: 'https://account.eg.kiorly.com/realms/kiorly-consumer',
    });
    expect(cfg.schemaVersion).toBe(1);
    expect(cfg.defaultOperatingMode).toBe(DEFAULT_IDP_OPERATING_MODE);
    expect(cfg.defaultOperatingMode).toBe('COGNITO_ONLY');
    expect(() => assertNoPlaintextSecrets(cfg)).not.toThrow();
    const prod = resolveScopeConfig(cfg, { environment: 'production' });
    expect(prod.operatingMode).toBe('COGNITO_ONLY');
    expect(prod.providers.find((p) => p.kind === 'keycloak')?.enabled).toBe(false);
    expect(isSecretRef('aws-sm:/kiorly/prod/passport/cognito-client')).toBe(true);
    expect(isSecretRef('plaintext-secret')).toBe(false);
  });

  it('local-only default has no production scope until issuers are supplied', () => {
    const cfg = defaultMultiProviderConfig();
    expect(cfg.scopes.map((s) => s.key)).toEqual(['local']);
    expect(resolveScopeConfig(cfg, { environment: 'production' }).key).toBe('local');
  });

  it('rejects plaintext client secrets in config', () => {
    const raw = {
      schemaVersion: 1,
      defaultOperatingMode: 'COGNITO_ONLY',
      globalTrustedIssuers: { issuers: [], audiences: [] },
      scopes: [
        {
          scope: 'environment',
          key: 'x',
          operatingMode: 'COGNITO_ONLY',
          providers: [
            {
              kind: 'cognito',
              issuer: 'https://account.kiorly.com',
              enabled: true,
              clientSecretRef: 'not-a-ref',
            },
          ],
          trustedIssuers: { issuers: [], audiences: [] },
        },
      ],
    };
    expect(() => parseMultiProviderConfig(raw)).toThrow(/secret reference/);
  });
});

describe('IDP-06 identity.provider permissions', () => {
  it('documents permission keys and steward grant path', () => {
    expect(ALL_IDENTITY_PROVIDER_PERMISSIONS).toContain('identity.provider.migrate.apply');
    expect(IDENTITY_PROVIDER_PERMISSIONS.VIEW).toBe('identity.provider.view');
    expect(
      hasIdentityProviderPermission({ roles: ['identity_provider_steward'] }, IDENTITY_PROVIDER_PERMISSIONS.CONFIGURE),
    ).toBe(true);
  });

  it('does not auto-grant to Marketplace or Business super admins', () => {
    expect(
      hasIdentityProviderPermission(
        { roles: ['marketplace_super_admin'] },
        IDENTITY_PROVIDER_PERMISSIONS.MIGRATE_APPLY,
      ),
    ).toBe(false);
    expect(
      hasIdentityProviderPermission(
        { roles: ['business_super_admin'] },
        IDENTITY_PROVIDER_PERMISSIONS.MODE_TRANSITION,
      ),
    ).toBe(false);
    expect(() => assertMarketplaceDoesNotAutoGetIdpPerms()).not.toThrow();
  });
});
