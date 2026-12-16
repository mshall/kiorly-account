import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGS } from '../src/i18n/locales';
import { DEFAULT_LANG, readLang, redirectTarget, storeLang, switchTarget } from '../src/lang-pref';

const fakeWin = (o: { ls?: Record<string, string>; throwLs?: boolean; cookie?: string; throwCookie?: boolean; protocol?: string } = {}) => {
  const ls = { ...(o.ls ?? {}) }; let cookie = o.cookie ?? '';
  return {
    localStorage: { getItem: (k: string) => { if (o.throwLs) throw new Error('blocked'); return ls[k] ?? null; }, setItem: (k: string, v: string) => { if (o.throwLs) throw new Error('blocked'); ls[k] = v; } },
    document: { get cookie() { if (o.throwCookie) throw new Error('blocked'); return cookie; }, set cookie(v: string) { if (o.throwCookie) throw new Error('blocked'); cookie = v.split(';')[0]!; } },
    location: { protocol: o.protocol ?? 'https:' },
    ls,
  };
};

describe('Kiorly site language rules (Arabic default, stored choice wins, explicit URL wins)', () => {
  it('Arabic is the default', () => { expect(DEFAULT_LANG).toBe('ar'); });
  it('root: first-time visitor -> /ar/ (the browser language is not an input), stored en -> /en/, query and hash kept', () => {
    expect(redirectTarget({ pathname: '/' }, null)).toBe('/ar/');
    expect(redirectTarget({ pathname: '/', search: '?utm=x', hash: '#join' }, 'en')).toBe('/en/?utm=x#join');
    expect(redirectTarget({ pathname: '/index.html' }, 'ar')).toBe('/ar/');
  });
  it('an unprefixed legacy or unknown path gets the prefix; a prefixed path is never redirected (no loop)', () => {
    expect(redirectTarget({ pathname: '/pricing', search: '?a=1' }, null)).toBe('/ar/pricing?a=1');
    for (const p of ['/ar/', '/en/', '/ar', '/en/pricing', '/ar/x/y']) expect(redirectTarget({ pathname: p }, 'en')).toBeNull();
    const t = redirectTarget({ pathname: '/pricing' }, 'en')!; expect(redirectTarget({ pathname: t }, 'en')).toBeNull();
    expect(redirectTarget({ pathname: '/arabic' }, null)).toBe('/ar/arabic'); // /arabic is not the /ar prefix
  });
  it('the switch link maps to the same page in the other language, keeping query and hash', () => {
    expect(switchTarget({ pathname: '/ar/', search: '?r=1', hash: '#plans' }, 'en')).toBe('/en/?r=1#plans');
    expect(switchTarget({ pathname: '/en/' }, 'ar')).toBe('/ar/');
    expect(switchTarget({ pathname: '/en/pricing/' }, 'ar')).toBe('/ar/pricing/');
  });
  it('stores in localStorage and a cookie; reads either; blocked storage never throws', () => {
    const w = fakeWin(); storeLang('en', w as never); expect(w.ls['kiorly-lang']).toBe('en'); expect(w.document.cookie).toBe('kiorly-lang=en'); expect(readLang(w as never)).toBe('en');
    const w2 = fakeWin({ throwLs: true, cookie: 'x=1; kiorly-lang=ar' }); expect(readLang(w2 as never)).toBe('ar'); expect(() => storeLang('en', w2 as never)).not.toThrow();
    const w3 = fakeWin({ throwLs: true, throwCookie: true }); expect(readLang(w3 as never)).toBeNull(); expect(() => storeLang('ar', w3 as never)).not.toThrow();
    expect(readLang(fakeWin({ ls: { 'kiorly-lang': 'de' } }) as never)).toBeNull(); // unknown value
    for (const l of ['fr', 'es'] as const) { const w4 = fakeWin(); storeLang(l, w4 as never); expect(readLang(w4 as never)).toBe(l); }
  });
  it('four languages: fr and es are prefixes like ar and en (no loop), the switch keeps the page, query and hash, and only the menu choice is remembered', () => {
    expect([...LANGS]).toEqual(['ar', 'en', 'fr', 'es']);
    for (const p of ['/fr/', '/es/', '/fr', '/es/pricing/', '/fr/x/y']) expect(redirectTarget({ pathname: p }, 'ar')).toBeNull();
    expect(redirectTarget({ pathname: '/pricing', search: '?a=1' }, 'fr')).toBe('/fr/pricing?a=1');
    expect(redirectTarget({ pathname: '/', search: '?utm=x', hash: '#join' }, 'es')).toBe('/es/?utm=x#join');
    expect(redirectTarget({ pathname: '/francais' }, null)).toBe('/ar/francais'); // /francais is not the /fr prefix
    expect(switchTarget({ pathname: '/en/pricing/', search: '?r=1', hash: '#plans' }, 'fr')).toBe('/fr/pricing/?r=1#plans');
    expect(switchTarget({ pathname: '/fr/' }, 'es')).toBe('/es/');
    expect(switchTarget({ pathname: '/es/help/' }, 'ar')).toBe('/ar/help/');
  });
  it('the client never stores the language from the page URL on load: storeLang runs only from a click on a language link, and the browser language is never read', () => {
    const src = readFileSync(new URL('../src/client.ts', import.meta.url), 'utf8');
    const calls = [...src.matchAll(/storeLang\(/g)].length; expect(calls).toBe(1);
    expect(src).toMatch(/addEventListener\('click'[\s\S]{0,400}storeLang\(/);
    expect(src).not.toMatch(/navigator\.language|acceptLanguage/i);
  });
});
