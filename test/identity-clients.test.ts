import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';

const idp = JSON.parse(readFileSync(join(process.cwd(), 'config/idp.json'), 'utf8')) as {
  clients: { clientId: string }[];
  identityProvider: { defaultForNewInstalls: string; keycloakCutover?: string };
  multiProvider?: { defaultOperatingMode?: string };
};

describe('idp client registry + Keycloak cutover gate', () => {
  it('keeps Cognito as default operating mode until admin enables Keycloak', () => {
    expect(idp.clients.length).toBeGreaterThanOrEqual(14);
    expect(idp.identityProvider.defaultForNewInstalls).toBe('cognito');
    expect(idp.identityProvider.keycloakCutover).toBe('admin_opt_in');
    expect(idp.multiProvider?.defaultOperatingMode ?? 'COGNITO_ONLY').toBe('COGNITO_ONLY');
  });
});
