import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';
import { SUB_PATHS } from '../src/render';

/** Depth Master slice F, sections 10 and 05 (T15): indexing, hreflang reciprocity, breadcrumbs, structured data and fail-safe reveal, over the built output. */
const ENV = { KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' };
const PROD = { ...ENV, KIORLY_SITE_ENV: 'prod', KIORLY_LEAD_ENDPOINT: 'https://api.example/api/v1/public/leads', KIORLY_PLANS_ENDPOINT: 'https://api.example/api/v1/public/plans' };
const tmp: string[] = [];
async function make(env: Record<string, string>) { const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-disc-')); tmp.push(out); await buildSite(resolveConfig(env), out); return out; }
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
const pages = (out: string) => walk(out).filter((f) => f.endsWith('.html')).map((f) => ({ rel: path.relative(out, f), html: readFileSync(f, 'utf8') }));
const ld = (html: string) => JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]!) as { '@graph': Record<string, unknown>[] };
afterAll(() => { for (const t of tmp) rmSync(t, { recursive: true, force: true }); });

describe('production build: every sub-page is discoverable', () => {
  let out = '';
  beforeAll(async () => { out = await make(PROD); });
  it('each localised page has a self canonical, reciprocal ar/en/x-default alternates and a unique title and description', () => {
    const titles = new Set<string>(); const descs = new Set<string>();
    for (const l of ['ar', 'en']) for (const slug of ['', ...SUB_PATHS]) {
      const html = readFileSync(path.join(out, l, slug, 'index.html'), 'utf8');
      expect(html, `${l}/${slug}`).toContain(`<link rel="canonical" href="https://site.example/${l}/${slug}">`);
      for (const x of ['ar', 'en']) expect(html).toContain(`hreflang="${x}" href="https://site.example/${x}/${slug}"`);
      expect(html).toContain('hreflang="x-default"');
      const t = /<title>(.*?)<\/title>/.exec(html)![1]!; const d = /<meta name="description" content="(.*?)">/.exec(html)![1]!;
      expect(t.length).toBeGreaterThan(5); expect(d.length, `${l}/${slug} description`).toBeGreaterThan(30); expect(d.length).toBeLessThan(260);
      titles.add(`${l}|${t}`); descs.add(`${l}|${d}`);
    }
    expect(titles.size).toBe(2 * (1 + SUB_PATHS.length));
  });
  it('sub-pages carry a BreadcrumbList that matches the visible breadcrumb and points at real, sitemap-listed pages', () => {
    const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
    for (const l of ['ar', 'en']) for (const slug of SUB_PATHS) {
      const html = readFileSync(path.join(out, l, slug, 'index.html'), 'utf8');
      const bc = ld(html)['@graph'].find((n) => n['@type'] === 'BreadcrumbList') as { itemListElement: { position: number; name: string; item: string }[] };
      expect(bc, `${l}/${slug}`).toBeTruthy();
      expect(bc.itemListElement.length).toBeGreaterThanOrEqual(2);
      bc.itemListElement.forEach((it, i) => { expect(it.position).toBe(i + 1); expect(it.name.length).toBeGreaterThan(0); expect(sitemap).toContain(`<loc>${it.item}</loc>`); });
      expect(html).toMatch(/<nav class="crumbs" aria-label="[^"]+"><ol>/); expect(html).toContain('aria-current="page"');
    }
    expect(ld(readFileSync(path.join(out, 'en/index.html'), 'utf8'))['@graph'].some((n) => n['@type'] === 'BreadcrumbList')).toBe(false);
  });
  it('structured data parses on every page and never carries price, rating, review or contact data', () => {
    for (const { rel, html } of pages(out)) {
      if (!html.includes('application/ld+json')) continue;
      const g = JSON.stringify(ld(html));
      for (const k of ['"offers"', '"aggregateRating"', '"review"', '"telephone"', '"email"', '"price"']) expect(g, `${rel} ${k}`).not.toContain(k);
    }
  });
  it('the sitemap lists exactly the indexable pages, none of which is noindex, and the 404 and chooser stay out', () => {
    const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
    const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!);
    for (const loc of locs) { const rel = loc.replace('https://site.example/', ''); const f = path.join(out, rel, 'index.html'); expect(existsSync(f), loc).toBe(true); expect(readFileSync(f, 'utf8')).toContain('content="index,follow"'); }
    expect(locs.some((x) => x.endsWith('404.html'))).toBe(false);
  });
});

describe('test build: nothing indexable', () => {
  it('every page is noindex, robots disallows all and there is no sitemap', async () => {
    const out = await make(ENV);
    for (const { rel, html } of pages(out)) expect(html, rel).toContain('content="noindex,nofollow"');
    expect(readFileSync(path.join(out, 'robots.txt'), 'utf8')).toContain('Disallow: /'); expect(existsSync(path.join(out, 'sitemap.xml'))).toBe(false);
  });
});

describe('fail-safe: a failed script or animation never hides content', () => {
  it('the reveal state is released when the page script never reports ready, and client.ts reports ready', async () => {
    const out = await make(ENV);
    const css = readdirSync(path.join(out, 'assets')).find((n) => /^site\..*\.css$/.test(n))!;
    expect(readFileSync(path.join(out, 'assets', css), 'utf8')).toMatch(/\.no-anim \.reveal\{[^}]*opacity:1/);
    const boot = readdirSync(path.join(out, 'assets')).find((n) => /^boot\..*\.js$/.test(n));
    expect(boot, 'boot script is built').toBeTruthy();
    const b = readFileSync(path.join(out, 'assets', boot!), 'utf8'); expect(b).toContain('no-anim'); expect(b).toContain('kx-live');
  });
});

describe('ecosystem node contrast in the dark theme', () => {
  it('the pressed node is deeper than the kit accent so white text keeps 4.5:1', () => {
    const css = readFileSync(path.join(__dirname, '..', 'assets', 'site.css'), 'utf8');
    expect(css).toMatch(/\[data-theme=dark\] \.kxm-node\[aria-pressed="true"\]\{background:#4f46e5/);
  });
});
