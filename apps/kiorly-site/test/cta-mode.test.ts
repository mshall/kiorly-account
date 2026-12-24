import { describe, expect, it } from 'vitest';
import { CTA_COPY, CTA_MODES, DEFAULT_CTA_MODE, ctaFor, resolveCtaMode } from '../src/cta-mode';
import { resolveConfig } from '../src/config';
import { renderPages } from '../src/render';
import { guidedBody } from '../src/guided-page';
import { LANGS } from '../src/i18n/locales';

const base = { KIORLY_SITE_ENV: 'prod', KIORLY_SITE_ORIGIN: 'https://kiorly.example', KIORLY_HOME_URL: 'https://app.kiorly.example', KIORLY_LEAD_ENDPOINT: 'https://api.example/api/v1/public/leads' };
const assets = { css: '/a.css', js: '/a.js', scenesJs: '/s.js', langJs: '/l.js', bootJs: '/b.js', guidedJs: '/g.js', calcJs: '/c.js', i18nJs: { fr: '/i.fr.js', es: '/i.es.js' } };
const pages = (extra: Record<string, string> = {}) => renderPages(resolveConfig({ ...base, ...extra }), assets);
const page = (ps: ReturnType<typeof pages>, p: string) => ps.find((x) => x.path === p)!.body;

/** Wording that would promise a commercial, legal or tax term nobody has approved or published. Checked on the visible default pages. */
const PROMISES: RegExp[] = [
  /free (trial|month|period|for)|months? free|free of charge/i,
  /\b(25|40) ?%|per ?cent off|discount|\bsave \d/i,
  /cancel (any ?time|at any time)|no long[- ]term (commitment|contract)|no lock-in|money[- ]back|refund guarantee/i,
  /(VAT|tax(es)?) (is |are )?(included|exempt|free)|tax[- ]free/i,
  /(تجربة|شهر|أشهر|فترة)[^.]{0,20}مجان|مجاني(ة)? لمدة|شهور مجانية|خصم ?\d|\d ?% ?خصم|(نسبة|عرض|عروض) خصم|خصومات|بدون التزام|إلغاء في أي وقت|شامل الضريبة/,
];
const visible = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ');

describe('D-Y: the primary call to action is one central, reversible switch', () => {
  it('defaults to registering interest and refuses an unknown value (a typo never picks a mode)', () => {
    expect(DEFAULT_CTA_MODE).toBe('interest');
    expect(resolveCtaMode(undefined)).toBe('interest'); expect(resolveCtaMode('')).toBe('interest'); expect(resolveCtaMode(' QUOTE ')).toBe('quote'); expect(resolveCtaMode('trial')).toBe('trial');
    expect(() => resolveCtaMode('free')).toThrow(/KIORLY_CTA_MODE/);
    expect(() => resolveConfig({ ...base, KIORLY_CTA_MODE: 'nope' })).toThrow(/KIORLY_CTA_MODE/);
    expect(resolveConfig(base).ctaMode).toBe('interest');
  });
  it('every mode has complete copy in four languages and a target that exists on the page', () => {
    for (const m of CTA_MODES) for (const l of LANGS) { expect(CTA_COPY[m].label[l], `${m} ${l}`).toBeTruthy(); expect(CTA_COPY[m].guidedNext[l]).toBeTruthy(); expect(ctaFor(m).target).toBe('#demo-request'); }
  });
  for (const mode of CTA_MODES) {
    it(`mode ${mode}: the landing button, the form title and the guided button come from the one config in all four languages`, () => {
      const ps = pages({ KIORLY_CTA_MODE: mode }); const c = ctaFor(mode);
      for (const l of LANGS) {
        const home = page(ps, `${l}/index.html`);
        expect(home, `${mode} ${l}`).toContain(`data-cta-mode="${mode}">${c.label[l]}`); expect(home).toContain(`href="${c.target}" data-cta-mode`); expect(home).toContain(`data-title="${c.label[l]}"`);
        expect(home).toContain('id="demo-request"');
        const g = guidedBody(l, null, c.guidedNext[l]); expect(g).toContain(`data-cta-next="${c.guidedNext[l]}"`);
        const trialWording = /Request a trial|Request a full trial|اطلب تجربة/;
        if (mode === 'trial') { if (l === 'ar' || l === 'en') expect(home).toMatch(trialWording); } else expect(home, `${mode} ${l}`).not.toMatch(trialWording);
      }
    });
  }
  it('default build: no trial wording and no unapproved commercial, legal or tax promise on any page in any language', () => {
    const ps = pages(); expect(ps.length).toBeGreaterThan(150);
    for (const p of ps.filter((x) => x.path.endsWith('.html'))) {
      const text = visible(p.body);
      expect(text, `${p.path} trial CTA`).not.toMatch(/Request a trial|Request a full trial|اطلب تجربة/);
      for (const re of PROMISES) { const m = re.exec(text); expect(m, `${p.path}: ${m?.[0]} (${re})`).toBeNull(); }
    }
  });
  it('changes only words and target: the form, its endpoint and the lead intent are the same in every mode', () => {
    const strip = (h: string) => h.replace(/data-cta-mode="[a-z]+"/g, '').replace(/data-title="[^"]*"/g, '').replace(/(<a class="btn big" href="#demo-request" >)[^<]*/, '$1');
    const a = strip(page(pages({ KIORLY_CTA_MODE: 'interest' }), 'en/index.html')); const b = strip(page(pages({ KIORLY_CTA_MODE: 'trial' }), 'en/index.html'));
    expect(a.length).toBeGreaterThan(1000); expect(a).toBe(b);
  });
});
