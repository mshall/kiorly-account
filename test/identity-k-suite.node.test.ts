import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  CANONICAL_K_IDS,
  assertCanonicalCoverage,
  forbiddenAwsPassClaims,
  loadKSuite,
  missingMappedFiles,
  notApplicableLocalIds,
} from '../scripts/lib/identity-k-suite.js';
import { evaluateVerify, loadManifest, type RunnerEvidence } from '../scripts/lib/identity-verify.js';
import { resolvePlacement } from '../scripts/lib/identity-placement.js';

const ROOT = join(import.meta.dirname, '..');

describe('identity K01–K20 fixture map', () => {
  it('covers canonical K01–K20 without claiming AWS TEST PASS', () => {
    const doc = loadKSuite();
    assertCanonicalCoverage(doc);
    assert.equal(doc.cases.length, 20);
    assert.deepEqual(
      doc.cases.map((c) => c.id),
      CANONICAL_K_IDS,
    );
    assert.equal(doc.awsTestPassClaimed, false);
    assert.equal(doc.productionLocked, true);
    assert.equal(doc.realOtpForbidden, true);
    assert.equal(doc.keycloakCutoverPr, 64);
    assert.equal(doc.verifyCli, 'scripts/identity.ts');
    assert.equal(forbiddenAwsPassClaims(doc).length, 0);
    const missing = missingMappedFiles(doc);
    assert.equal(missing.length, 0, missing.join('\n'));
    const na = notApplicableLocalIds(doc);
    assert.ok(na.includes('K01'));
    assert.ok(na.includes('K10'));
    assert.ok(na.includes('K12'));
    assert.ok(na.includes('K16'));
    assert.ok(na.includes('K19'));
    assert.ok(na.includes('K20'));
    assert.ok(na.length >= 6);
    const k03 = doc.cases.find((c) => c.id === 'K03');
    const k04 = doc.cases.find((c) => c.id === 'K04');
    const k05 = doc.cases.find((c) => c.id === 'K05');
    const k15 = doc.cases.find((c) => c.id === 'K15');
    assert.equal(k03?.localStatus, 'LOCAL_FIXTURE_MAPPED');
    assert.ok(k03?.mappedTests.some((p) => p.includes('flow.test.ts')));
    assert.equal(k04?.localStatus, 'LOCAL_FIXTURE_MAPPED');
    assert.match(k04?.reason ?? '', /Real OTP|live messaging forbidden/i);
    assert.ok(k04?.mappedTests.some((p) => p.includes('keycloak-phone-otp-e2e.test.ts')));
    assert.ok(k04?.mappedTests.some((p) => p.includes('k04-phone-otp-isolated.ts')));
    assert.equal(k05?.localStatus, 'LOCAL_FIXTURE_MAPPED');
    assert.ok(k05?.mappedTests.some((p) => p.includes('ka03-passkey')));
    assert.equal(k15?.mappedTests.includes('test/identity-placement.node.test.ts'), true);
  });

  it('keeps production apply locked and does not treat the map as aws-test verify PASS', () => {
    assert.throws(
      () => resolvePlacement({ env: 'production', market: 'EG', observed: { apply: true, founderApprovalRef: 'FD-x' } }),
      /locked/,
    );
    const expected: RunnerEvidence = {
      digest: 'sha256:identity-verify-p0-pin',
      gitSha: 'not-a-runner',
      env: 'aws-test',
      market: 'EG',
      runId: 'k-suite-must-not-pass',
      runner: 'identity-k-suite',
    };
    const mapped = loadKSuite();
    const report = {
      schemaVersion: 1,
      gate: 'aws-test',
      results: mapped.cases.map((c) => ({
        id: c.id,
        result: c.localStatus === 'LOCAL_FIXTURE_MAPPED' ? 'PASS' : 'NOT RUN',
        justification: 'mapping is not runner evidence',
      })),
    };
    const summary = evaluateVerify({ report, expected, gate: 'aws-test', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.validPass < loadManifest().gates['aws-test'].requiredCaseIds.length);
    assert.ok(summary.issues.some((i) => i.code === 'NOT RUN' || i.code === 'missing-proof'));
  });

  it('CLI status stays exit 0; verify on the mapping file is incomplete', () => {
    const dir = mkdtempSync(join(tmpdir(), 'k-suite-'));
    const reportPath = join(dir, 'map-as-report.json');
    writeFileSync(reportPath, JSON.stringify({ schemaVersion: 1, results: loadKSuite().cases.map((c) => ({ id: c.id, result: 'NOT RUN' })) }));
    const status = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/identity.ts', 'status', '--env', 'aws-test', '--market', 'EG', '--report', reportPath],
      { encoding: 'utf8', cwd: ROOT },
    );
    assert.equal(status.status, 0);
    const verify = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        'scripts/identity.ts',
        'verify',
        '--env',
        'aws-test',
        '--market',
        'EG',
        '--report',
        reportPath,
        '--digest',
        'sha256:identity-verify-p0-pin',
        '--sha',
        'abc',
        '--run-id',
        'k-suite',
      ],
      { encoding: 'utf8', cwd: ROOT },
    );
    assert.notEqual(verify.status, 0);
    const doctor = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/identity.ts', 'doctor'], {
      encoding: 'utf8',
      cwd: ROOT,
    });
    assert.equal(doctor.status, 0);
    assert.match(doctor.stdout, /"productionLocked": true/);
  });
});
