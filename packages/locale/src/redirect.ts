import { isSelectable, normalizeLang, LANGS, type Lang, type Support } from './languages.js';

/**
 * Locale hints on redirects. The only query parameters that carry a language are `lang` (Kiorly) and `ui_locales` (OpenID Connect).
 * Rules, all enforced here and covered by test/redirect.test.ts:
 *  - a hint is a view choice: it never rewrites the account preference (the caller must not persist it);
 *  - only one of the four allowlisted ids is ever written into a URL, never the raw input;
 *  - a return target is either a same-site relative path or an absolute http(s) URL whose origin is on an explicit allowlist: no open redirect;
 *  - adding a hint is idempotent (a fixed point), so no language-based redirect can loop.
 */
export const HINT_PARAMS = ['lang', 'ui_locales'] as const;

const CONTROL = new RegExp('[\\u0000-\\u001f\\u007f\\u0085\\u2028\\u2029]');
const MAX_TARGET = 2048;

/** A language named by a URL: `ui_locales` (space separated, first usable wins), `lang`, or a leading `/fr/` path segment. Unsupported or hostile: null. */
export function readLocaleHint(input: string | URL, support: Support): Lang | null {
  let u: URL;
  try { u = typeof input === 'string' ? new URL(input, 'https://hint.invalid') : input; } catch { return null; }
  const candidates: string[] = [];
  const ui = u.searchParams.get('ui_locales');
  if (ui) candidates.push(...ui.split(/\s+/).slice(0, 8));
  const l = u.searchParams.get('lang');
  if (l) candidates.push(l);
  const seg = /^\/([A-Za-z]{2}(?:[-_][A-Za-z0-9]{2,8})?)(?:\/|$)/.exec(u.pathname);
  if (seg) candidates.push(seg[1]!);
  for (const c of candidates) {
    if (c.length > 16) continue;
    const id = normalizeLang(c);
    if (id && isSelectable(id, support)) return id;
  }
  return null;
}

export interface TargetPolicy {
  /** Origin of the page doing the redirect, e.g. https://account.example. Relative paths resolve here. */
  origin: string;
  /** Extra exact origins that may be a destination (registered redirect or post-logout URIs of the client). */
  allowedOrigins?: readonly string[];
}

/**
 * Returns a safe redirect target or null. Relative targets must be a single-slash path (no protocol-relative `//host`, no backslash tricks,
 * no control characters, no scheme). Absolute targets must be http(s), carry no user info, and match an allowlisted origin exactly.
 */
export function safeRedirectTarget(value: unknown, policy: TargetPolicy): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_TARGET || CONTROL.test(value)) return null;
  let decoded = value;
  try { decoded = decodeURIComponent(value); } catch { return null; }
  if (CONTROL.test(decoded) || value.includes('\\') || decoded.includes('\\')) return null;
  let origin: URL;
  try { origin = new URL(policy.origin); } catch { return null; }
  if (value.startsWith('/')) {
    if (value.startsWith('//') || decoded.startsWith('//')) return null;
    const u = new URL(value, origin);
    return u.origin === origin.origin ? `${u.pathname}${u.search}${u.hash}` : null;
  }
  if (!/^https?:\/\//i.test(value)) return null; // javascript:, data:, mailto:, bare hosts, relative without slash
  let u: URL;
  try { u = new URL(value); } catch { return null; }
  if (u.username || u.password) return null;
  const allowed = new Set([origin.origin, ...(policy.allowedOrigins ?? []).map((o) => { try { return new URL(o).origin; } catch { return ''; } })]);
  return allowed.has(u.origin) ? u.toString() : null;
}

/**
 * Adds the language hint to an already-safe target. Existing hints are replaced (never duplicated), every other parameter and the anchor are
 * preserved. Applying it twice gives the same URL, so a redirect that adds a hint cannot loop.
 */
export function withLocaleHint(target: string, lang: Lang, param: (typeof HINT_PARAMS)[number] = 'lang'): string {
  const isAbs = /^https?:\/\//i.test(target);
  const base = 'https://hint.invalid';
  const u = new URL(target, isAbs ? undefined : base);
  for (const p of HINT_PARAMS) u.searchParams.delete(p);
  if ((LANGS as readonly string[]).includes(lang)) u.searchParams.set(param, lang);
  return isAbs ? u.toString() : `${u.pathname}${u.search}${u.hash}`;
}

/**
 * Loop guard: a redirect that only adds the hint is issued when, and only when, the URL does not already carry exactly this one hint.
 * Once issued the target carries it, so the second evaluation answers false and the chain ends after one hop.
 */
export function needsHintRedirect(current: string, lang: Lang, param: (typeof HINT_PARAMS)[number] = 'lang'): boolean {
  let u: URL;
  try { u = new URL(current, 'https://hint.invalid'); } catch { return false; }
  const present = HINT_PARAMS.flatMap((p) => u.searchParams.getAll(p).map((v) => [p, v] as const));
  return !(present.length === 1 && present[0]![0] === param && present[0]![1] === lang);
}

/** Combined helper for the sign-in and logout redirects: validate the target, then carry the (allowlisted) language along. Null: refuse. */
export function localizedRedirect(value: unknown, lang: Lang, policy: TargetPolicy, param?: (typeof HINT_PARAMS)[number]): string | null {
  const t = safeRedirectTarget(value, policy);
  return t === null ? null : withLocaleHint(t, lang, param);
}
