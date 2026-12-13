import { describe, expect, it } from 'vitest';
import {
  CanonicalIdentityRegistry,
  IdentityLinkError,
  PROVIDER_IDENTITY_BINDINGS_MIGRATION_SKETCH,
} from '../src/identity-mapping.js';

describe('IDP-02 canonical identity mapping', () => {
  it('keeps canonical sub independent of provider subjects', () => {
    const registry = new CanonicalIdentityRegistry();
    const identity = registry.createIdentity({ sub: '01ARZ3NDEKTSV4RRFFQ69G5FAV' });
    const binding = registry.linkBinding(identity.sub, {
      issuer: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_ABC',
      subject: 'provider-sub-111',
      provider: 'cognito',
      status: 'active',
    });
    expect(binding.canonicalSub).toBe(identity.sub);
    expect(binding.subject).not.toBe(identity.sub);
    expect(registry.findByBinding(binding.issuer, binding.subject)?.sub).toBe(identity.sub);
  });

  it('enforces uniqueness by issuer+subject', () => {
    const registry = new CanonicalIdentityRegistry();
    const a = registry.createIdentity();
    const b = registry.createIdentity();
    registry.linkBinding(a.sub, {
      issuer: 'https://issuer.example/realms/kiorly',
      subject: 'same-sub',
      provider: 'keycloak',
      status: 'active',
    });
    expect(() =>
      registry.linkBinding(b.sub, {
        issuer: 'https://issuer.example/realms/kiorly',
        subject: 'same-sub',
        provider: 'keycloak',
        status: 'active',
      }),
    ).toThrow(IdentityLinkError);
  });

  it('refuses auto-link by email/phone/name alone', () => {
    const registry = new CanonicalIdentityRegistry();
    try {
      registry.rejectAutoLinkByAttributes({
        issuer: 'https://issuer',
        subject: 'x',
        provider: 'cognito',
        email: 'same@example.com',
        phone: '+201000000001',
        displayName: 'Amira',
      });
      expect.unreachable('expected auto-link rejection');
    } catch (e) {
      expect(e).toBeInstanceOf(IdentityLinkError);
      expect((e as IdentityLinkError).code).toBe('AUTO_LINK_FORBIDDEN');
    }
  });

  it('documents additive migration sketch without applying it', () => {
    expect(PROVIDER_IDENTITY_BINDINGS_MIGRATION_SKETCH).toContain('provider_identity_bindings');
    expect(PROVIDER_IDENTITY_BINDINGS_MIGRATION_SKETCH).toContain('PRIMARY KEY (issuer, provider_subject)');
  });
});
