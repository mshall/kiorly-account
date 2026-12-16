import { describe, it, expect } from 'vitest';
import { localizedRedirect, needsHintRedirect, readLocaleHint, safeRedirectTarget, supportFromFlags, SUPPORT_OFF, withLocaleHint } from '../src/index';

const policy = { origin: 'https://account.kiorly.test', allowedOrigins: ['https://app.kiorly.test'] };
const ON = supportFromFlags(() => true);

describe('redirect safety (no open redirect)', () => {
  it.each(['/', '/home', '/security?tab=2#x', '/a/b?next=%2Fhome'])('accepts the relative path %s', (v) => {
    expect(safeRedirectTarget(v, policy)).toBe(v);
  });
  it.each([
    '//evil.test', '///evil.test', '/\\evil.test', '\\\\evil.test', 'https://evil.test/x', 'http://account.kiorly.test.evil.test/', 'https://user:pw@account.kiorly.test/',
    'javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.c', 'evil.test', 'home', '/%2F%2Fevil.test', '/%5Cevil.test', '/ok\nSet-Cookie:x=1', '/ok\u0000', '', ' ', null, undefined, 42, {}, [],
    'https://app.kiorly.test.evil.test/', 'ftp://app.kiorly.test/', '/' + 'a'.repeat(5000),
  ])('refuses %j', (v) => {
    expect(safeRedirectTarget(v as never, policy)).toBeNull();
  });
  it('accepts an exact allowlisted absolute origin only', () => {
    expect(safeRedirectTarget('https://app.kiorly.test/cb?x=1', policy)).toBe('https://app.kiorly.test/cb?x=1');
    expect(safeRedirectTarget('http://app.kiorly.test/cb', policy)).toBeNull();
    expect(safeRedirectTarget('https://app.kiorly.test:8443/cb', policy)).toBeNull();
  });
});

describe('locale hints survive redirects without loops', () => {
  it('adds the hint once, keeps other parameters and the anchor, and replaces a stale or duplicated hint', () => {
    expect(withLocaleHint('/home?x=1#a', 'fr')).toBe('/home?x=1&lang=fr#a');
    expect(withLocaleHint('/home?lang=ar&lang=en&ui_locales=es', 'fr')).toBe('/home?lang=fr');
    expect(withLocaleHint('https://app.kiorly.test/cb?state=s', 'es')).toBe('https://app.kiorly.test/cb?state=s&lang=es');
  });
  it('is idempotent, so a redirect that adds a hint ends after one hop', () => {
    for (const l of ['ar', 'en', 'fr', 'es'] as const) {
      const once = withLocaleHint('/x?a=1', l);
      expect(withLocaleHint(once, l)).toBe(once);
      expect(needsHintRedirect('/x?a=1', l)).toBe(true);
      expect(needsHintRedirect(once, l)).toBe(false);
    }
    const fr = withLocaleHint('/x', 'fr');
    expect(needsHintRedirect(fr, 'es')).toBe(true);
    expect(needsHintRedirect(withLocaleHint(fr, 'es'), 'es')).toBe(false);
  });
  it('a language-based redirect cannot loop: the chain ends in one hop', () => {
    let url = '/landing?lang=ar'; let hops = 0;
    while (needsHintRedirect(url, 'fr') && hops < 10) { url = withLocaleHint(url, 'fr'); hops++; }
    expect(hops).toBe(1);
  });
  it('localizedRedirect refuses an unsafe target before adding anything', () => {
    expect(localizedRedirect('//evil.test', 'fr', policy)).toBeNull();
    expect(localizedRedirect('/home', 'fr', policy)).toBe('/home?lang=fr');
  });
  it('reads a hint only when the language is selectable, and never throws', () => {
    expect(readLocaleHint('/x?lang=fr', ON)).toBe('fr');
    expect(readLocaleHint('/x?lang=fr', SUPPORT_OFF)).toBeNull();
    expect(readLocaleHint('/x?lang=%E0%A4%A', ON)).toBeNull();
    expect(readLocaleHint('http://[bad', ON)).toBeNull();
  });
});
