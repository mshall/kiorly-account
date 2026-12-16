/**
 * Marketing-editable SEO settings for the Kiorly site (surface `kiorly-site`, contract kiorex.seo-settings.v1), read ONCE at build time from the Kiorly API
 * `GET /api/v1/public/seo-settings/kiorly-site` and checked against its HMAC signature. The site keeps no copy of its own and never fetches at run time.
 *
 * Safe defaults: no URL, an unreachable API, a bad signature or a malformed answer all leave the built-in values (with a build log line). With
 * KIORLY_SEO_SETTINGS_KEY set, or for pilot and prod, an unsigned or mismatching answer is refused. Settings can only narrow: a test build stays
 * noindex whatever they say. Analytics ids are NOT emitted (this site has no consent banner yet), and redirects are listed for the edge (a static
 * bucket cannot answer 301/410 on its own), see SEO_PLAYBOOK.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { LANGS, type Lang } from './config';

export interface SiteSeo {
  text: Partial<Record<Lang, { title?: string; description?: string }>>;
  ogImage: string | null;
  homeIndexable: boolean;
  homeInSitemap: boolean;
  noindexPaths: string[];
  canonical: Record<string, string>;
  structuredDataOff: string[];
  robotsDisallow: string[];
  verification: { google?: string; bing?: string; yandex?: string };
  redirects: { from: string; to?: string; status: 301 | 410 }[];
  source: { url: string; signed: boolean; versions: Record<string, number> } | null;
}
export const SEO_DEFAULTS = (): SiteSeo => ({ text: {}, ogImage: null, homeIndexable: true, homeInSitemap: true, noindexPaths: [], canonical: {}, structuredDataOff: [], robotsDisallow: [], verification: {}, redirects: [], source: null });

const PATH = /^\/[A-Za-z0-9\-._~/%]*$/;
const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const plain = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() && v.length <= max && !/[<>]/.test(v) ? v.trim() : undefined);
const BRAND: Record<Lang, string> = { ar: 'كيورلي', en: 'Kiorly', fr: 'Kiorly', es: 'Kiorly' };
const fill = (s: string | undefined, l: Lang) => s?.replace(/\{brand\}/g, BRAND[l]).replace(/\{[a-z]+\}/g, '').replace(/\s{2,}/g, ' ').trim() || undefined;

export function verifySignature(body: string, header: string | null, key: string): boolean {
  if (!header?.startsWith('v1=')) return false;
  const want = Buffer.from(`v1=${createHmac('sha256', key).update(body).digest('hex')}`); const got = Buffer.from(header);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Pure: turn the public settings document into what this site uses, dropping anything malformed (defensive even though the API validated it). */
export function toSiteSeo(doc: unknown, origin: string): SiteSeo {
  const s = SEO_DEFAULTS();
  if (!isObj(doc) || doc.contract !== 'kiorex.seo-settings.v1' || doc.surface !== 'kiorly-site') throw new Error('not a kiorly-site settings document');
  const meta = isObj(doc.meta) ? doc.meta : {}; const home = isObj(meta.routes) && isObj(meta.routes.home) ? meta.routes.home : {};
  for (const l of LANGS) { const t = isObj(home[l]) ? home[l] : {}; const title = fill(plain(t.title, 120), l); const description = fill(plain(t.description, 320), l); if (title || description) s.text[l] = { ...(title ? { title } : {}), ...(description ? { description } : {}) }; }
  const img = (typeof home.ogImage === 'string' ? home.ogImage : typeof meta.defaultOgImage === 'string' ? meta.defaultOgImage : null);
  if (img && /\.(png|jpe?g|webp)(\?\S*)?$/i.test(img)) s.ogImage = img.startsWith('/') && PATH.test(img) ? `${origin}${img}` : /^https:\/\/[^\s<>"']+$/.test(img) ? img : null;
  const ix = isObj(doc.indexing) ? doc.indexing : {}; const r = isObj(ix.routes) && isObj(ix.routes.home) ? ix.routes.home : {};
  s.homeIndexable = r.indexable !== false; s.homeInSitemap = s.homeIndexable && r.sitemap !== false;
  s.noindexPaths = Array.isArray(ix.noindexPaths) ? ix.noindexPaths.filter((p): p is string => typeof p === 'string' && PATH.test(p)) : [];
  if (Array.isArray(ix.canonicalOverrides)) for (const c of ix.canonicalOverrides) if (isObj(c) && typeof c.path === 'string' && PATH.test(c.path) && typeof c.canonical === 'string') {
    if (PATH.test(c.canonical)) s.canonical[c.path] = `${origin}${c.canonical}`; else if (c.canonical.startsWith(`${origin}/`)) s.canonical[c.path] = c.canonical;
  }
  s.structuredDataOff = isObj(ix.structuredData) ? Object.entries(ix.structuredData).filter(([, v]) => v === false).map(([k]) => k) : [];
  const rb = isObj(doc.robots) ? doc.robots : {}; s.robotsDisallow = Array.isArray(rb.disallow) ? rb.disallow.filter((p): p is string => typeof p === 'string' && PATH.test(p)) : [];
  const v = isObj(doc.verification) ? doc.verification : {};
  for (const k of ['google', 'bing', 'yandex'] as const) if (typeof v[k] === 'string' && TOKEN.test(v[k] as string)) s.verification[k] = v[k] as string;
  const rd = isObj(doc.redirects) && Array.isArray(doc.redirects.rules) ? doc.redirects.rules : [];
  for (const x of rd) if (isObj(x) && typeof x.from === 'string' && PATH.test(x.from) && (x.status === 410 || (x.status === 301 && typeof x.to === 'string' && PATH.test(x.to)))) s.redirects.push({ from: x.from, status: x.status, ...(x.status === 301 ? { to: x.to as string } : {}) });
  s.source = { url: '', signed: false, versions: isObj(doc.versions) ? Object.fromEntries(Object.entries(doc.versions).filter(([, n]) => typeof n === 'number')) as Record<string, number> : {} };
  return s;
}

/** Build-time read. Never throws: on any problem it returns the defaults and says why in `note`. */
export async function loadSeoSettings(e: Record<string, string | undefined>, origin: string, fetchFn: typeof fetch = globalThis.fetch): Promise<{ seo: SiteSeo; note: string }> {
  const url = e.KIORLY_SEO_SETTINGS_URL?.trim();
  if (!url) return { seo: SEO_DEFAULTS(), note: 'SEO settings: none (KIORLY_SEO_SETTINGS_URL unset), built-in values' };
  const key = e.KIORLY_SEO_SETTINGS_KEY?.trim() || '';
  const mustSign = !!key || e.KIORLY_SITE_ENV === 'prod' || e.KIORLY_SITE_ENV === 'pilot';
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && !(e.KIORLY_SITE_ENV === 'local' && u.protocol === 'http:')) throw new Error('the URL must be https');
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetchFn(url, { headers: { Accept: 'application/json' }, signal: ctrl.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    const sig = res.headers.get('x-kx-seo-signature');
    const signed = !!key && verifySignature(body, sig, key);
    if (mustSign && !signed) throw new Error(key ? 'signature missing or wrong' : 'pilot and prod need KIORLY_SEO_SETTINGS_KEY to check the signature');
    const seo = toSiteSeo(JSON.parse(body), origin);
    seo.source = { ...seo.source!, url, signed };
    return { seo, note: `SEO settings: applied (${signed ? 'signed' : 'unsigned'}, versions ${JSON.stringify(seo.source.versions)})` };
  } catch (err) {
    return { seo: SEO_DEFAULTS(), note: `SEO settings: NOT applied (${(err as Error).message}); built-in values used` };
  }
}

/** Remove the switched-off structured-data types from a JSON-LD @graph. */
export const graphFilter = (seo: SiteSeo | undefined) => (n: { '@type': string }) => !seo?.structuredDataOff.includes(n['@type']);
export const isNoindexPath = (seo: SiteSeo | undefined, path: string) => !!seo?.noindexPaths.some((p) => path === p || path.startsWith(p.endsWith('/') ? p : `${p}/`));
