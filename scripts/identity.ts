#!/usr/bin/env tsx
/**
 * Identity operator surface (V5 P0 verification). No production apply. No secrets. No real OTP. No AI.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PlacementDeniedError, loadPlacement, resolvePlacement } from './lib/identity-placement.js';
import { loadAliases } from './lib/kiorly-aliases.js';
import {
  type IdentityGate,
  type RunnerEvidence,
  type VerifyReport,
  evaluateVerify,
  loadManifest,
  placementForVerify,
} from './lib/identity-verify.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cmd = process.argv[2] ?? 'help';
const flag = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

function help(): number {
  console.log(`identity <command>
  status  --env local|aws-test|post-deploy|pilot|production --market EG [--report <file>] [--client <id>]
  verify  --env ... --market EG --report <file> --digest <sha256> --sha <git> --run-id <id> [--client <id>]
  plan    --env aws-test --market EG
  deploy  --env aws-test --market EG
  doctor
`);
  return 0;
}

function clients() {
  const idp = JSON.parse(readFileSync(join(ROOT, 'config/idp.json'), 'utf8')) as {
    clients: { clientId: string }[];
  };
  return idp.clients;
}

function doctor(): number {
  const p = loadPlacement();
  const aliases = loadAliases();
  const manifest = loadManifest();
  const out = {
    providerDefault: 'unchanged (this programme is verification, not Keycloak cutover)',
    clientCount: clients().length,
    manifestVersion: manifest.manifestVersion,
    testPlacement: { provider: p.hosted_test.provider, region: p.hosted_test.region, accountId: p.hosted_test.accountId },
    productionEg: p.production.EG,
    productionLocked: true,
    retiredAliases: aliases.aliases.filter((a) => a.status === 'retired').map((a) => a.host),
  };
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

function plan(): number {
  const env = flag('--env');
  const market = flag('--market');
  if (!env || !market) {
    console.error('plan requires --env and --market');
    return 1;
  }
  try {
    const r = resolvePlacement({ env, market, observed: { apply: false } });
    console.log(JSON.stringify({ command: 'plan', apply: false, placement: r }, null, 2));
    return 0;
  } catch (e) {
    console.error((e as Error).message);
    return e instanceof PlacementDeniedError ? 3 : 1;
  }
}

function deploy(): number {
  const env = flag('--env');
  const market = flag('--market');
  if (!env || !market) {
    console.error('deploy requires --env and --market');
    return 1;
  }
  try {
    const r = resolvePlacement({ env, market, observed: { apply: true } });
    if (r.env !== 'aws-test') {
      console.error('deploy via this command is AWS TEST-only; production and pilot stay locked');
      return 3;
    }
    console.log(
      JSON.stringify(
        {
          command: 'deploy',
          status: 'BLOCKED',
          reason: 'AWS TEST identity overlay is not applied in this programme (no authorized TEST deploy role; no production apply).',
          placement: r,
          note: 'This BLOCKED deploy must not be treated as verify PASS. Run identity verify against a runner report.',
        },
        null,
        2,
      ),
    );
    return 2;
  } catch (e) {
    console.error((e as Error).message);
    return 3;
  }
}

function expectedFromFlags(env: string, market: string): RunnerEvidence | undefined {
  const digest = flag('--digest');
  const gitSha = flag('--sha');
  const runId = flag('--run-id');
  const runner = flag('--runner') ?? 'identity-verify';
  if (!digest || !gitSha || !runId) return undefined;
  return { digest, gitSha, env, market, runId, runner };
}

function loadReport(path: string): VerifyReport {
  return JSON.parse(readFileSync(path, 'utf8')) as VerifyReport;
}

function summarize(env: string, market: string, report: VerifyReport | undefined, expected: RunnerEvidence | undefined) {
  const gate = report?.gate ? (report.gate as IdentityGate) : (placementForVerify(env, market).env as IdentityGate);
  const client = flag('--client') ?? report?.client ?? '*';
  if (!report || !expected) {
    const manifest = loadManifest();
    const g = manifest.gates[gate];
    return {
      complete: false,
      gate,
      env: gate,
      market,
      client,
      manifestVersion: manifest.manifestVersion,
      required: g?.requiredCaseIds.length ?? 0,
      validPass: 0,
      issues: [{ caseId: '*', code: 'missing-report', message: report ? 'missing expected digest/sha/run-id' : 'no report' }],
    };
  }
  return evaluateVerify({ report, expected, gate, market, client });
}

function status(): number {
  const env = flag('--env');
  const market = flag('--market');
  if (!env || !market) {
    console.error('status requires --env and --market');
    return 1;
  }
  try {
    placementForVerify(env, market);
    const reportPath = flag('--report');
    const report = reportPath ? loadReport(reportPath) : undefined;
    const expected = expectedFromFlags(env, market);
    const summary = summarize(env, market, report, expected ?? (report?.expected as RunnerEvidence | undefined));
    console.log(JSON.stringify({ command: 'status', readonly: true, summary }, null, 2));
    return 0;
  } catch (e) {
    console.error((e as Error).message);
    return 3;
  }
}

function verify(): number {
  const env = flag('--env');
  const market = flag('--market');
  const reportPath = flag('--report');
  if (!env || !market || !reportPath) {
    console.error('verify requires --env --market --report');
    return 1;
  }
  try {
    placementForVerify(env, market);
    const report = loadReport(reportPath);
    const expected = expectedFromFlags(env, market) ?? (report.expected as RunnerEvidence | undefined);
    if (!expected) {
      console.error('verify requires --digest --sha --run-id (or report.expected)');
      return 1;
    }
    const summary = evaluateVerify({
      report,
      expected,
      gate: (report.gate as IdentityGate) ?? placementForVerify(env, market).env,
      market,
      client: flag('--client') ?? report.client ?? '*',
    });
    console.log(JSON.stringify({ command: 'verify', summary }, null, 2));
    return summary.complete ? 0 : 1;
  } catch (e) {
    console.error((e as Error).message);
    return 3;
  }
}

const code = (() => {
  switch (cmd) {
    case 'help':
    case '--help':
      return help();
    case 'doctor':
      return doctor();
    case 'plan':
      return plan();
    case 'deploy':
      return deploy();
    case 'status':
      return status();
    case 'verify':
      return verify();
    default:
      console.error(`unknown command ${cmd}`);
      help();
      return 1;
  }
})();
process.exit(code);
