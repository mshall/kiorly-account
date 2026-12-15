import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';
import { PRODUCTS } from '../src/pages/products';

describe('V5 product pages: four entry paths, one primary CTA', () => {
  it('every product page lists callback, guided demo, sandbox and join, with exactly one primary hero action', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-paths-')); await buildSite(resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' }), out);
    for (const p of PRODUCTS) for (const l of ['ar', 'en']) {
      const html = readFileSync(path.join(out, l, p.slug, 'index.html'), 'utf8');
      expect([...html.matchAll(/data-entry-path="([a-z]+)"/g)].map((m) => m[1])).toEqual(['callback', 'guided', 'sandbox', 'join']);
      const hero = html.slice(html.indexOf('id="top"'), html.indexOf('</section>', html.indexOf('id="top"')));
      expect((hero.match(/class="btn big"/g) ?? []).length).toBe(1);
      expect(html).toMatch(/data-entry-path="callback"[^]*?href="#demo-request"/);
      expect(html).toMatch(new RegExp(`data-entry-path="guided"[^]*?href="/${l}/try/#try-`));
    }
    expect(readFileSync(path.join(out, 'en', PRODUCTS.find((x) => x.id === 'clinic')!.slug, 'index.html'), 'utf8')).toMatch(/invoice EGP 500, paid 300, due 200/);
  });
});

