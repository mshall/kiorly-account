/** Assembles dist/: rendered pages, one content-hashed stylesheet and script, the Kiorly brand files, robots.txt, sitemap.xml. No network, no host typed here. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild, transform } from 'esbuild';
import type { SiteConfig } from './config';
import { renderPages, robotsTxt, sitemapXml, type Assets } from './render';
import { CATALOG } from './i18n/install-node';

const here = path.dirname(fileURLToPath(import.meta.url));
export const APP_DIR = path.resolve(here, '..');
/** The vendored Kiorly brand set (identical to _brand/dist/svg/kiorly-*.svg, which the Kiorly guard checksums). */
const BRAND_DIR = path.resolve(APP_DIR, 'assets/brand');
/** Logo, icon (and dark variants) of every product, copied from _brand by scripts/vendor-kiorly.cjs; never edited here. favicon.svg is the Kiorly for Business icon. */
const BRAND_FILES = readdirSync(BRAND_DIR).filter((f) => /^kiorly(-[a-z-]+)?-(logo|logo-dark|icon|icon-dark)\.svg$/.test(f));
/** Link-preview image and PNG icons (WhatsApp and most chat apps cannot read an SVG icon); regenerate with scripts/make-share-images.mjs. */
const SHARE_FILES = ['og-image.jpg', 'apple-touch-icon.png', 'favicon-32.png', 'icon-192.png', 'icon-512.png'];
/** The four text fonts as WOFF2 (format conversion of the same SIL OFL files that kiorly-home ships as TTF; no change to the glyphs). */
const FONT_FILES = ['Jost_400Regular.woff2', 'Jost_600SemiBold.woff2', 'IBMPlexSansArabic_400Regular.woff2', 'IBMPlexSansArabic_600SemiBold.woff2'];
const VENDOR_DIR = path.resolve(APP_DIR, 'assets/vendor');

/** Source copy marks unresolved human decisions with TODO_NEEDS_HUMAN. The marker never ships, in any build; the sentence around it stays. */
const unmarked = (s: string): string => s.replace(/\s*\(TODO_NEEDS_HUMAN\)/g, '').replace(/TODO_NEEDS_HUMAN:\s*/g, '');

/** A one-image ICO that wraps a PNG (valid for every browser since IE9). */
export function pngToIco(png: Buffer): Buffer {
  const w = png.readUInt32BE(16); const h = png.readUInt32BE(20); const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  head.writeUInt8(w >= 256 ? 0 : w, 6); head.writeUInt8(h >= 256 ? 0 : h, 7); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
const hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex').slice(0, 10);
/** Source modules (relative to src/) that ended up in a client bundle; the French and Spanish dictionaries carry only the strings those modules use. */
const CLIENT_MODULES = new Set<string>();
async function bundle(entry: string): Promise<string> {
  const r = await esbuild({ entryPoints: [path.join(APP_DIR, 'src', entry)], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none', metafile: true });
  for (const f of Object.keys(r.metafile.inputs)) { const m = /(?:^|\/)src\/(.+)$/.exec(f); if (m) CLIENT_MODULES.add(m[1]!); }
  return unmarked(r.outputFiles[0]!.text);
}
/** The browser dictionary of one language: the catalogue entries (not held) used by a module that reached a client bundle, as `window.__KL_I18N.<lang>`. */
function clientDictionary(lang: 'fr' | 'es'): string {
  const d: Record<string, string> = {};
  for (const [h, e] of Object.entries(CATALOG)) if (!e.held && e[lang] && e.src?.some((f) => CLIENT_MODULES.has(f))) d[h] = e[lang];
  return `(window.__KL_I18N=window.__KL_I18N||{}).${lang}=${JSON.stringify(d)};`;
}

export async function buildSite(cfg: SiteConfig, outDir = path.join(APP_DIR, 'dist')): Promise<void> {
  rmSync(outDir, { recursive: true, force: true });
  const put = (rel: string, body: string | Buffer) => { const f = path.join(outDir, rel); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, body); };
  // shared kits first, so the page's own rules win; both are vendored copies (never edited here)
  const sheet = ['src/cards/kiorly-cards.css', 'src/marketing/marketing.css', 'assets/site.css'].map((f) => readFileSync(path.join(APP_DIR, f), 'utf8')).join('\n');
  const css = (await transform(sheet, { loader: 'css', minify: true, legalComments: 'none', target: ['chrome100', 'safari15', 'firefox100'] })).code;
  const js = await bundle('client.ts'); const scenesJs = await bundle('scenes.ts'); const langJs = await bundle('client-lang.ts'); const bootJs = await bundle('boot.ts'); const guidedJs = await bundle('guided-client.ts'); const calcJs = await bundle('calc-client.ts');
  const assets: Assets = { css: `/assets/site.${hash(css)}.css`, js: `/assets/site.${hash(js)}.js`, scenesJs: `/assets/scenes.${hash(scenesJs)}.js`, langJs: `/assets/lang.${hash(langJs)}.js`, bootJs: `/assets/boot.${hash(bootJs)}.js`, guidedJs: `/assets/guided.${hash(guidedJs)}.js`, calcJs: `/assets/calc.${hash(calcJs)}.js` };
  const i18nFr = clientDictionary('fr'); const i18nEs = clientDictionary('es');
  assets.i18nJs = { fr: `/assets/i18n.fr.${hash(i18nFr)}.js`, es: `/assets/i18n.es.${hash(i18nEs)}.js` };
  put(assets.i18nJs.fr!.slice(1), i18nFr); put(assets.i18nJs.es!.slice(1), i18nEs);
  put(assets.css.slice(1), css); put(assets.js.slice(1), js); put(assets.scenesJs.slice(1), scenesJs); put(assets.langJs.slice(1), langJs); put(assets.bootJs.slice(1), bootJs); put(assets.guidedJs!.slice(1), guidedJs); put(assets.calcJs!.slice(1), calcJs);
  for (const f of BRAND_FILES) put(`assets/brand/${f}`, readFileSync(path.join(BRAND_DIR, f)));
  // Icons get a content hash in their name: the host serves /assets/* as immutable for a year, so a fixed name keeps an old icon in every browser that ever saw it.
  const faviconSvg = readFileSync(path.join(APP_DIR, 'assets/favicon.svg')); const favicon32 = readFileSync(path.join(APP_DIR, 'assets/share/favicon-32.png'));
  assets.faviconSvg = `/assets/brand/favicon.${hash(faviconSvg)}.svg`; assets.favicon32 = `/assets/share/favicon-32.${hash(favicon32)}.png`;
  put(assets.faviconSvg.slice(1), faviconSvg); put(assets.favicon32.slice(1), favicon32);
  put('favicon.svg', faviconSvg); put('apple-touch-icon.png', readFileSync(path.join(APP_DIR, 'assets/share/apple-touch-icon.png'))); // fixed names for clients that ask for the root files (Safari, iOS, crawlers)
  put('favicon.ico', pngToIco(favicon32)); // browsers and crawlers ask for /favicon.ico by default; without it they got the HTML 404 page
  for (const f of SHARE_FILES) put(`assets/share/${f}`, readFileSync(path.join(APP_DIR, 'assets/share', f)));
  for (const f of readdirSync(path.join(APP_DIR, 'assets/shots'))) put(`assets/shots/${f}`, readFileSync(path.join(APP_DIR, 'assets/shots', f)));
  for (const f of FONT_FILES) put(`assets/fonts/${f}`, readFileSync(path.join(VENDOR_DIR, f)));
  put('assets/fonts/PlusJakartaSans-SemiBold-latin.woff2', readFileSync(path.join(VENDOR_DIR, 'PlusJakartaSans-SemiBold-latin.woff2')));
  put('assets/fonts/OFL.txt', readFileSync(path.join(VENDOR_DIR, 'OFL.txt')));
  for (const p of renderPages(cfg, assets)) put(p.path, unmarked(p.body));
  // an empty premium manifest, so a build without the private package asks for nothing that is missing; the deploy replaces it
  put('premium/manifest.json', '{"families":{}}\n');
  put('robots.txt', robotsTxt(cfg));
  if (cfg.indexable) put('sitemap.xml', sitemapXml(cfg));
  // A static bucket cannot answer 301/410: the approved redirect rules go to the deploy step (edge function input), never into a page
  if (cfg.seo?.redirects.length) put('_seo/redirects.json', JSON.stringify(cfg.seo.redirects, null, 1));
}
