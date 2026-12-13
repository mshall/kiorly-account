import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type IdentityEnv, normalizeEnv, normalizeMarket, resolvePlacement } from './identity-placement.js';

export type IdentityGate = IdentityEnv;

export type RunnerEvidence = {
  digest: string;
  gitSha: string;
  env: string;
  market: string;
  runId: string;
  runner: string;
};

export type CaseOutcome = 'PASS' | 'FAIL' | 'NOT RUN' | 'BLOCKED';

export type CaseResultRow = {
  id: string;
  result: string;
  evidence?: Partial<RunnerEvidence> | null;
  justification?: string;
};

export type VerifyReport = {
  schemaVersion?: number;
  gate?: string;
  env?: string;
  market?: string;
  client?: string;
  expected?: Partial<RunnerEvidence>;
  results?: CaseResultRow[];
  cases?: CaseResultRow[];
};

export type RequiredCaseManifest = {
  schemaVersion: number;
  manifestVersion: string;
  releasePin: { digest: string };
  gates: Record<string, { env: string; locked: boolean; requiredCaseIds: string[] }>;
  cases: { id: string; scope: string; clients: string[]; markets: string[] }[];
};

export type ScopeRule = {
  id: string;
  reviewedBy: string;
  reviewedAt: string;
  gate?: string;
  env?: string;
  client?: string;
  market?: string;
  caseIds: string[];
  reason: string;
};

export type VerifyIssue = { caseId: string; code: string; message: string };

export type VerifySummary = {
  complete: boolean;
  gate: IdentityGate;
  env: IdentityGate;
  market: string;
  client: string;
  manifestVersion: string;
  required: number;
  notApplicable: number;
  validPass: number;
  passRows: number;
  notRun: number;
  blocked: number;
  fail: number;
  issues: VerifyIssue[];
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_MANIFEST_PATH = join(ROOT, 'config/identity-required-cases.json');
export const DEFAULT_SCOPE_PATH = join(ROOT, 'config/identity-scope-rules.json');
export const HISTORICAL_ACCEPTANCE_PATH = join(ROOT, 'Docs/KEYCLOAK_ACCEPTANCE.json');

export function loadManifest(path = DEFAULT_MANIFEST_PATH): RequiredCaseManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as RequiredCaseManifest;
}

export function loadScopeRules(path = DEFAULT_SCOPE_PATH): ScopeRule[] {
  const doc = JSON.parse(readFileSync(path, 'utf8')) as { rules: ScopeRule[] };
  return doc.rules ?? [];
}

function isEvidenceComplete(e: Partial<RunnerEvidence> | null | undefined): e is RunnerEvidence {
  if (!e || typeof e !== 'object') return false;
  const keys: (keyof RunnerEvidence)[] = ['digest', 'gitSha', 'env', 'market', 'runId', 'runner'];
  return keys.every((k) => typeof e[k] === 'string' && String(e[k]).trim().length > 0);
}

export function countHistoricalMatrix(rows: CaseResultRow[]): { pass: number; notRun: number; blocked: number; fail: number } {
  const pass = rows.filter((r) => r.result === 'PASS').length;
  const notRun = rows.filter((r) => r.result === 'NOT RUN').length;
  const blocked = rows.filter((r) => r.result === 'BLOCKED').length;
  const fail = rows.filter((r) => r.result === 'FAIL').length;
  return { pass, notRun, blocked, fail };
}

function ruleMatches(
  rule: ScopeRule,
  ctx: { gate: IdentityGate; env: IdentityGate; client: string; market: string },
): boolean {
  if (rule.gate && rule.gate !== ctx.gate) return false;
  if (rule.env && normalizeEnv(rule.env) !== ctx.env) return false;
  if (rule.client && rule.client !== '*' && rule.client !== ctx.client) return false;
  if (rule.market && rule.market !== '*' && rule.market !== ctx.market) return false;
  if (!rule.reviewedBy?.trim() || !rule.reviewedAt?.trim() || !rule.reason?.trim()) return false;
  return true;
}

export function notApplicableCaseIds(
  ctx: { gate: IdentityGate; env: IdentityGate; client: string; market: string },
  rules: ScopeRule[],
): Set<string> {
  const ids = new Set<string>();
  for (const rule of rules) {
    if (!ruleMatches(rule, ctx)) continue;
    for (const id of rule.caseIds) ids.add(id);
  }
  return ids;
}

export function requiredCaseIds(manifest: RequiredCaseManifest, gate: IdentityGate, na: Set<string>): string[] {
  const g = manifest.gates[gate];
  if (!g) throw new Error(`unknown gate: ${gate}`);
  return g.requiredCaseIds.filter((id) => !na.has(id));
}

function evidenceMatchesExpected(got: RunnerEvidence, expected: RunnerEvidence): string | null {
  if (got.digest !== expected.digest) return 'stale-or-wrong-digest';
  if (got.gitSha !== expected.gitSha) return 'wrong-sha';
  if (normalizeEnv(got.env) !== normalizeEnv(expected.env)) return 'wrong-env';
  if (normalizeMarket(got.market) !== normalizeMarket(expected.market)) return 'wrong-market';
  if (got.runId !== expected.runId) return 'stale-replay';
  if (!got.runner.trim()) return 'missing-proof';
  return null;
}

export function evaluateVerify(input: {
  report: VerifyReport;
  expected: RunnerEvidence;
  gate: IdentityGate;
  market: string;
  client?: string;
  manifest?: RequiredCaseManifest;
  scopeRules?: ScopeRule[];
}): VerifySummary {
  const manifest = input.manifest ?? loadManifest();
  const scopeRules = input.scopeRules ?? loadScopeRules();
  const env = input.gate;
  const market = normalizeMarket(input.market);
  const client = input.client ?? input.report.client ?? '*';
  const ctx = { gate: input.gate, env, client, market };
  const na = notApplicableCaseIds(ctx, scopeRules);
  const required = requiredCaseIds(manifest, input.gate, na);
  const rows = input.report.results ?? input.report.cases ?? [];
  const issues: VerifyIssue[] = [];
  if (normalizeMarket(input.expected.market) !== market) {
    issues.push({
      caseId: '*',
      code: 'wrong-market',
      message: `expected evidence market ${input.expected.market} does not match verify market ${market}`,
    });
  }
  if (normalizeEnv(input.expected.env) !== env) {
    issues.push({
      caseId: '*',
      code: 'wrong-env',
      message: `expected evidence env ${input.expected.env} does not match gate ${env}`,
    });
  }

  if (input.report.schemaVersion !== 1 && input.report.results === undefined && input.report.cases === undefined) {
    issues.push({ caseId: '*', code: 'malformed', message: 'report is empty or missing results' });
  }

  const byId = new Map<string, CaseResultRow[]>();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id.trim()) {
      issues.push({ caseId: row?.id ?? '?', code: 'malformed', message: 'result row missing id' });
      continue;
    }
    const list = byId.get(row.id) ?? [];
    list.push(row);
    byId.set(row.id, list);
  }

  let validPass = 0;
  let passRows = 0;
  let notRun = 0;
  let blocked = 0;
  let fail = 0;

  for (const id of required) {
    const hits = byId.get(id) ?? [];
    if (hits.length === 0) {
      issues.push({ caseId: id, code: 'omitted', message: 'required case missing from report' });
      continue;
    }
    const passHits = hits.filter((h) => h.result === 'PASS');
    passRows += passHits.length;
    notRun += hits.filter((h) => h.result === 'NOT RUN').length;
    blocked += hits.filter((h) => h.result === 'BLOCKED').length;
    fail += hits.filter((h) => h.result === 'FAIL').length;

    if (hits.some((h) => !['PASS', 'FAIL', 'NOT RUN', 'BLOCKED'].includes(h.result))) {
      issues.push({ caseId: id, code: 'malformed', message: `unrecognised result ${hits.map((h) => h.result).join(',')}` });
      continue;
    }
    if (hits.some((h) => h.result === 'FAIL')) {
      issues.push({ caseId: id, code: 'FAIL', message: 'required case FAIL' });
      continue;
    }
    if (hits.some((h) => h.result === 'NOT RUN')) {
      issues.push({ caseId: id, code: 'NOT RUN', message: 'required case NOT RUN' });
      continue;
    }
    if (hits.some((h) => h.result === 'BLOCKED')) {
      issues.push({ caseId: id, code: 'BLOCKED', message: 'required case BLOCKED' });
      continue;
    }
    if (passHits.length > 1) {
      issues.push({ caseId: id, code: 'duplicate', message: `duplicate PASS (${passHits.length})` });
      continue;
    }
    const row = passHits[0];
    if (!row || !isEvidenceComplete(row.evidence)) {
      issues.push({ caseId: id, code: 'missing-proof', message: 'PASS without runner evidence (digest/SHA/env/market/runId/runner)' });
      continue;
    }
    const mismatch = evidenceMatchesExpected(row.evidence, input.expected);
    if (mismatch) {
      issues.push({ caseId: id, code: mismatch, message: `evidence does not match expected ${mismatch}` });
      continue;
    }
    validPass += 1;
  }

  return {
    complete: issues.length === 0 && validPass === required.length,
    gate: input.gate,
    env,
    market,
    client,
    manifestVersion: manifest.manifestVersion,
    required: required.length,
    notApplicable: na.size,
    validPass,
    passRows,
    notRun,
    blocked,
    fail,
    issues,
  };
}

/** Isolated TEST verify never requires production apply to be unlocked. */
export function placementForVerify(env: string, market: string) {
  return resolvePlacement({ env, market, observed: { apply: false } });
}

export function reportFromHistoricalAcceptance(path = HISTORICAL_ACCEPTANCE_PATH): VerifyReport {
  const doc = JSON.parse(readFileSync(path, 'utf8')) as { cases: CaseResultRow[] };
  return { schemaVersion: 1, results: doc.cases };
}
