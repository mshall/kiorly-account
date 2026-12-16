import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const kc = path.join(root, 'identity/keycloak');
const theme = path.join(kc, 'themes/kiorly/login');
const props = (f: string): Record<string, string> => Object.fromEntries(readFileSync(f, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const ph = (s: string) => [...s.matchAll(/\{(\d+)\}/g)].map((m) => m[1]).sort();
const held = ['kiorlyRecoveryTitle', 'kiorlyRecoveryBody', 'kiorlyTermsNotice', 'kiorlyPrivacyNotice'];

describe('Keycloak realms and Kiorly theme (TEST only, cutover OFF)', () => {
  const realms = ['kiorly-consumer', 'kiorly-workforce', 'kiorly-privileged'].map((n) => path.join(kc, 'realms', n + '.json')).concat(path.join(root, 'identity/keycloak-isolated/realm-kiorly-qualification.json'));
  it.each(realms)('%s supports ar, en, fr, es and uses the Kiorly login theme', (f) => {
    const r = JSON.parse(readFileSync(f, 'utf8'));
    expect(r.internationalizationEnabled).toBe(true);
    expect(r.supportedLocales).toEqual(['ar', 'en', 'fr', 'es']);
    expect(r.loginTheme).toBe('kiorly');
    if (r.defaultLocale) expect(r.defaultLocale).toBe('ar');
  });
  it('theme bundles have the same keys and placeholders as English, except held keys in fr and es', () => {
    const en = props(path.join(theme, 'messages/messages_en.properties'));
    expect(Object.keys(en)).toEqual(expect.arrayContaining(held));
    for (const l of ['ar', 'fr', 'es']) {
      const d = props(path.join(theme, `messages/messages_${l}.properties`));
      const want = Object.keys(en).filter((k) => l === 'ar' || !held.includes(k)).sort();
      expect(Object.keys(d).sort(), l).toEqual(want);
      for (const k of want) { expect(ph(d[k]), `${l}:${k}`).toEqual(ph(en[k])); expect(d[k].trim().length).toBeGreaterThan(0); }
    }
  });
  it('held keys live in files Keycloak never loads', () => {
    for (const l of ['fr', 'es']) {
      const f = path.join(theme, `held/messages_${l}.held.txt`);
      expect(Object.keys(props(f)).sort()).toEqual([...held].sort());
    }
    expect(readdirSync(path.join(theme, 'messages')).every((n) => /^messages_(ar|en|fr|es)\.properties$/.test(n))).toBe(true);
  });
  it('the theme is mounted by both compose files and the exceptions file records every vendor area with a fallback', () => {
    expect(readFileSync(path.join(kc, 'compose.yaml'), 'utf8')).toContain('themes/kiorly:/opt/keycloak/themes/kiorly');
    expect(readFileSync(path.join(root, 'identity/keycloak-isolated/docker-compose.yml'), 'utf8')).toContain('themes/kiorly:/opt/keycloak/themes/kiorly');
    const x = JSON.parse(readFileSync(path.join(kc, 'i18n-exceptions.json'), 'utf8'));
    expect(x.vendorManaged.length).toBeGreaterThanOrEqual(6);
    for (const v of x.vendorManaged) { expect(v.frEsStatus).toMatch(/VENDOR_UNVERIFIED|OUT_OF_SCOPE/); expect(v.fallback).toBeTruthy(); }
    expect(existsSync(path.join(theme, 'theme.properties'))).toBe(true);
  });
});
