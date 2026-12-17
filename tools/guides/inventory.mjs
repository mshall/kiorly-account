#!/usr/bin/env node
// Code-derived denominator: every action-bearing label key found in the product source (buttons, confirm labels, links, switches, form fields).
// Config: tools/guides/inventory.config.json  ({ surfaces: [{ id, product, module, owner, source: "fs"|"git", root, ref?, prefixes:[...], exts:[...] }] })
// Usage: node tools/guides/inventory.mjs [--config file] [--root <repo root>] [--git a=<path> ...]  -> Docs/guides/matrix/code-inventory.json
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const here = path.dirname(new URL(import.meta.url).pathname);
const repoRoot = path.resolve(arg('root', path.join(here, '..', '..')));
const cfg = JSON.parse(fs.readFileSync(arg('config', path.join(here, 'inventory.config.json')), 'utf8'));
const roots = Object.fromEntries(process.argv.flatMap((a, i, all) => (a === '--git' ? [all[i + 1].split('=')] : [])));
const outPath = path.join(repoRoot, arg('out', 'Docs/guides/matrix/code-inventory.json'));

const TRIGGER = /<Button|confirmLabel=|<Link\b|role="switch"|<Pressable|<ListRow|title=\{t\(|<option|<Field\b|<Segmented|label=\{t\(|onPress=|<Checkbox|type="submit"|aria-pressed/;
const KEY = /\bt\(\s*[`'"]([A-Za-z0-9_.${}]+)[`'"]/g;
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

function* sources(s) {
  const exts = s.exts ?? ['.tsx'];
  if (s.source === 'git') {
    const repo = roots[s.root]; if (!repo) throw new Error(`pass --git ${s.root}=<repo path>`);
    const ref = s.ref ?? 'origin/main';
    for (const f of git('-C', repo, 'ls-tree', '-r', '--name-only', ref).split('\n')) {
      if (!s.prefixes.some((p) => f.startsWith(p)) || !exts.some((e) => f.endsWith(e)) || /(__tests__|\.test\.|\.spec\.|e2e)/.test(f)) continue;
      yield { file: f, text: git('-C', repo, 'show', `${ref}:${f}`), version: `${s.root}@${git('-C', repo, 'rev-parse', '--short', ref).trim()}` };
    }
  } else {
    for (const r of Array.isArray(s.root) ? s.root : [s.root]) {
      const base = path.resolve(repoRoot, r);
      const walk = function* (d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/node_modules|__tests__|e2e|\.git/.test(e.name)) yield* walk(p); } else yield p; } };
      for (const abs of walk(base)) { const rel = path.relative(base, abs); const full = path.join(r, rel); if (!s.prefixes.some((p) => rel.startsWith(p) || full.startsWith(p)) || (s.excludePrefixes ?? []).some((p) => rel.startsWith(p) || full.startsWith(p)) || !exts.some((e) => rel.endsWith(e)) || /\.test\./.test(rel)) continue; yield { file: full, text: fs.readFileSync(abs, 'utf8'), version: `${path.basename(repoRoot)}@${git('-C', repoRoot, 'rev-parse', '--short', 'HEAD').trim()}` }; }
    }
  }
}

const out = { generatedFrom: 'tools/guides/inventory.mjs', surfaces: [] };
for (const s of cfg.surfaces) {
  const keys = new Map(); let version = ''; let files = 0;
  for (const src of sources(s)) {
    files += 1; version = src.version;
    const lines = src.text.split('\n');
    lines.forEach((line, i) => {
      if (!TRIGGER.test(line)) return;
      const ctx = [line, lines[i + 1] ?? ''].join(' ');
      for (const m of ctx.matchAll(KEY)) { if (/(aria|a11y)/i.test(ctx.slice(Math.max(0, m.index - 14), m.index))) continue; const k = m[1]; if (!keys.has(k)) keys.set(k, { key: k, files: new Set() }); keys.get(k).files.add(src.file); }
    });
  }
  const list = [...keys.values()].map((v) => ({ key: s.stripPrefix && v.key.startsWith(s.stripPrefix) ? v.key.slice(s.stripPrefix.length) : v.key, dynamic: v.key.includes('${'), files: [...v.files].sort() })).sort((a, b) => a.key.localeCompare(b.key));
  out.surfaces.push({ id: s.id, product: s.product, module: s.module, owner: s.owner, sourceVersion: version, filesScanned: files, actionKeys: list });
}
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out, null, 1) + '\n');
console.log(out.surfaces.map((s) => `${s.id}: ${s.filesScanned} files, ${s.actionKeys.length} action keys @ ${s.sourceVersion}`).join('\n'));
