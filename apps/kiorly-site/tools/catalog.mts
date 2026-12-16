/**
 * Maintenance tool of the French and Spanish catalogue (src/i18n/catalog.json). Run from the repository root:
 *   npx tsx apps/kiorly-site/tools/catalog.mts todo   [--out <dir>] [--chunk 220]   English strings with no catalogue entry, as numbered work files `N|text`
 *   npx tsx apps/kiorly-site/tools/catalog.mts import --todo <dir>/todo.json --fr <file> --es <file>   merge translated work files (lines `N|text`)
 *   npx tsx apps/kiorly-site/tools/catalog.mts sync                                                     refresh `src` (which modules use each entry); list unused entries
 *   npx tsx apps/kiorly-site/tools/catalog.mts review [--out <file>]                                    a reviewer table: id, source file, English, French, Spanish, status
 * The strings are collected exactly as the site uses them: every module is imported with the trace on, the whole site is rendered, and the picklists of the
 * join form are added. A string is a catalogue entry when it has letters; identifiers under keys such as `id`, `kind`, `slug` are skipped.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../src');
const CATALOG = path.join(SRC, 'i18n/catalog.json');
const args = process.argv.slice(2);
const cmd = args[0] ?? 'todo';
const opt = (k: string, d?: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

type Entry = { en: string; fr: string; es: string; held?: boolean; src?: string[] };
const read = (): Record<string, Entry> => JSON.parse(readFileSync(CATALOG, 'utf8'));
const write = (c: Record<string, Entry>) => {
  const rows = Object.entries(c).sort(([, a], [, b]) => (a.src?.[0] ?? '~').localeCompare(b.src?.[0] ?? '~') || a.en.localeCompare(b.en));
  writeFileSync(CATALOG, `{\n${rows.map(([h, e]) => `${JSON.stringify(h)}: ${JSON.stringify(e)}`).join(',\n')}\n}\n`);
};

/** Imports every module and renders the whole site with the trace on; returns each English string with the modules that produce it, in discovery order. */
async function collect(): Promise<Map<string, Set<string>>> {
  (globalThis as unknown as { __KL_TRACE: unknown[] }).__KL_TRACE = [];
  const t = await import('../src/i18n/t');
  await import('../src/i18n/install-node');
  const skip = /(^|\/)(client|client-lang|scenes|boot|guided-client|calc-client|build-cli|emit-env|preview-cli|premium|apply-open|marketing\/.*|cards\/.*)\.ts$/;
  const files = [...readdirSync(SRC).filter((f) => f.endsWith('.ts')), ...readdirSync(path.join(SRC, 'pages')).filter((f) => f.endsWith('.ts')).map((f) => `pages/${f}`)];
  const mods: Record<string, unknown>[] = [];
  for (const f of files) { if (skip.test(f)) continue; try { mods.push(await import(path.join(SRC, f))); } catch (e) { console.error(`skip ${f}: ${(e as Error).message.slice(0, 90)}`); } }
  const { renderPages } = await import('../src/render');
  const { resolveConfig } = await import('../src/config');
  const cfg = resolveConfig({ KIORLY_SITE_ENV: 'prod', KIORLY_SITE_ORIGIN: 'https://kiorly.example', KIORLY_HOME_URL: 'https://app.kiorly.example', KIORLY_LEAD_ENDPOINT: 'https://api.example/api/v1/public/leads', KIORLY_PLANS_ENDPOINT: 'https://api.example/api/v1/public/plans' });
  const assets = { css: '/a.css', js: '/a.js', scenesJs: '/s.js', langJs: '/l.js', bootJs: '/b.js', guidedJs: '/g.js', calcJs: '/c.js' };
  renderPages(cfg, assets);
  // the join form picklists (form-defaults.json) are translated in the browser through tx()
  const defaults = JSON.parse(readFileSync(path.join(SRC, 'form-defaults.json'), 'utf8')) as unknown;
  (function walkJson(x: unknown) { if (Array.isArray(x)) x.forEach(walkJson); else if (x && typeof x === 'object') { const o = x as Record<string, unknown>; if (typeof o.en === 'string') (globalThis as unknown as { __KL_TRACE: unknown[] }).__KL_TRACE.push({ file: 'form-defaults.json', en: o.en }); Object.values(o).forEach(walkJson); } })(defaults);
  // every lazily derived structure is read once so nested strings are visited
  const out = new Map<string, Set<string>>();
  const trace = (globalThis as unknown as { __KL_TRACE: { file: string; en: unknown }[] }).__KL_TRACE;
  const visit = (x: unknown, file: string) => {
    if (typeof x === 'string') { if (t.needsEntry(x)) { let s = out.get(x); if (!s) out.set(x, (s = new Set())); s.add(file); } }
    else if (Array.isArray(x)) x.forEach((y) => visit(y, file));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (typeof v === 'string' && t.DATA_KEYS.has(k)) continue; visit(v, file); }
  };
  for (const r of trace) visit(r.en, r.file);
  void mods;
  return out;
}

const hashOf = async (s: string) => (await import('../src/i18n/t')).hashOf(s);
const enc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
const dec = (s: string) => s.replace(/\\n/g, '\n').replace(/\\\\/g, '\\');

if (cmd === 'todo') {
  const cat = read(); const found = await collect();
  const todo: { id: number; h: string; en: string; files: string[] }[] = [];
  for (const [en, files] of found) { const h = await hashOf(en); if (!cat[h]) todo.push({ id: todo.length + 1, h, en, files: [...files] }); }
  todo.sort((a, b) => a.files[0]!.localeCompare(b.files[0]!) || a.id - b.id); todo.forEach((x, i) => { x.id = i + 1; });
  const dir = opt('--out', path.join(here, '.work')) as string; mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'todo.json'), JSON.stringify(todo));
  const size = Number(opt('--chunk', '220'));
  for (let i = 0; i < todo.length; i += size) writeFileSync(path.join(dir, `en-${String(i / size + 1).padStart(2, '0')}.txt`), todo.slice(i, i + size).map((x) => `${x.id}|${enc(x.en)}`).join('\n') + '\n');
  console.log(`${found.size} strings in use, ${Object.keys(cat).length} in the catalogue, ${todo.length} to translate -> ${dir}`);
} else if (cmd === 'import') {
  const cat = read(); const todo = JSON.parse(readFileSync(opt('--todo')!, 'utf8')) as { id: number; h: string; en: string; files: string[] }[];
  const parse = (f: string) => new Map(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { const i = l.indexOf('|'); return [Number(l.slice(0, i)), dec(l.slice(i + 1))] as const; }));
  const fr = parse(opt('--fr')!); const es = parse(opt('--es')!); let n = 0; let held = 0;
  const NB = ' '; const NNB = ' ';
  /** French typography: no-break space before : ; ? ! % and inside guillemets, curly apostrophes. Spanish: curly apostrophes only. Placeholders and `->` are untouched. */
  const typoFr = (s: string) => s
    .replace(/ ([?!;%])/g, `${NNB}$1`).replace(/ :(?=\s|$)/g, `${NB}:`)
    .replace(/« /g, `«${NNB}`).replace(/ »/g, `${NNB}»`)
    .replace(/(\p{L})'(\p{L})/gu, '$1’$2');
  const typoEs = (s: string) => s.replace(/(\p{L})'(\p{L})/gu, '$1’$2');
  /** Tier T3 (pricing, legal, terms, consent): shown in the approved English until a native speaker and the owner have reviewed it. */
  const HELD_EN = /^(I agree that|The full |We switch no service on|Connecting to the Kiorly marketplace has its own terms|We publish no figure|Costs the plan price|Prices are in \{currency\}|Published prices in the plans|The refund policy|No money is collected|Contact details and licence numbers are stored|Trial terms$|Cancellation$|Renewal$|Downgrading$|Exporting your data$)/;
  const isHeld = (x: { en: string; files: string[] }) => x.files.some((f) => f === 'pages/legal.ts') || HELD_EN.test(x.en);
  for (const x of todo) {
    const a = fr.get(x.id); const b = es.get(x.id); if (a === undefined || b === undefined) continue;
    const e: Entry = { en: x.en, fr: typoFr(a), es: typoEs(b), src: x.files };
    if (isHeld(x)) { e.held = true; held++; }
    cat[x.h] = e; n++;
  }
  console.log(`held (T3): ${held}`);
  write(cat); console.log(`merged ${n} entries, catalogue now ${Object.keys(cat).length}`);
} else if (cmd === 'sync') {
  const cat = read(); const found = await collect(); let unused = 0; const byHash = new Map<string, Set<string>>();
  for (const [en, files] of found) byHash.set(await hashOf(en), files);
  for (const [h, e] of Object.entries(cat)) { const f = byHash.get(h); if (f) e.src = [...f].sort(); else { unused++; console.log(`pruned: ${e.en.slice(0, 80)}`); delete cat[h]; } }
  write(cat); console.log(`synced ${Object.keys(cat).length} entries, ${unused} unused`);
} else if (cmd === 'review') {
  const cat = read(); const rows = Object.entries(cat).map(([h, e]) => [h, e.src?.[0] ?? '', e.held ? 'HELD_NEEDS_NATIVE_REVIEW' : 'MACHINE_DRAFT', e.en, e.fr, e.es].map((c) => String(c).replace(/[\t\n]/g, ' ')).join('\t'));
  writeFileSync(opt('--out', path.join(here, '.work/review.tsv')) as string, ['id\tsource\tstatus\ten\tfr\tes', ...rows].join('\n') + '\n'); console.log(`${rows.length} rows`);
}
