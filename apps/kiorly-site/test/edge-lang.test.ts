import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// The CloudFront Function of the business site: directory index plus ?lang=ar|en redirects to the path-prefix convention (link-preview crawlers run no script).
const ctx: { handler?: (e: unknown) => { uri?: string; statusCode?: number; headers?: Record<string, { value: string }> } } = {};
vm.runInNewContext(readFileSync(path.resolve(__dirname, '../deploy/cloudfront-index-rewrite.js'), 'utf8'), ctx);
const run = (uri: string, qs: Record<string, unknown> = {}) => ctx.handler!({ request: { uri, querystring: qs } });

describe('kiorly-site edge function', () => {
  it('keeps the directory index behaviour', () => {
    expect(run('/ar/').uri).toBe('/ar/index.html');
    expect(run('/ar/pricing').uri).toBe('/ar/pricing/index.html');
    expect(run('/favicon.svg').uri).toBe('/favicon.svg');
    expect(run('/').uri).toBe('/index.html');
  });
  it('redirects an unprefixed ?lang=ar|en link to the language page, keeping other parameters', () => {
    const a = run('/', { lang: { value: 'en' } });
    expect(a.statusCode).toBe(302); expect(a.headers!.location!.value).toBe('/en/');
    expect(run('/pricing', { lang: { value: 'ar' }, utm_source: { value: 'wa' } }).headers!.location!.value).toBe('/ar/pricing/?utm_source=wa');
    expect(run('/privacy/', { lang: { value: 'en' } }).headers!.location!.value).toBe('/en/privacy/');
  });
  it('ignores an unknown value, a prefixed path and files (default stays as today)', () => {
    expect(run('/', { lang: { value: 'de' } }).uri).toBe('/index.html');
    expect(run('/', { lang: { value: 'FR' } }).uri).toBe('/index.html');
    expect(run('/fr/pricing/', { lang: { value: 'es' } }).uri).toBe('/fr/pricing/index.html'); // a prefixed path is never redirected (no loop)
    expect(run('/ar/pricing/', { lang: { value: 'en' } }).uri).toBe('/ar/pricing/index.html');
    expect(run('/favicon.ico', { lang: { value: 'en' } }).uri).toBe('/favicon.ico');
  });
  it('?lang=fr|es redirects to the prefixed page, and the target is a real generated page for every route of every language', async () => {
    const a = run('/', { lang: { value: 'fr' } }); expect(a.statusCode).toBe(302); expect(a.headers!.location!.value).toBe('/fr/');
    expect(run('/pricing', { lang: { value: 'es' }, utm_source: { value: 'wa' } }).headers!.location!.value).toBe('/es/pricing/?utm_source=wa');
    const { buildSite } = await import('../src/build'); const { resolveConfig } = await import('../src/config'); const os = await import('node:os'); const fs = await import('node:fs');
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-edge-'));
    await buildSite(resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://app.site.example' }), out);
    const walkDirs = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkDirs(path.join(d, e.name)) : [path.join(d, e.name)]));
    const pages = walkDirs(out).filter((f) => f.endsWith('index.html')).map((f) => '/' + path.relative(out, path.dirname(f)).split(path.sep).join('/'));
    let checked = 0;
    for (const p of pages) {
      const m = /^\/(ar|en|fr|es)(\/.*)?$/.exec(p); if (!m) continue;
      const slug = (m[2] ?? '') + '/'; // the unprefixed route that the ?lang= link would have been
      const r = run(slug === '/' ? '/' : slug.slice(0, -1), { lang: { value: m[1]! } });
      expect(r.headers!.location!.value).toBe(`/${m[1]}${slug}`);
      expect(existsSync(path.join(out, r.headers!.location!.value, 'index.html')), r.headers!.location!.value).toBe(true);
      expect(run(`/${m[1]}${slug}`).uri).toBe(`/${m[1]}${slug}index.html`); expect(existsSync(path.join(out, run(`/${m[1]}${slug.slice(0, -1)}`).uri!))).toBe(true); checked++;
    }
    expect(checked).toBe(180);
  });
});
