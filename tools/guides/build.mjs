#!/usr/bin/env node
// Validates the guide sources and writes: per-locale Markdown, the feature-to-guide matrix, the coverage report and the index.
// Usage: node tools/guides/build.mjs [--check]   (--check fails if any generated file would change)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ACTION_KINDS, LOCALES, applicable, matrixRows, predicatesOf, renderGuide, reviewStatus, validateGuide } from './kfb-lib.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const guidesDir = path.join(root, 'Docs/guides');
const check = process.argv.includes('--check');
const lock = JSON.parse(fs.readFileSync(path.join(guidesDir, '_labels.lock.json'), 'utf8'));
const capturePath = path.join(guidesDir, 'screenshots/manifest.json');
const capture = fs.existsSync(capturePath) ? JSON.parse(fs.readFileSync(capturePath, 'utf8')) : { shots: [] };

const guides = [];
for (const f of fs.readdirSync(path.join(guidesDir, 'src')).filter((n) => n.endsWith('.mjs') && !n.startsWith('_')).sort()) {
  const g = (await import(pathToFileURL(path.join(guidesDir, 'src', f)).href)).default;
  g.sourceVersion = lock[g.labelSurface]?.sourceVersion ?? 'UNKNOWN';
  g.shots = capture.shots.filter((s) => s.guideId === g.id).map((s) => s.id);
  if (g.shots.length) g.lastVerifiedResult = 'LABELS_VERIFIED_FROM_SOURCE; SCREENSHOT_CAPTURED_LOCAL_SYNTHETIC';
  guides.push(g);
}
const problems = guides.flatMap((g) => validateGuide(g, lock));
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

const writes = new Map();
const put = (rel, text) => writes.set(rel, text);
for (const g of guides) for (const loc of LOCALES) put(`Docs/guides/${g.area}/${g.id}/${loc}.md`, renderGuide(g, lock, loc));

// Matrix
const rows = guides.flatMap((g) => matrixRows(g));
put('Docs/guides/matrix/feature-guide-matrix.json', JSON.stringify({ schema: 'KFB-CORE-interim-1', fields: Object.keys(rows[0]), rows }, null, 1) + '\n');

// Coverage from the code inventory
const inv = JSON.parse(fs.readFileSync(path.join(guidesDir, 'matrix/code-inventory.json'), 'utf8'));
const bySurface = {};
for (const g of guides) for (const ref of new Set([...g.steps.map((s) => s.l).filter(Boolean)])) { const [s, ...k] = ref.split(':'); (bySurface[g.labelSurface] ??= new Set()).add(k.join(':')); }
const SURF = { passport: 'passport', apply: 'apply', clinic: null };
const cov = [];
for (const s of inv.surfaces) {
  const used = new Set();
  for (const g of guides) {
    const owns = g.coverSurface === s.id;
    if (!owns) continue;
    for (const st of g.steps) if (st.l) used.add(st.l.split(':').slice(1).join(':'));
    for (const loc of ['en']) for (const m of JSON.stringify(g[loc]).matchAll(/\{\{[a-z]+:([^}]+)\}\}/g)) used.add(m[1]);
  }
  const keys = s.actionKeys.filter((k) => !k.dynamic);
  const covered = keys.filter((k) => used.has(k.key)); const uncovered = keys.filter((k) => !used.has(k.key));
  const internal = s.id === 'passport-internal';
  cov.push({ surface: s.id, product: s.product, module: s.module, owner: s.owner, sourceVersion: s.sourceVersion, internalExcluded: internal, actionKeys: keys.length, dynamicKeys: s.actionKeys.length - keys.length, covered: internal ? 0 : covered.length, uncoveredKeys: internal ? [] : uncovered.map((k) => k.key), percent: internal || !keys.length ? null : Math.round((100 * covered.length) / keys.length) });
}
const perLocale = guides.map((g) => ({ guideId: g.id, area: g.area, product: g.product, labelSurface: g.labelSurface, locales: Object.fromEntries(LOCALES.map((l) => {
  const refs = g.steps.filter((s) => s.l).map((s) => s.l); let shown = 0;
  for (const r of refs) { const row = lock[r.split(':')[0]].keys[r.split(':').slice(1).join(':')]; if (row[l]) shown += 1; }
  return [l, { articleExists: true, status: reviewStatus(g, l), stepLabelsShippedInLocale: `${shown}/${refs.length}` }];
})) }));
const matrixCounts = { rows: rows.length, byProduct: {}, byArea: {}, byActionType: {} };
for (const r of rows) { matrixCounts.byProduct[r.product] = (matrixCounts.byProduct[r.product] ?? 0) + 1; matrixCounts.byActionType[r.actionType] = (matrixCounts.byActionType[r.actionType] ?? 0) + 1; }
for (const g of guides) matrixCounts.byArea[g.area] = (matrixCounts.byArea[g.area] ?? 0) + 1;
put('Docs/guides/matrix/coverage.json', JSON.stringify({ generatedFrom: 'tools/guides/build.mjs', guides: guides.length, articlesPerLocale: Object.fromEntries(LOCALES.map((l) => [l, guides.length])), matrix: matrixCounts, surfaces: cov, perGuideLocale: perLocale }, null, 1) + '\n');

const md = ['# Coverage (generated)', '', `Guides: ${guides.length}; articles per locale: ${guides.length}; matrix rows (one per actionable step): ${rows.length}.`, '',
  '| Surface | Product | Action label keys in code | Covered by a guide | Percent | Source |', '|---|---|---|---|---|---|',
  ...cov.map((c) => `| ${c.surface} | ${c.product} | ${c.actionKeys} (+${c.dynamicKeys} dynamic) | ${c.internalExcluded ? 'excluded (internal)' : c.covered} | ${c.percent ?? 'n/a'}${c.percent == null ? '' : '%'} | ${c.sourceVersion} |`), '',
  '"Covered" means an action label is quoted by a guide step or inside a guide. Everything else is listed in coverage.json under `uncoveredKeys`; nothing is excluded for failing to fit.', '',
  '| Guide | Area | ar | en | fr | es | Step labels shipped in fr / es |', '|---|---|---|---|---|---|---|',
  ...perLocale.map((p) => `| ${p.guideId} | ${p.area} | yes | yes | yes (MACHINE_DRAFT) | yes (MACHINE_DRAFT) | ${p.locales.fr.stepLabelsShippedInLocale} / ${p.locales.es.stepLabelsShippedInLocale} |`), ''];
put('Docs/guides/matrix/COVERAGE.md', md.join('\n'));

const idx = ['# Visual guides: account, provider acquisition, owner and finance, migration (generated index)', '', 'Source of truth: `Docs/guides/src/*.mjs`. Do not edit the rendered files by hand; run `node tools/guides/build.mjs`.', '', '| Guide | Area | Risk | Sensitive (NEEDS_NATIVE_REVIEW) | Source version | Articles |', '|---|---|---|---|---|---|',
  ...guides.map((g) => `| ${g.id} | ${g.area} | ${g.riskTier} | ${g.sensitive ? 'yes' : 'no'} | ${g.sourceVersion} | ${LOCALES.map((l) => `[${l}](${g.area}/${g.id}/${l}.md)`).join(' ')} |`), ''];
put('Docs/guides/INDEX.md', idx.join('\n'));

let drift = 0;
for (const [rel, text] of writes) {
  const abs = path.join(root, rel);
  if (check) { if (!fs.existsSync(abs) || fs.readFileSync(abs, 'utf8') !== text) { drift += 1; console.error('DRIFT', rel); } continue; }
  fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, text);
}
if (check && drift) process.exit(2);
console.log(`${check ? 'checked' : 'wrote'} ${writes.size} files: ${guides.length} guides x ${LOCALES.length} locales, ${rows.length} matrix rows`);
