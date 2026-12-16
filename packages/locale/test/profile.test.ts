import { describe, it, expect } from 'vitest';
import {
  AUTONYMS, LANGS, LOCALE_ERROR_CODES, SUPPORT_OFF, clientAcceptsWidened, effectiveCommunicationLanguage, legacyLang, localeErrorMessage, messageLocale,
  normalizeLang, parseCommunicationLanguage, parseProfileLanguage, profileLanguageView, selectableLangs, supportFromEnv, supportFromFlags, supportFromSelectable,
} from '../src/index';

const ON = supportFromFlags(() => true);
const FR_ONLY = supportFromFlags((k) => k === 'platform.i18n_fr');

describe('languages and rollout switches', () => {
  it('the four ids, in the fixed order, each with its own autonym and no flag character', () => {
    expect([...LANGS]).toEqual(['ar', 'en', 'fr', 'es']);
    expect(AUTONYMS).toEqual({ ar: 'العربية', en: 'English', fr: 'Français', es: 'Español' });
    for (const a of Object.values(AUTONYMS)) expect(a).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u); // regional indicator symbols make emoji flags
  });
  it('fr and es are OFF by default and only the flags turn them on (fail closed)', () => {
    expect(selectableLangs(SUPPORT_OFF)).toEqual(['ar', 'en']);
    expect(selectableLangs(FR_ONLY)).toEqual(['ar', 'en', 'fr']);
    expect(selectableLangs(ON)).toEqual(['ar', 'en', 'fr', 'es']);
    expect(selectableLangs(supportFromEnv({}))).toEqual(['ar', 'en']);
    expect(selectableLangs(supportFromEnv({ KX_FLAG_PLATFORM_I18N_ES: 'true' }))).toEqual(['ar', 'en', 'es']);
    expect(selectableLangs(supportFromEnv({ KX_FLAG_PLATFORM_I18N_FR: '1', KX_FLAG_PLATFORM_I18N_ES: 'TRUE' }))).toEqual(['ar', 'en']); // only the text "true"
    expect(selectableLangs(supportFromFlags(() => { throw new Error('flag service down'); }))).toEqual(['ar', 'en']);
  });
  it('the server announcement is read defensively on the client', () => {
    expect(selectableLangs(supportFromSelectable(['ar', 'en', 'fr']))).toEqual(['ar', 'en', 'fr']);
    for (const bad of [undefined, null, 'fr', 7, { fr: true }, [null, 3]]) expect(selectableLangs(supportFromSelectable(bad))).toEqual(['ar', 'en']);
  });
  it('legacy clients see fr and es as en', () => {
    expect(['ar', 'en', 'fr', 'es'].map((l) => legacyLang(l as never))).toEqual(['ar', 'en', 'en', 'en']);
  });
});

describe('profile language validator (allowlist ar|en|fr|es, normalisation)', () => {
  const ok = (v: unknown, s = ON) => parseProfileLanguage(v, s);
  it.each([
    ['ar', 'ar'], ['en', 'en'], ['fr', 'fr'], ['es', 'es'],
    ['fr-FR', 'fr'], ['fr-CA', 'fr'], ['fr_ca', 'fr'], ['es-ES', 'es'], ['es-MX', 'es'], ['es-419', 'es'], ['ar-EG', 'ar'], ['en-GB', 'en'], [' EN-gb ', 'en'], ['FR', 'fr'],
  ])('%s normalises to %s', (input, want) => {
    expect(ok(input)).toEqual({ ok: true, locale: want });
    expect(normalizeLang(input)).toBe(want);
  });
  it.each([null, undefined, 0, 1, true, {}, [], ['fr'], '', ' ', 'de', 'pt-BR', 'xx', 'fra', 'fr-', '-fr', 'fr--FR', '__proto__', 'constructor', 'fr;DROP TABLE', '../fr', 'fr/../../etc', 'f\u0000r', 'fr'.repeat(40), 'zh-Hans-CN', '<script>'])('rejects %j with invalid_locale, never throws', (input) => {
    const r = ok(input);
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.code).toBe('invalid_locale'); expect(r.allowed).toEqual(['ar', 'en', 'fr', 'es']); }
  });
  it('a known language whose flag is OFF is a distinct stable code, not a generic invalid', () => {
    expect(parseProfileLanguage('fr', SUPPORT_OFF)).toMatchObject({ ok: false, code: 'locale_not_available', allowed: ['ar', 'en'] });
    expect(parseProfileLanguage('es-MX', FR_ONLY)).toMatchObject({ ok: false, code: 'locale_not_available' });
    expect(parseProfileLanguage('fr-CA', FR_ONLY)).toEqual({ ok: true, locale: 'fr' });
    expect(parseProfileLanguage('ar', SUPPORT_OFF)).toEqual({ ok: true, locale: 'ar' }); // old ar/en clients keep working with every flag OFF
    expect(parseProfileLanguage('en', SUPPORT_OFF)).toEqual({ ok: true, locale: 'en' });
  });
  it('the communication language is validated on its own and has its own codes', () => {
    expect(parseCommunicationLanguage('fr-FR', ON)).toEqual({ ok: true, locale: 'fr' });
    expect(parseCommunicationLanguage('fr', SUPPORT_OFF)).toMatchObject({ ok: false, code: 'communication_locale_not_available' });
    expect(parseCommunicationLanguage('klingon', ON)).toMatchObject({ ok: false, code: 'invalid_communication_locale' });
  });
});

describe('wire compatibility and independence of the two languages', () => {
  it('an old client (no header) receives ar or en only; a widened client receives the stored value; locale_full always carries it', () => {
    expect(profileLanguageView('fr', null, false)).toEqual({ locale: 'en', locale_full: 'fr', communication_locale: null });
    expect(profileLanguageView('es', 'ar', true)).toEqual({ locale: 'es', locale_full: 'es', communication_locale: 'ar' });
    expect(profileLanguageView('ar', null, false).locale).toBe('ar');
    expect(profileLanguageView('garbage', 'also garbage', true)).toEqual({ locale: 'en', locale_full: 'en', communication_locale: null });
    expect(profileLanguageView(null, undefined, false).locale).toBe('en');
  });
  it('the header is read exactly', () => {
    expect(clientAcceptsWidened('1')).toBe(true);
    expect(clientAcceptsWidened(' 1 ')).toBe(true);
    for (const h of [undefined, '', '0', 'true', '11']) expect(clientAcceptsWidened(h)).toBe(false);
    expect(clientAcceptsWidened(['1'])).toBe(true);
  });
  it('UI language and communication language are independent', () => {
    const on = supportFromFlags(() => true, { messaging: true });
    expect(effectiveCommunicationLanguage('ar', 'fr', on)).toBe('ar'); // reads Passport in French, receives codes in Arabic
    expect(effectiveCommunicationLanguage(null, 'fr', on)).toBe('fr'); // no separate choice: follows the UI language
    expect(effectiveCommunicationLanguage(null, null, on)).toBe('en');
    // fr and es messaging stay OFF until human-reviewed templates exist: the message is sent in English, the UI is untouched
    expect(effectiveCommunicationLanguage(null, 'fr', ON)).toBe('en');
    expect(effectiveCommunicationLanguage('es', 'ar', FR_ONLY)).toBe('en');
    expect(effectiveCommunicationLanguage('ar', 'fr', FR_ONLY)).toBe('ar');
    expect(messageLocale({ locale: 'fr', communication_locale: null })).toBe('en');
    expect(messageLocale({ locale: 'fr', communication_locale: 'ar' })).toBe('ar');
    expect(messageLocale({ locale: 'ar' })).toBe('ar');
  });
});

describe('stable semantic error codes with localized display', () => {
  it('every code has non-empty text in all four languages, with no raw code leaking', () => {
    for (const c of LOCALE_ERROR_CODES) for (const l of LANGS) {
      const m = localeErrorMessage(l, c);
      expect(m.trim().length, `${c}/${l}`).toBeGreaterThan(8);
      expect(m).not.toContain(c);
    }
  });
  it('the Arabic text is Arabic and the French and Spanish text carries accents', () => {
    expect(localeErrorMessage('ar', 'invalid_locale')).toMatch(/[؀-ۿ]/);
    expect(localeErrorMessage('fr', 'locale_not_available')).toContain('’');
    expect(localeErrorMessage('es', 'locale_not_available')).toContain('ú');
  });
});
