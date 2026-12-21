import { afterAll, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';
import { loadSeoSettings, toSiteSeo } from '../src/seo-settings';

const ORIGIN = 'https://site.example';
const KEY = 'k'.repeat(40);
const doc = {
  contract: 'kiorly.seo-settings.v1', surface: 'kiorly-site', versions: { META: 3, INDEXING: 1, ROBOTS: 2, REDIRECTS: 1, VERIFICATION: 1, ANALYTICS: 0 }, updatedAt: null,
  meta: { defaultOgImage: '/assets/share/og-launch.png', routes: { home: { en: { title: '{brand}: clinic software for Egypt', description: 'Marketing description' }, ar: { title: '{brand}: برنامج العيادات' } } }, entities: {} },
  indexing: { routes: {}, noindexPaths: [], canonicalOverrides: [], structuredData: { FAQPage: false } },
  robots: { disallow: ['/drafts/'] },
  redirects: { rules: [{ from: '/old-page', to: '/en/', status: 301 }, { from: '/gone', status: 410 }] },
  verification: { google: 'googleTOKEN123', yandex: 'yandex12345678' },
  analytics: { ga4: 'G-TEST0000' },
};
const sign = (b: string) => `v1=${createHmac('sha256', KEY).update(b).digest('hex')}`;
const fake = (body: string, sig: string | null, status = 200) => (async () => new Response(body, { status, headers: sig ? { 'x-kx-seo-signature': sig } : {} })) as unknown as typeof fetch;
const tmp: string[] = [];
afterAll(() => { for (const t of tmp) rmSync(t, { recursive: true, force: true }); });
async function build(env: Record<string, string>, seoDoc = doc) {
  const cfg = resolveConfig({ KIORLY_SITE_ENV: 'prod', KIORLY_SITE_ORIGIN: ORIGIN, KIORLY_HOME_URL: 'https://home.example', KIORLY_LEAD_ENDPOINT: 'https://api.example/api/v1/public/leads', ...env });
  cfg.seo = toSiteSeo(seoDoc, ORIGIN);
  const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-seo-')); tmp.push(out);
  await buildSite(cfg, out);
  return (rel: string) => readFileSync(path.join(out, rel), 'utf8');
}

describe('Kiorly site: Marketing SEO settings at build time', () => {
  it('loads a signed answer, refuses a tampered or unsigned one, and keeps the defaults without a URL', async () => {
    const body = JSON.stringify(doc);
    const ok = await loadSeoSettings({ KIORLY_SEO_SETTINGS_URL: 'https://api.example/api/v1/public/seo-settings/kiorly-site', KIORLY_SEO_SETTINGS_KEY: KEY, KIORLY_SITE_ENV: 'prod' }, ORIGIN, fake(body, sign(body)));
    expect(ok.note).toMatch(/applied \(signed/); expect(ok.seo.text.en?.title).toBe('Kiorly: clinic software for Egypt'); expect(ok.seo.text.ar?.title).toBe('كيورلي: برنامج العيادات');
    const tampered = await loadSeoSettings({ KIORLY_SEO_SETTINGS_URL: 'https://api.example/x', KIORLY_SEO_SETTINGS_KEY: KEY, KIORLY_SITE_ENV: 'prod' }, ORIGIN, fake(body.replace('Marketing', 'Evil'), sign(body)));
    expect(tampered.note).toMatch(/NOT applied \(signature/); expect(tampered.seo.text).toEqual({});
    const prodNoKey = await loadSeoSettings({ KIORLY_SEO_SETTINGS_URL: 'https://api.example/x', KIORLY_SITE_ENV: 'prod' }, ORIGIN, fake(body, null));
    expect(prodNoKey.note).toMatch(/NOT applied/);
    const testUnsigned = await loadSeoSettings({ KIORLY_SEO_SETTINGS_URL: 'https://api.example/x', KIORLY_SITE_ENV: 'test' }, ORIGIN, fake(body, null));
    expect(testUnsigned.note).toMatch(/applied \(unsigned/);
    const down = await loadSeoSettings({ KIORLY_SEO_SETTINGS_URL: 'https://api.example/x', KIORLY_SITE_ENV: 'test' }, ORIGIN, fake('', null, 503));
    expect(down.note).toMatch(/NOT applied \(HTTP 503\)/);
    expect((await loadSeoSettings({}, ORIGIN)).note).toMatch(/none/);
  });

  it('applies titles, share image, verification, robots additions and structured-data toggles; writes redirects for the edge; never emits analytics', async () => {
    const r = await build({});
    const en = r('en/index.html');
    expect(en).toContain('<title>Kiorly: clinic software for Egypt</title>');
    expect(en).toContain('<meta name="description" content="Marketing description">');
    expect(en).toContain(`<meta property="og:image" content="${ORIGIN}/assets/share/og-launch.png"><meta property="og:image:type" content="image/png">`);
    expect(en).toContain('<meta name="google-site-verification" content="googleTOKEN123">'); expect(en).toContain('<meta name="yandex-verification" content="yandex12345678">');
    expect(en).not.toContain('"@type":"FAQPage"'); expect(en).toContain('"@type":"Organization"');
    expect(en).not.toMatch(/G-TEST0000|googletagmanager/);
    expect(r('robots.txt')).toContain('Disallow: /drafts/\nSitemap:');
    expect(JSON.parse(r('_seo/redirects.json'))).toEqual([{ from: '/old-page', to: '/en/', status: 301 }, { from: '/gone', status: 410 }]);
  });

  it('can only narrow: a noindex home leaves the sitemap empty, and a test build stays noindex with Disallow: / and no verification', async () => {
    const off = await build({}, { ...doc, indexing: { ...doc.indexing, routes: { home: { indexable: false } } } } as typeof doc);
    expect(off('ar/index.html')).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(off('sitemap.xml')).not.toContain('<url>');
    const testCfg = resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: ORIGIN, KIORLY_HOME_URL: 'https://home.example' });
    testCfg.seo = toSiteSeo(doc, ORIGIN);
    const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-seo-')); tmp.push(out); await buildSite(testCfg, out);
    const html = readFileSync(path.join(out, 'en/index.html'), 'utf8');
    expect(html).toContain('<meta name="robots" content="noindex,nofollow">'); expect(html).not.toContain('google-site-verification');
    expect(readFileSync(path.join(out, 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n');
    expect(existsSync(path.join(out, 'sitemap.xml'))).toBe(false);
  });

  it('drops malformed values instead of printing them', () => {
    const s = toSiteSeo({ ...doc, meta: { routes: { home: { en: { title: '<script>x</script>' } }, ogImage: 'javascript:alert(1).png' } }, verification: { google: '"><b>' }, robots: { disallow: ['*', '/ok/'] } }, ORIGIN);
    expect(s.text.en).toBeUndefined(); expect(s.ogImage).toBeNull(); expect(s.verification).toEqual({}); expect(s.robotsDisallow).toEqual(['/ok/']);
    expect(() => toSiteSeo({ ...doc, surface: 'kiorly-marketplace' }, ORIGIN)).toThrow();
  });
});
