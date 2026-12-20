#!/usr/bin/env node
// Lightweight separation boundary check for kiorly-account (DS-2 STEP 2, additive, read-only).
// Resolves this repository's imports and flags two boundary regressions:
//   1. an import of another product/zone repository package (marketplace, provider services, a product app)
//   2. a relative import that resolves outside this repository
// Host literals are intentionally NOT checked here: kiorly-account legitimately owns the kiorly.com domain and IdP configuration.
// Usage: node scripts/separation-boundary.mjs  ->  "separation-boundary: OK" (exit 0) or violations (exit 1).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SCAN_DIRS = ['packages', 'apps', 'config'];
const SKIP = new Set(['node_modules', 'dist', 'build', 'coverage', '.git']);
const IGNORE_FILE = /(\.spec\.|\.test\.|\.md$|\.json$|\.lock$|\.tgz$)/;

const walk = (d) => { try { return readdirSync(d).flatMap((f) => { if (SKIP.has(f)) return []; const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }); } catch { return []; } };
const files = [...new Set(SCAN_DIRS.flatMap((d) => walk(join(ROOT, d))))].filter((f) => /\.(ts|tsx|mjs|js)$/.test(f) && !IGNORE_FILE.test(relative(ROOT, f).replaceAll('\\', '/')));

const CROSS_ZONE = /^@kiorly\/(marketplace|provider|dental|lab|pharmacy|radiology|clinics)[^/]*(\/|$)/;

/** Return the boundary violations found in one file's text (exported for the unit test). */
export function scanText(relPath, src) {
  const out = [];
  if (IGNORE_FILE.test(relPath.replaceAll('\\', '/'))) return out;
  const code = String(src).replace(/`(?:\\.[^`\\]|\\\\)*`/gs, '``').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  for (const m of code.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) {
    const spec = m[1];
    if (spec.startsWith('.')) {
      const target = resolve(dirname(join(ROOT, relPath)), spec);
      if (!target.startsWith(ROOT + '/')) out.push(`${relPath}: relative import escapes the repository: ${spec}`);
    } else if (CROSS_ZONE.test(spec)) out.push(`${relPath}: imports another zone/repository package: ${spec}`);
  }
  return out;
}

export function scan() { return files.flatMap((f) => scanText(relative(ROOT, f), readFileSync(f, 'utf8'))); }

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const v = scan();
  if (v.length) { console.error('separation-boundary violations:\n' + v.join('\n')); process.exit(1); }
  console.log('separation-boundary: OK');
}
