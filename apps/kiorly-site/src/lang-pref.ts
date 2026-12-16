/**
 * Language memory and the root/legacy redirect rule of the Kiorly site (founder, 29 Nov 2026; four languages and the explicit-choice rule from the
 * programme contract, 16 Dec 2026). Pure functions plus guarded storage; bundled into the root/404 script (client-lang) and the page script (client).
 * Default language is Arabic: the browser's Accept-Language is NOT consulted.
 *   - /ar/, /en/, /fr/ and /es/ are real pages; an explicit URL language is for that view only (a shared /fr/ link never rewrites a saved choice);
 *   - only the visitor's own pick in the language menu is remembered (localStorage `kiorly-lang` + cookie of the same name);
 *   - the root (and any other unprefixed path, e.g. the 404 page) goes to /{remembered}/ else /ar/, keeping the query string and hash;
 *   - a prefixed path is never redirected, so there is no loop.
 */
import { LANGS, isLang, type Lang } from './i18n/locales';
export type PrefLang = Lang;
export const LANG_KEY = 'kiorly-lang';
export const DEFAULT_LANG: PrefLang = 'ar';
export const isPrefLang = isLang;
const PREFIX = new RegExp(`^/(${LANGS.join('|')})(/|$)`);
const PREFIX_HEAD = new RegExp(`^/(${LANGS.join('|')})(?=/|$)`);

interface Store { localStorage: Pick<Storage, 'getItem' | 'setItem'>; document: { cookie: string }; location: { protocol: string } }
const browser = (): Store | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as Store));

export function readLang(w: Store | undefined = browser()): PrefLang | null {
  if (!w) return null;
  try { const v = w.localStorage.getItem(LANG_KEY); if (isPrefLang(v)) return v; } catch { /* storage blocked */ }
  try { const m = new RegExp(`(?:^|;\\s*)${LANG_KEY}=(${LANGS.join('|')})(?:;|$)`).exec(w.document.cookie); if (m) return m[1] as PrefLang; } catch { /* cookies blocked */ }
  return null;
}

export function storeLang(l: PrefLang, w: Store | undefined = browser()): void {
  if (!w) return;
  try { w.localStorage.setItem(LANG_KEY, l); } catch { /* storage blocked */ }
  try { w.document.cookie = `${LANG_KEY}=${l}; Path=/; Max-Age=31536000; SameSite=Lax${w.location.protocol === 'https:' ? '; Secure' : ''}`; } catch { /* cookies blocked */ }
}

/** Where an unprefixed URL must go, or null when it is already under a language prefix. */
export function redirectTarget(loc: { pathname: string; search?: string; hash?: string }, stored: PrefLang | null): string | null {
  if (PREFIX.test(loc.pathname)) return null;
  const lang = stored ?? DEFAULT_LANG;
  const rest = loc.pathname === '/' || loc.pathname === '/index.html' ? '/' : loc.pathname;
  return `/${lang}${rest}${loc.search ?? ''}${loc.hash ?? ''}`;
}

/** The same page in another language (the home pages mirror each other), query string and hash kept. */
export function switchTarget(loc: { pathname: string; search?: string; hash?: string }, to: PrefLang): string {
  const rest = loc.pathname.replace(PREFIX_HEAD, '') || '/';
  return `/${to}${rest.startsWith('/') ? rest : `/${rest}`}${loc.search ?? ''}${loc.hash ?? ''}`;
}
