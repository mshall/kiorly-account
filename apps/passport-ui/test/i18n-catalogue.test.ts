import { describe, it, expect } from 'vitest';
import { DICTS } from '../src/i18n';
import { frHeld } from '../src/i18n/fr/held';
import { esHeld } from '../src/i18n/es/held';
import { isCriticalKey } from '@kiorly/locale';

const en = DICTS.en as Record<string, string>; const fr = DICTS.fr as Record<string, string>; const es = DICTS.es as Record<string, string>;
const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const heldKeys = Object.keys(frHeld).sort();

describe('Passport fr and es catalogues', () => {
  it('held keys are identical for both languages, critical, and absent from the runtime dictionaries', () => {
    expect(Object.keys(esHeld).sort()).toEqual(heldKeys);
    expect(heldKeys.length).toBe(51);
    for (const k of heldKeys) { expect(isCriticalKey(k), k).toBe(true); expect(fr[k], k).toBeUndefined(); expect(es[k], k).toBeUndefined(); expect(en[k], k).toBeTruthy(); }
  });
  it('every non-held English key has a French and a Spanish value, and nothing extra exists', () => {
    const want = Object.keys(en).filter((k) => !heldKeys.includes(k)).sort();
    expect(Object.keys(fr).sort()).toEqual(want);
    expect(Object.keys(es).sort()).toEqual(want);
  });
  it('keeps placeholders identical to English and never leaves a value empty', () => {
    for (const [name, d] of [['fr', fr], ['es', es]] as const) for (const k of Object.keys(d)) {
      expect(ph(d[k]), `${name}:${k}`).toEqual(ph(en[k]));
      expect(d[k].trim().length, `${name}:${k}`).toBeGreaterThan(0);
    }
    for (const k of heldKeys) { expect(ph(frHeld[k]), `fr held ${k}`).toEqual(ph(en[k])); expect(ph(esHeld[k]), `es held ${k}`).toEqual(ph(en[k])); }
  });
  it('contains no Arabic script and no flag emoji', () => {
    for (const [name, d] of [['fr', fr], ['es', es]] as const) for (const [k, v] of Object.entries(d)) {
      if (k !== 'home.langAr') expect(/[\u0600-\u06FF]/.test(v), `${name}:${k}`).toBe(false); // the Arabic autonym is written in its own script
      expect(/[\u{1F1E6}-\u{1F1FF}]/u.test(v), `${name}:${k}`).toBe(false);
    }
  });
  it('French uses vous and Spanish uses usted (no informal pronouns)', () => {
    for (const [k, v] of Object.entries(fr)) expect(/(?<!\p{L})(tu|ton|ta|tes|toi)(?!\p{L})/iu.test(v), `fr:${k}`).toBe(false);
    for (const [k, v] of Object.entries(es)) expect(/(?<!\p{L})(tú|tus|contigo)(?!\p{L})/u.test(v), `es:${k}`).toBe(false);
  });
  it('coverage matrix: ar and en cover every key; fr and es cover every key except the 51 held ones', () => {
    const total = Object.keys(en).length;
    expect(Object.keys(DICTS.ar).length).toBe(total);
    expect(Object.keys(fr).length).toBe(total - 51);
    expect(Object.keys(es).length).toBe(total - 51);
  });
});
