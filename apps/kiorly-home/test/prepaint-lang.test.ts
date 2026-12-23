import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialLang } from '../src/i18n';

/**
 * The inline boot script in index.html sets <html lang dir> before first paint. It must agree with initialLang() (src/i18n.ts, the shared preference model) for
 * the same device state; otherwise a visitor whose language is Arabic first sees an LTR page that flips to RTL when React starts (or the reverse).
 */
const html = readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('kh.theme'))!;

interface Env { store?: Record<string, string>; languages?: string[]; search?: string }
const device = (l: string, s: 'guest' | 'account' = 'guest') => JSON.stringify({ v: 1, l, s });
function bootScript(e: Env) {
  const root = { dataset: {} as Record<string, string>, lang: 'en', dir: 'ltr' };
  vm.runInNewContext(script, {
    document: { documentElement: root },
    localStorage: { getItem: (k: string) => e.store?.[k] ?? null },
    location: { search: e.search ?? '' },
    navigator: { languages: e.languages ?? ['en-US'], language: (e.languages ?? ['en-US'])[0] },
    URLSearchParams,
  });
  return { lang: root.lang, dir: root.dir };
}
function appStart(e: Env) {
  const data: Record<string, string> = { ...(e.store ?? {}) };
  vi.stubGlobal('localStorage', { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; }, removeItem: (k: string) => { delete data[k]; } });
  vi.stubGlobal('location', { href: `https://account.example/signin${e.search ?? ''}`, search: e.search ?? '' });
  vi.stubGlobal('navigator', { languages: e.languages ?? ['en-US'], language: (e.languages ?? ['en-US'])[0] });
  const lang = initialLang();
  return { lang, dir: lang === 'ar' ? 'rtl' : 'ltr' };
}
afterEach(() => vi.unstubAllGlobals());

const cases: Array<[string, Env]> = [
  ['English browser, nothing saved', { languages: ['en-US', 'en'] }],
  ['Arabic browser, nothing saved', { languages: ['ar-EG', 'en'] }],
  ['browser says neither', { languages: ['de-DE'] }],
  ['saved Arabic in the device record, English browser', { store: { 'kiorly.lang': device('ar') }, languages: ['en-US'] }],
  ['saved English in the device record, Arabic browser', { store: { 'kiorly.lang': device('en', 'account') }, languages: ['ar'] }],
  ['legacy kh.lang Arabic only', { store: { 'kh.lang': 'ar' }, languages: ['en-US'] }],
  ['?lang=ar for this view, English browser', { search: '?lang=ar', languages: ['en-US'] }],
  ['?lang=en for this view, saved Arabic', { search: '?lang=en', store: { 'kiorly.lang': device('ar') } }],
];

describe('pre-paint language/direction matches the app start-up language', () => {
  for (const [name, env] of cases) {
    it(name, () => {
      const app = appStart(env);
      const boot = bootScript(env);
      expect(boot.dir, `dir (app ${app.lang})`).toBe(app.dir);
      expect(boot.lang).toBe(app.lang);
    });
  }
});
