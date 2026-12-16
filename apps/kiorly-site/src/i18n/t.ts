/**
 * `t(ar, en)` builds the four-language record of the site's copy. Arabic and English are the approved sources, written in code as before. French and Spanish
 * are derived from the English source through the catalogue (`catalog.json`, one entry per English string: `{ en, fr, es, ... }`), looked up by a hash of the
 * English text. Arrays and objects are translated element by element, so a structure of any shape works. A string without an entry falls back to the
 * English source (the approved fallback of the contract) and is recorded in `missing()`, which `test/i18n-catalog.test.ts` requires to stay empty.
 *
 * The dictionaries are NOT imported here: the build installs them (`install-node.ts`) and the browser gets only the language of the page from
 * `/assets/i18n.<lang>.<hash>.js` (`window.__KL_I18N`), so the Arabic and English bundles do not grow. French and Spanish values are computed on first
 * access, so import order never matters.
 */
import { LANGS, type L10n, type Lang } from './locales';
export type { L10n, Lang };

export type Dict = Record<string, string>;
export interface Installed { fr?: Dict; es?: Dict; /** hashes of held entries (tier T3): shown in the approved English source on purpose, not reported as missing */ held?: Set<string> }
const slot = (): Installed => ((globalThis as unknown as { __KL_I18N?: Installed }).__KL_I18N ??= {});
export const installDictionaries = (d: Installed): void => { Object.assign(slot(), d); };

/** cyrb53: 53-bit string hash, base 36. Stable across builds and platforms; the catalogue keys are these values. */
export function hashOf(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const MISSING = new Map<string, Set<Lang>>();
/** English strings that had no entry in an installed dictionary (cleared with `clearMissing`). */
export const missing = (): Record<string, Lang[]> => Object.fromEntries([...MISSING].map(([k, v]) => [k, [...v]]));
export const clearMissing = (): void => MISSING.clear();
/** Text with no letters (numbers, symbols, punctuation) needs no translation. */
export const needsEntry = (s: string): boolean => /\p{L}/u.test(s.replace(/\{[a-zA-Z]+\}/g, ''));

/** Build tool only: with `globalThis.__KL_TRACE = []` set before the modules load, every `t()` and `tx()` call records its source module and English text. */
type Trace = Array<{ file: string; en: unknown }>;
const tracer = (): Trace | undefined => (globalThis as unknown as { __KL_TRACE?: Trace }).__KL_TRACE;
function callerFile(): string {
  for (const line of (new Error().stack ?? '').split('\n').slice(2)) { const m = /([^()\s]+?\.[mc]?[jt]sx?):\d+:\d+\)?$/.exec(line.trim()); if (m && !/i18n\/t\.ts$/.test(m[1]!)) return m[1]!.replace(/^file:\/\//, '').split('/src/').pop()!; }
  return '?';
}

/** Keys whose string values are identifiers, not copy (ids, kinds, slugs, files, icon and module codes). */
export const DATA_KEYS = new Set(['id', 'kind', 'family', 'file', 'icon', 'slug', 'module', 'type', 'tone', 'color', 'href', 'k', 's', 'locale', 'theme', 'effect']);
export function translate<T>(x: T, lang: 'fr' | 'es', d: Dict | undefined): T {
  if (typeof x === 'string') {
    if (!d || !x) return x;
    const h = hashOf(x); const hit = d[h];
    if (hit !== undefined) return hit as unknown as T;
    if (needsEntry(x) && !slot().held?.has(h)) { let s = MISSING.get(x); if (!s) MISSING.set(x, (s = new Set())); s.add(lang); }
    return x;
  }
  if (Array.isArray(x)) return x.map((y) => translate(y, lang, d)) as unknown as T;
  if (x && typeof x === 'object') { const o: Record<string, unknown> = {}; for (const [k, v] of Object.entries(x)) o[k] = typeof v === 'string' && DATA_KEYS.has(k) ? v : translate(v, lang, d); return o as T; }
  return x;
}

/** Adds lazy `fr` and `es` properties derived from `en` to a record that already has `ar` and `en`. */
export function localize<T>(rec: { ar: T; en: T }): L10n<T> {
  const tr = tracer(); if (tr) tr.push({ file: callerFile(), en: rec.en });
  const out = rec as unknown as L10n<T>;
  for (const l of ['fr', 'es'] as const) {
    if (Object.prototype.hasOwnProperty.call(out, l)) continue;
    let memo: { v: T } | undefined;
    Object.defineProperty(out, l, { enumerable: true, configurable: true,
      get() { if (memo) return memo.v; const d = slot()[l]; const v = translate(rec.en, l, d); if (d) memo = { v }; return v; },
      set(v: T) { memo = { v }; } });
  }
  return out;
}
/** The shared copy helper of the site: `t(arabic, english)`; French and Spanish follow from the catalogue. */
export const t = <T = string>(ar: T, en: T): L10n<T> => localize({ ar, en });
export const ALL_LANGS: readonly Lang[] = LANGS;
/** One English source string in the page language (French and Spanish through the catalogue; Arabic is written by hand where it is needed). */
export const tx = (en: string, lang: Lang): string => { const tr = tracer(); if (tr) tr.push({ file: callerFile(), en }); return lang === 'fr' || lang === 'es' ? translate(en, lang, slot()[lang]) : en; };
/** `localize` for every value of a record of `{ ar, en }` sources (a map of module or page copy). */
export const locAll = <K extends string, T>(o: Record<K, { ar: T; en: T }>): Record<K, L10n<T>> =>
  Object.fromEntries(Object.entries<{ ar: T; en: T }>(o).map(([k, v]) => [k, localize(v)])) as Record<K, L10n<T>>;
/** A page object whose `copy` is `{ ar, en }`: returns the same page with the four-language copy. */
export const withCopy = <P extends { copy: { ar: C; en: C } }, C>(p: P): Omit<P, 'copy'> & { copy: L10n<C> } => ({ ...p, copy: localize(p.copy) });
