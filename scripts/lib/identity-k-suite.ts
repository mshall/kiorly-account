import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadManifest } from './identity-verify.js';

export const CANONICAL_K_IDS = Array.from({ length: 20 }, (_, i) => `K${String(i + 1).padStart(2, '0')}`);

export type LocalKStatus = 'LOCAL_FIXTURE_MAPPED' | 'NOT_APPLICABLE_LOCAL';
export type AwsTestKStatus = 'UNVERIFIED';

export type KSuiteCase = {
  id: string;
  scope: string;
  localStatus: LocalKStatus;
  awsTestStatus: AwsTestKStatus;
  mappedTests: string[];
  reason: string;
};

export type KSuiteDoc = {
  schemaVersion: number;
  manifestVersion: string;
  awsTestPassClaimed: false;
  productionLocked: true;
  realOtpForbidden: true;
  keycloakCutoverPr: number;
  verifyCli: string;
  cases: KSuiteCase[];
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_K_SUITE_PATH = join(ROOT, 'config/identity-k-suite.json');

export function loadKSuite(path = DEFAULT_K_SUITE_PATH): KSuiteDoc {
  const doc = JSON.parse(readFileSync(path, 'utf8')) as KSuiteDoc;
  if (doc.schemaVersion !== 1) throw new Error('identity-k-suite malformed: schemaVersion');
  if (doc.awsTestPassClaimed) throw new Error('identity-k-suite must not claim AWS TEST PASS');
  if (!doc.productionLocked) throw new Error('identity-k-suite must keep production locked');
  if (!doc.realOtpForbidden) throw new Error('identity-k-suite must forbid real OTP');
  if (!Array.isArray(doc.cases) || doc.cases.length === 0) throw new Error('identity-k-suite missing cases');
  return doc;
}

export function assertCanonicalCoverage(doc: KSuiteDoc): void {
  const ids = doc.cases.map((c) => c.id);
  if (ids.length !== CANONICAL_K_IDS.length) {
    throw new Error(`expected ${CANONICAL_K_IDS.length} K cases, got ${ids.length}`);
  }
  for (let i = 0; i < CANONICAL_K_IDS.length; i++) {
    if (ids[i] !== CANONICAL_K_IDS[i]) {
      throw new Error(`case order drift at ${i}: expected ${CANONICAL_K_IDS[i]}, got ${ids[i]}`);
    }
  }
  const manifest = loadManifest();
  const required = new Set(manifest.cases.map((c) => c.id));
  for (const id of CANONICAL_K_IDS) {
    if (!required.has(id)) throw new Error(`canonical ${id} missing from required-case manifest`);
  }
}

export function missingMappedFiles(doc: KSuiteDoc, root = ROOT): string[] {
  const missing: string[] = [];
  for (const row of doc.cases) {
    if (row.localStatus === 'NOT_APPLICABLE_LOCAL' && row.mappedTests.length > 0) {
      missing.push(`${row.id}: NOT_APPLICABLE_LOCAL must not list mappedTests`);
      continue;
    }
    if (row.localStatus === 'LOCAL_FIXTURE_MAPPED' && row.mappedTests.length === 0) {
      missing.push(`${row.id}: LOCAL_FIXTURE_MAPPED requires at least one mapped file`);
    }
    for (const rel of row.mappedTests) {
      if (!existsSync(join(root, rel))) missing.push(`${row.id}: missing ${rel}`);
    }
  }
  return missing;
}

export function forbiddenAwsPassClaims(doc: KSuiteDoc): string[] {
  const bad: string[] = [];
  if ((doc as { awsTestPassClaimed?: boolean }).awsTestPassClaimed) bad.push('document.awsTestPassClaimed');
  for (const row of doc.cases) {
    if (row.awsTestStatus !== 'UNVERIFIED') bad.push(`${row.id}.awsTestStatus=${row.awsTestStatus}`);
    if (!['LOCAL_FIXTURE_MAPPED', 'NOT_APPLICABLE_LOCAL'].includes(row.localStatus)) {
      bad.push(`${row.id}.localStatus=${row.localStatus}`);
    }
  }
  return bad;
}

export function notApplicableLocalIds(doc: KSuiteDoc): string[] {
  return doc.cases.filter((c) => c.localStatus === 'NOT_APPLICABLE_LOCAL').map((c) => c.id);
}
