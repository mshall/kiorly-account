/**
 * V4-P0-IDP-01 lock: Cognito default / Keycloak cutover OFF evidence stays honest.
 * Does not enable cutover. Does not claim hosted Keycloak PASS.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DEFAULT_IDP_OPERATING_MODE } from '../packages/idp-provider/src/types.js';

const ROOT = process.cwd();
const idp = JSON.parse(readFileSync(join(ROOT, 'config/idp.json'), 'utf8')) as {
  identityProvider: {
    defaultForNewInstalls: string;
    keycloakCutover?: string;
    legacyManaged?: string;
  };
  multiProvider?: {
    defaultOperatingMode?: string;
    adminRecovery?: { keycloakCutover?: string; cognitoDefaultPreserved?: boolean; liveRealUserMigration?: boolean };
    persistence?: { allowRealUsers?: boolean; realUserMigrationGate?: string };
    scopes?: Array<{
      operatingMode?: string;
      providers?: Array<{ kind: string; enabled: boolean }>;
    }>;
  };
};

const EVIDENCE = join(ROOT, 'Docs/evidence/v4-p0-idp-01');

describe('V4-P0-IDP-01 Cognito default / Keycloak cutover OFF', () => {
  it('keeps Cognito as default and Keycloak cutover off in config + code', () => {
    assert.equal(DEFAULT_IDP_OPERATING_MODE, 'COGNITO_ONLY');
    assert.equal(idp.identityProvider.defaultForNewInstalls, 'cognito');
    assert.equal(idp.identityProvider.legacyManaged, 'cognito');
    assert.equal(idp.identityProvider.keycloakCutover, 'admin_opt_in');
    assert.equal(idp.multiProvider?.defaultOperatingMode, 'COGNITO_ONLY');
    assert.equal(idp.multiProvider?.adminRecovery?.keycloakCutover, 'off');
    assert.equal(idp.multiProvider?.adminRecovery?.cognitoDefaultPreserved, true);
    assert.equal(idp.multiProvider?.adminRecovery?.liveRealUserMigration, false);
    assert.equal(idp.multiProvider?.persistence?.allowRealUsers, false);
    assert.equal(idp.multiProvider?.persistence?.realUserMigrationGate, 'BLOCKED_FOUNDER');
    for (const scope of idp.multiProvider?.scopes ?? []) {
      assert.equal(scope.operatingMode, 'COGNITO_ONLY');
      const cognito = scope.providers?.find((p) => p.kind === 'cognito');
      const keycloak = scope.providers?.find((p) => p.kind === 'keycloak');
      assert.equal(cognito?.enabled, true);
      assert.equal(keycloak?.enabled, false);
    }
  });

  it('keeps committed probe evidence for Passport TEST discovery (not Keycloak)', () => {
    const discoveryPath = join(EVIDENCE, 'passport-test-openid-configuration.json');
    assert.equal(existsSync(discoveryPath), true);
    const discovery = JSON.parse(readFileSync(discoveryPath, 'utf8')) as { issuer?: string };
    assert.equal(discovery.issuer, 'https://passport.test.kiorly.com');
    assert.equal(discovery.issuer?.includes('/realms/'), false);
    assert.equal(discovery.issuer?.includes('cognito-idp'), false);
  });

  it('records business.test legacy kiorly API brand debt without inventing api.test.kiorly.com', () => {
    const htmlPath = join(EVIDENCE, 'business-test-html-endpoints.json');
    const plansPath = join(EVIDENCE, 'clinic-plans-probe.json');
    assert.equal(existsSync(htmlPath), true);
    assert.equal(existsSync(plansPath), true);
    const html = JSON.parse(readFileSync(htmlPath, 'utf8')) as {
      data_endpoint: string[];
      data_apply_flags: string[];
    };
    assert.ok(html.data_endpoint.includes('https://api.test.kiorly.com/api/v1/public/plans'));
    assert.ok(html.data_endpoint.includes('https://api.test.kiorly.com/api/v1/public/leads'));
    assert.ok(html.data_apply_flags.some((u) => u.startsWith('https://api.test.kiorly.com/api/v1/flags/effective')));
    assert.equal(html.data_endpoint.some((u) => u.includes('api.test.kiorly.com')), false);
    const plans = JSON.parse(readFileSync(plansPath, 'utf8')) as Record<
      string,
      { clinic: { plans: Array<{ id: string; monthly_egp: string | null }> } }
    >;
    for (const host of ['api.test.kiorly.com', 'test.kiorly.com']) {
      const monthly = Object.fromEntries(plans[host].clinic.plans.map((p) => [p.id, p.monthly_egp]));
      assert.equal(monthly.lite, '699');
      assert.equal(monthly.pro, '1599');
      assert.equal(monthly.clinic, '2999');
    }
  });
});
