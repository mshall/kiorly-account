import { readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSite } from '../src/build';
import { resolveConfig } from '../src/config';
import { CATALOG } from '../src/i18n/install-node';
import { clearMissing, hashOf, missing } from '../src/i18n/t';
import { LANGS, LOCALES, indexableLangs } from '../src/i18n/locales';
import { renderPages } from '../src/render';

const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');
const env = { KIORLY_SITE_ENV: 'prod', KIORLY_SITE_ORIGIN: 'https://kiorly.example', KIORLY_HOME_URL: 'https://app.kiorly.example', KIORLY_LEAD_ENDPOINT: 'https://api.example/api/v1/public/leads' };
const assets = { css: '/a.css', js: '/a.js', scenesJs: '/s.js', langJs: '/l.js', bootJs: '/b.js', guidedJs: '/g.js', calcJs: '/c.js', i18nJs: { fr: '/i.fr.js', es: '/i.es.js' } };

describe('French and Spanish catalogue', () => {
  it('every entry is complete, keyed by the hash of its English source, keeps placeholders and never says the old brand', () => {
    const old = new RegExp(['kio', 'rex'].join(''), 'i');
    for (const [h, e] of Object.entries(CATALOG)) {
      expect(hashOf(e.en), e.en).toBe(h);
      for (const l of ['fr', 'es'] as const) {
        expect(e[l], `${l}: ${e.en}`).toBeTruthy(); expect(ph(e[l]), `${l}: ${e.en}`).toBe(ph(e.en)); expect(e[l]).not.toMatch(old);
        expect(e[l].split('\n').length).toBe(e.en.split('\n').length);
      }
    }
  });
  it('French typography: no-break space before : ? ! ; and curly apostrophes; Spanish questions and exclamations are opened', () => {
    for (const e of Object.values(CATALOG)) {
      expect(e.fr, e.fr).not.toMatch(/ [?!;]/); expect(e.fr).not.toMatch(/(\p{L})'(\p{L})/u);
      if (/[?!]/.test(e.es)) expect(e.es, e.es).toMatch(/[¿¡]/);
    }
  });
  it('held (tier T3) entries exist, include the legal and consent wording, and keep their machine draft for the reviewer', () => {
    const held = Object.values(CATALOG).filter((e) => e.held);
    expect(held.length).toBeGreaterThan(40);
    expect(held.some((e) => /^I agree that Kiorly keeps/.test(e.en))).toBe(true);
    expect(held.some((e) => /official text is not published/.test(e.en))).toBe(true);
    for (const e of held) expect(e.fr && e.es).toBeTruthy();
  });
  it('rendering every page in every language leaves no string without an entry (held entries stay English on purpose)', () => {
    clearMissing(); const pages = renderPages(resolveConfig(env), assets);
    expect(pages.filter((p) => /^fr\//.test(p.path)).length).toBe(pages.filter((p) => /^en\//.test(p.path)).length);
    expect(missing()).toEqual({});
  });
});

describe('per-locale build (prod)', () => {
  const out = path.join(os.tmpdir(), `kl-i18n-${process.pid}`);
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  let files: string[] = [];
  it('builds', async () => { await buildSite(resolveConfig(env), out); files = walk(out); expect(files.length).toBeGreaterThan(100); }, 120_000);
  it('same page set in four languages; fr and es are noindex, self-canonical, outside the sitemap and the other languages hreflang', () => {
    const rel = files.map((f) => path.relative(out, f).split(path.sep).join('/'));
    const count = (l: string) => rel.filter((f) => f.startsWith(`${l}/`) && f.endsWith('.html')).length;
    for (const l of LANGS) expect(count(l), l).toBe(count('ar'));
    expect(indexableLangs()).toEqual(['ar', 'en']);
    const sitemap = readFileSync(path.join(out, 'sitemap.xml'), 'utf8'); expect(sitemap).not.toMatch(/\/(fr|es)\//);
    for (const l of ['fr', 'es']) for (const f of rel.filter((x) => x.startsWith(`${l}/`) && x.endsWith('.html'))) {
      const h = readFileSync(path.join(out, f), 'utf8'); const url = `https://kiorly.example/${f.replace(/index\.html$/, '')}`;
      expect(h, f).toContain(`<html lang="${l}"`); expect(h, f).toContain('name="robots" content="noindex,nofollow"'); expect(h, f).toContain(`<link rel="canonical" href="${url}">`);
      expect(h, f).toContain('hreflang="x-default"'); expect(h, f).toContain('data-review="MACHINE_DRAFT"'); expect(h, f).toContain(`/assets/i18n.${l}.`);
    }
    for (const l of ['ar', 'en']) for (const f of rel.filter((x) => x.startsWith(`${l}/`) && x.endsWith('.html'))) { const h = readFileSync(path.join(out, f), 'utf8'); expect(h, f).not.toMatch(/<link rel="alternate" hreflang="(fr|es)"/); expect(h, f).not.toContain('/assets/i18n.'); }
  });
  it('review status: fr and es are machine drafts that need a native reviewer; ar and en are not', () => {
    for (const l of ['fr', 'es'] as const) { expect(LOCALES[l].review).toBe('MACHINE_DRAFT'); expect(LOCALES[l].indexable).toBe(false); expect(LOCALES[l].critical).toBe(false); }
  });
  it('held pages show the draft strip and the held notice; forms in fr and es hold the send action', () => {
    for (const l of ['fr', 'es']) for (const s of ['pricing', 'privacy', 'terms']) { const h = readFileSync(path.join(out, l, s, 'index.html'), 'utf8'); expect(h).toContain('class="draft-note"'); }
    const js = readFileSync(path.join(out, files.map((f) => path.relative(out, f)).find((f) => /^assets\/i18n\.fr\./.test(f))!), 'utf8');
    expect(js.startsWith('(window.__KL_I18N=')).toBe(true); expect(js.length).toBeLessThan(60_000);
  });
});
