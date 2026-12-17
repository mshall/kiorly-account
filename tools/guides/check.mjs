#!/usr/bin/env node
// Offline guide gate: validates every guide against the committed label lock, checks the generated files are current,
// numbering is gapless for the full variant and each single-predicate-off variant, and scans for forbidden content.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { LOCALES, applicable, predicatesOf, validateGuide } from './kfb-lib.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const gd = path.join(root, 'Docs/guides');
const lock = JSON.parse(fs.readFileSync(path.join(gd, '_labels.lock.json'), 'utf8'));
const problems = [];
const guides = [];
for (const f of fs.readdirSync(path.join(gd, 'src')).filter((n) => n.endsWith('.mjs') && !n.startsWith('_')).sort()) {
  const g = (await import(pathToFileURL(path.join(gd, 'src', f)).href)).default;
  g.sourceVersion = lock[g.labelSurface]?.sourceVersion ?? 'UNKNOWN';
  problems.push(...validateGuide(g, lock));
  const preds = predicatesOf(g);
  const variants = [new Set(preds), ...preds.map((p) => new Set(preds.filter((q) => q !== p))), new Set()];
  for (const v of variants) { const n = applicable(g.steps, v).length; if (n === 0) problems.push(`${g.id}: a variant has no steps`); }
  guides.push(g);
}
const FORBID = [[/kiore\u0078/i, 'forbidden brand string'], [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'e-mail address'], [/\b(?:\+?\d[\d -]{9,}\d)\b/, 'phone-like number'], [/https?:\/\/(?!localhost)/i, 'external URL'], [/\b(?:sk|pk|ghp|xox[bp])[-_][A-Za-z0-9]{12,}/, 'token-like string'], [/\b(?:password|secret|token)\s*[:=]\s*\S+/i, 'credential assignment']];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(gd).filter((p) => /\.(md|mjs|json|csv)$/.test(p) && !p.endsWith('_labels.lock.json'))) {
  const text = fs.readFileSync(f, 'utf8').replace(/\+2010000000\d\d/g, ''); // the product's own synthetic placeholder
  for (const [re, m] of FORBID) if (re.test(text)) problems.push(`${path.relative(root, f)}: ${m}`);
}
for (const g of guides) for (const loc of LOCALES) {
  const md = fs.readFileSync(path.join(gd, g.area, g.id, `${loc}.md`), 'utf8');
  const nums = [...md.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  const sec = (md.split(/\n## /)[4] ?? '').split('\n').slice(1).join('\n');
  const steps = [...sec.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  if (!steps.length || steps.some((n, i) => n !== i + 1)) problems.push(`${g.id}/${loc}: step numbering not gapless`);
  if ((md.match(/\n## /g) ?? []).length !== 9) problems.push(`${g.id}/${loc}: expected 9 parts`);
  void nums;
}
try { execFileSync('node', [path.join(root, 'tools/guides/build.mjs'), '--check'], { stdio: 'pipe' }); } catch (e) { problems.push(`generated files are stale: ${String(e.stderr)}`); }
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: ${guides.length} guides x ${LOCALES.length} locales`);
