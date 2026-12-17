#!/usr/bin/env node
// Builds Docs/guides/_labels.lock.json: the exact shipped labels (ar, en, fr, es) that the guides quote, read from the product source at a pinned commit.
// Usage: node tools/guides/extract-labels.mjs --esbuild <path> [--passport .] [--marketplace <repo>] [--clinic <repo>] [--check]
// Sources are read with `git show origin/main:<path>` so no extra checkout is needed. No network, no secrets.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { guideLabelRefs } from './kfb-lib.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const esbuild = arg('esbuild', 'esbuild');
const mkt = arg('marketplace'); const clinic = arg('clinic'); const bmRepo = arg('bm');
const git = (repo, ...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const show = (repo, rel) => git(repo, 'show', `origin/main:${rel}`);
const sha = (repo) => git(repo, 'rev-parse', '--short', 'origin/main').trim();
const flat = (o, p = '', out = {}) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) flat(v, p ? `${p}.${k}` : k, out); else out[p] = String(o); return out; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kfb-labels-'));
const bundleAndRun = (entry, outName) => {
  const out = path.join(tmp, outName);
  execFileSync(esbuild, [entry, '--bundle', '--platform=node', '--format=esm', `--outfile=${out}`, '--log-level=error', '--jsx=automatic', '--loader:.json=json', `--alias:@kiorly/locale=${path.join(root, 'tools/guides/stub-locale.ts')}`]);
  return JSON.parse(execFileSync('node', [out], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));
};

const dumps = {};
// 1. Passport UI (this repo)
if (fs.existsSync(path.join(root, 'tools/guides/dump-passport-labels.ts'))) dumps.passport = { sourceVersion: `kiorly-account@${git(root, 'rev-parse', '--short', 'HEAD').trim()}`, data: bundleAndRun(path.join(root, 'tools/guides/dump-passport-labels.ts'), 'passport.mjs') };
// 2. Provider application (marketplace web, ar + en only: fr/es are not shipped there)
if (mkt) {
  const d = {};
  for (const l of ['en', 'ar']) d[l] = flat(JSON.parse(show(mkt, `apps/web/src/i18n/apply.${l}.json`)));
  dumps.apply = { sourceVersion: `kiorly-marketplace@${sha(mkt)}`, data: d };
}
// 3. Clinic web (plan and billing, credit, migration intake)
if (clinic) {
  const base = path.join(tmp, 'clinic'); const files = ['plan-billing/plan-billing-strings.ts', 'plan-billing/plan-billing-strings.fr.json', 'plan-billing/plan-billing-strings.es.json', 'credits/credits-strings.ts', 'credits/credits-strings.fr.json', 'credits/credits-strings.es.json'];
  for (const f of files) { const p = path.join(base, 'features', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, show(clinic, `apps/web/src/features/${f}`)); }
  fs.writeFileSync(path.join(base, 'features/dump.ts'), `
import { planBillingEn, planBillingAr } from "./plan-billing/plan-billing-strings";
import pfr from "./plan-billing/plan-billing-strings.fr.json";
import pes from "./plan-billing/plan-billing-strings.es.json";
import { creditsEn, creditsAr } from "./credits/credits-strings";
import cfr from "./credits/credits-strings.fr.json";
import ces from "./credits/credits-strings.es.json";
const flat = (o: any, p = "", out: Record<string,string> = {}) => { if (o && typeof o === "object") for (const [k,v] of Object.entries(o)) flat(v, p?\`\${p}.\${k}\`:k, out); else out[p]=String(o); return out; };
const out: any = { en: {}, ar: {}, fr: {}, es: {} };
const add = (pre: string, en: any, ar: any, fr: any, es: any) => { Object.assign(out.en, flat(en, pre)); Object.assign(out.ar, flat(ar, pre)); Object.assign(out.fr, flat(fr, pre)); Object.assign(out.es, flat(es, pre)); };
add("planBilling", planBillingEn, planBillingAr, pfr, pes); add("credits", creditsEn, creditsAr, cfr, ces);
process.stdout.write(JSON.stringify(out));`);
  const d = bundleAndRun(path.join(base, 'features/dump.ts'), 'clinic.mjs');
  for (const l of ['en', 'ar', 'fr', 'es']) Object.assign(d[l], flat(JSON.parse(show(clinic, `apps/web/src/locales/${l}.json`))));
  dumps.clinic = { sourceVersion: `kiorly-clinics-management@${sha(clinic)}`, data: d };
}

// 4. Kiorly for Business mobile (working tree of the worktree; its own dump tool)
if (bmRepo) {
  const raw = bundleAndRun(path.join(bmRepo, 'tools/guides/dump-labels.ts'), 'bm.mjs'); delete raw._held;
  dumps.bm = { sourceVersion: `kiorly-business-mobile@${git(bmRepo, 'rev-parse', '--short', 'HEAD').trim()}`, data: raw };
}

// Collect every label the guides quote.
const srcDir = path.join(root, 'Docs/guides/src');
const wanted = {};
for (const f of fs.readdirSync(srcDir).filter((n) => n.endsWith('.mjs') && !n.startsWith('_'))) {
  const g = (await import(pathToFileURL(path.join(srcDir, f)).href)).default;
  for (const ref of guideLabelRefs(g)) { const [s, ...k] = ref.split(':'); (wanted[s] ??= new Set()).add(k.join(':')); }
}
const lockPath = path.join(root, 'Docs/guides/_labels.lock.json');
const old = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : {};
const lock = { ...old };
const missing = [];
for (const [s, keys] of Object.entries(wanted)) {
  const dump = dumps[s];
  if (!dump) { if (!old[s]) missing.push(`${s}: no source given`); continue; }
  lock[s] = { sourceVersion: dump.sourceVersion, keys: {} };
  for (const k of [...keys].sort()) {
    const row = {}; for (const l of ['ar', 'en', 'fr', 'es']) if (dump.data[l]?.[k] != null) row[l] = dump.data[l][k];
    if (!row.en && !row.ar) missing.push(`${s}:${k}`);
    lock[s].keys[k] = row;
  }
}
if (missing.length) { console.error('MISSING labels:\n' + missing.join('\n')); process.exit(1); }
if (process.argv.includes('--check')) { const same = JSON.stringify(lock) === JSON.stringify(old); console.log(same ? 'lock is current' : 'lock DRIFT'); process.exit(same ? 0 : 2); }
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 1) + '\n');
console.log('lock written:', Object.entries(lock).map(([s, v]) => `${s}=${Object.keys(v.keys).length} keys @ ${v.sourceVersion}`).join('; '));
