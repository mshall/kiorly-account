import { describe, expect, it } from 'vitest';
import { resolveConfig } from '../src/config';
import { CONVERSION } from '../src/pages/conversion';
import { MIGRATION_TEXT, migrationBody } from '../src/pages/migration';
import { renderPages, SUB_PATHS } from '../src/render';

const cfg = resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' });

describe('migration center page (12.2, T23)', () => {
  it('is a real route in both languages and listed in the sitemap paths', () => {
    expect(CONVERSION.some((p) => p.slug === 'migration')).toBe(true);
    expect(SUB_PATHS).toContain('migration/');
  });
  it('has the six parts in both languages: sources, mapping, effort, rehearsal, support, ownership and export', () => {
    for (const l of ['ar', 'en'] as const) {
      const html = migrationBody(l);
      for (const id of ['sources', 'mapping', 'effort', 'rehearsal', 'support', 'own']) expect(html).toContain(`id="mig-${id}"`);
      expect(html).toContain(`/${l}/request-demo/`);
    }
  });
  it('claims no duration, price, guarantee, certification or named third-party product', () => {
    for (const l of ['ar', 'en'] as const) {
      for (const s of MIGRATION_TEXT[l]) {
        expect(s).not.toMatch(/(\d+\s*(days|hours|minutes|يوم|ساعة|دقيقة)|EGP|جنيه|guarantee|نضمن|certified|معتمد من)/i);
      }
    }
  });
  it('says the estimate is assumed until measured, and that nothing runs for real before a passing rehearsal of the same file', () => {
    expect(MIGRATION_TEXT.en.join(' ')).toMatch(/assumed/);
    expect(MIGRATION_TEXT.en.join(' ')).toMatch(/only after a rehearsal of the same file passes/);
    expect(MIGRATION_TEXT.ar.join(' ')).toMatch(/مفترض/);
  });
  it('renders to a file for both languages through the normal site build', () => {
    const files = renderPages(cfg, { css: '/a.css', js: '/a.js' } as never);
    for (const l of ['ar', 'en']) {
      const f = files.find((x) => x.path === `${l}/migration/index.html`);
      expect(f).toBeTruthy();
      expect(f!.body).toContain('data-migration-center');
    }
  });
});
