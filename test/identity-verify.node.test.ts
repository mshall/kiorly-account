import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  countHistoricalMatrix,
  evaluateVerify,
  loadManifest,
  reportFromHistoricalAcceptance,
  type RunnerEvidence,
  type VerifyReport,
} from '../scripts/lib/identity-verify.js';
import { resolvePlacement } from '../scripts/lib/identity-placement.js';

const expected: RunnerEvidence = {
  digest: 'sha256:identity-verify-p0-pin',
  gitSha: 'abc123def456',
  env: 'aws-test',
  market: 'EG',
  runId: 'run-2026-12-13T00',
  runner: 'identity-verify-fixture',
};

function pass(id: string, ev: RunnerEvidence = expected): VerifyReport['results'] {
  return [{ id, result: 'PASS', evidence: ev }];
}

function completeReport(gate: 'local' | 'aws-test', ev: RunnerEvidence): VerifyReport {
  const manifest = loadManifest();
  const ids = manifest.gates[gate].requiredCaseIds;
  return {
    schemaVersion: 1,
    gate,
    env: gate,
    market: ev.market,
    expected: ev,
    results: ids.flatMap((id) => pass(id, ev) ?? []),
  };
}

describe('identity verify (required-case manifest)', () => {
  it('historical 5 PASS / 13 NOT RUN / 2 BLOCKED fails verify (old gate only looked for FAIL)', () => {
    const report = reportFromHistoricalAcceptance();
    const counts = countHistoricalMatrix(report.results ?? []);
    assert.equal(counts.pass, 5);
    assert.equal(counts.notRun, 13);
    assert.equal(counts.blocked, 2);
    assert.equal(counts.fail, 0);
    const summary = evaluateVerify({ report, expected, gate: 'aws-test', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.equal(summary.passRows, 5);
    assert.equal(summary.notRun, 13);
    assert.equal(summary.blocked, 2);
    assert.ok(summary.issues.some((i) => i.code === 'NOT RUN'));
    assert.ok(summary.issues.some((i) => i.code === 'BLOCKED'));
    assert.ok(summary.issues.some((i) => i.code === 'missing-proof'));
  });

  it('empty report is incomplete', () => {
    const summary = evaluateVerify({ report: { schemaVersion: 1, results: [] }, expected, gate: 'aws-test', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.some((i) => i.code === 'omitted'));
    assert.equal(summary.validPass, 0);
  });

  it('omitted requirement fails', () => {
    const ev = { ...expected, env: 'local', market: 'EG' };
    const report: VerifyReport = {
      schemaVersion: 1,
      results: ['K02', 'K13', 'K14', 'K15'].flatMap((id) => pass(id, ev) ?? []),
    };
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.some((i) => i.caseId === 'K18' && i.code === 'omitted'));
  });

  it('duplicate PASS fails', () => {
    const ev = { ...expected, env: 'local' };
    const report: VerifyReport = {
      schemaVersion: 1,
      results: ['K02', 'K13', 'K14', 'K15', 'K18'].flatMap((id) =>
        id === 'K02' ? [...(pass(id, ev) ?? []), ...(pass(id, ev) ?? [])] : pass(id, ev) ?? [],
      ),
    };
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.some((i) => i.code === 'duplicate' && i.caseId === 'K02'));
  });

  it('wrong SHA fails', () => {
    const ev = { ...expected, env: 'local' };
    const report = completeReport('local', { ...ev, gitSha: 'deadbeef' });
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.every((i) => i.code === 'wrong-sha'));
  });

  it('wrong market fails', () => {
    const ev = { ...expected, env: 'local', market: 'EG' };
    const report = completeReport('local', { ...ev, market: 'AE' });
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.every((i) => i.code === 'wrong-market'));
  });

  it('missing proof on PASS fails', () => {
    const ev = { ...expected, env: 'local' };
    const report: VerifyReport = {
      schemaVersion: 1,
      results: loadManifest().gates.local.requiredCaseIds.map((id) => ({ id, result: 'PASS' })),
    };
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.every((i) => i.code === 'missing-proof'));
  });

  it('stale replay (wrong runId) fails', () => {
    const ev = { ...expected, env: 'local' };
    const report = completeReport('local', { ...ev, runId: 'old-run' });
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, false);
    assert.ok(summary.issues.every((i) => i.code === 'stale-replay'));
  });

  it('complete valid report passes local gate', () => {
    const ev = { ...expected, env: 'local' };
    const report = completeReport('local', ev);
    const summary = evaluateVerify({ report, expected: ev, gate: 'local', market: 'EG' });
    assert.equal(summary.complete, true);
    assert.equal(summary.validPass, 5);
    assert.equal(summary.issues.length, 0);
  });

  it('blocked production apply does not block isolated TEST verify', () => {
    assert.throws(
      () => resolvePlacement({ env: 'production', market: 'EG', observed: { apply: true, founderApprovalRef: 'FD-x' } }),
      /locked/,
    );
    const test = resolvePlacement({ env: 'aws-test', market: 'EG', observed: { apply: false } });
    assert.equal(test.provider, 'aws');
    assert.equal(test.region, 'eu-central-1');
    const ev = { ...expected, env: 'aws-test' };
    const report = completeReport('aws-test', ev);
    const summary = evaluateVerify({ report, expected: ev, gate: 'aws-test', market: 'SA' });
    assert.equal(summary.complete, false);
    const ok = evaluateVerify({ report, expected: ev, gate: 'aws-test', market: 'EG' });
    assert.equal(ok.complete, true);
  });

  it('CLI verify exits nonzero on historical matrix; status exits 0', () => {
    const dir = mkdtempSync(join(tmpdir(), 'idv-'));
    const reportPath = join(dir, 'report.json');
    writeFileSync(reportPath, JSON.stringify(reportFromHistoricalAcceptance()));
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
        expected.digest,
        '--sha',
        expected.gitSha,
        '--run-id',
        expected.runId,
      ],
      { encoding: 'utf8', cwd: join(import.meta.dirname, '..') },
    );
    assert.notEqual(verify.status, 0);
    const status = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/identity.ts', 'status', '--env', 'aws-test', '--market', 'EG', '--report', reportPath],
      { encoding: 'utf8', cwd: join(import.meta.dirname, '..') },
    );
    assert.equal(status.status, 0);
    const deploy = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/identity.ts', 'deploy', '--env', 'aws-test', '--market', 'EG'],
      { encoding: 'utf8', cwd: join(import.meta.dirname, '..') },
    );
    assert.equal(deploy.status, 2);
    assert.match(deploy.stdout, /BLOCKED/);
    const prodDeploy = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/identity.ts', 'deploy', '--env', 'production', '--market', 'EG'],
      { encoding: 'utf8', cwd: join(import.meta.dirname, '..') },
    );
    assert.notEqual(prodDeploy.status, 0);
  });
});
