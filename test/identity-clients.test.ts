import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';

const idp = JSON.parse(readFileSync(join(process.cwd(), 'config/idp.json'), 'utf8')) as {
  clients: { clientId: string }[];
  identityProvider: { defaultForNewInstalls: string };
};

describe('idp client registry', () => {
  it('keeps all 14 registered clients and Keycloak as default for new installs', () => {
    expect(idp.clients.map((c) => c.clientId).sort()).toEqual(
      [
        'kiorex-web',
        'kiorex-widget',
        'kiorex-ops',
        'kiorex-mobile',
        'kiorly',
        'kiorly-team',
        'kiorex-passport-web',
        'kiorly-clinic',
        'kiorly-pharmacy-web',
        'kiorly-lab-web',
        'kiorly-radiology-web',
        'kiorly-dental-web',
        'kiorly-home',
        'kiorex-platform-service',
      ].sort(),
    );
    expect(idp.identityProvider.defaultForNewInstalls).toBe('keycloak');
  });
});
