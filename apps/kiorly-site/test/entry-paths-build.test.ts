import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';
import { PRODUCTS } from '../src/pages/products';

describe('V5 product pages: four entry paths, one primary CTA', () => {
  it('every product page lists callback, guided demo, sandbox and join, with exactly one primary hero action', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-paths-')); await buildSite(resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' }), out);
    for (const p of PRODUCTS) for (const l of ['ar', 'en']) {
      const html = readFileSync(path.join(out, l, p.slug, 'index.html'), 'utf8');
      const doc = new JSDOM(html).window.document;
      expect([...doc.querySelectorAll('[data-entry-path]')].map((e) => e.getAttribute('data-entry-path'))).toEqual(['callback', 'guided', 'sandbox', 'join']);
      expect(doc.querySelectorAll('#top a.btn.big').length).toBe(1);
      expect(doc.querySelector('[data-entry-path=callback] a')!.getAttribute('href')).toBe('#demo-request');
      expect(doc.querySelector('[data-entry-path=guided] a')!.getAttribute('href')).toMatch(new RegExp(`^/${l}/try/#try-`));
    }
    expect(readFileSync(path.join(out, 'en', PRODUCTS.find((x) => x.id === 'clinic')!.slug, 'index.html'), 'utf8')).toMatch(/invoice EGP 500, paid 300, due 200/);
  });
});

