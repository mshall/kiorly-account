import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** Virtual module id the Passport UI imports; resolved at build time by `guidesPlugin` (esbuild) and `guidesVitePlugin` (vitest). */
export const GUIDES_MODULE = 'virtual:kiorly-account-guides';

/** Account-holder guides only: Docs/guides/account/<guideId>/<locale>.md (the provider, owner-finance and migration folders belong to other audiences). */
export function accountGuidesDir(repoRoot: string): string { return path.join(repoRoot, 'Docs/guides/account'); }

function walkMarkdown(dir: string, out: string[] = []): string[] {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkMarkdown(p, out); else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

/** Raw text of every `**\/*.md` under the guides folder (a plain glob; non-article files are dropped later by the parser), in a stable order. */
export function readGuideTexts(dir: string): string[] { return walkMarkdown(dir).map((f) => readFileSync(f, 'utf8')); }

/** Newest modification time under the guides folder, so the in-memory bundle rebuilds when a guide changes. */
export function guidesStamp(dir: string): number {
  return walkMarkdown(dir).reduce((m, f) => Math.max(m, statSync(f).mtimeMs), 0);
}

const moduleSource = (dir: string): string => `export default ${JSON.stringify(readGuideTexts(dir))};`;

/** esbuild plugin: serves `virtual:kiorly-account-guides` as a default-exported string[] of raw markdown. */
export function guidesPlugin(dir: string): { name: string; setup(b: { onResolve: (o: { filter: RegExp }, cb: (a: { path: string }) => { path: string; namespace: string }) => void; onLoad: (o: { filter: RegExp; namespace: string }, cb: () => { contents: string; loader: 'js' }) => void }): void } {
  return {
    name: 'kiorly-account-guides',
    setup(b) {
      b.onResolve({ filter: /^virtual:kiorly-account-guides$/ }, (a) => ({ path: a.path, namespace: 'kiorly-guides' }));
      b.onLoad({ filter: /.*/, namespace: 'kiorly-guides' }, () => ({ contents: moduleSource(dir), loader: 'js' }));
    },
  };
}

/** Vite/vitest plugin with the same virtual module (the unit tests of the Passport UI run through vite). */
export function guidesVitePlugin(dir: string): { name: string; resolveId(id: string): string | undefined; load(id: string): string | undefined } {
  const resolved = `\0${GUIDES_MODULE}`;
  return {
    name: 'kiorly-account-guides',
    resolveId(id) { return id === GUIDES_MODULE ? resolved : undefined; },
    load(id) { return id === resolved ? moduleSource(dir) : undefined; },
  };
}
