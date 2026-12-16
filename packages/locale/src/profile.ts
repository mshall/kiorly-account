import { explicitLocaleChoice } from '@kiorly/contracts/i18n';
import { LANGS, SUPPORT_OFF, legacyLang, normalizeLang, type Lang, type Support } from './languages.js';

/**
 * Passport profile language: the "saved authenticated preference" of the four-language contract.
 *
 * Wire rules (additive):
 *  - request: `locale` and `communication_locale` accept ar, en, fr, es and the regional tags the contract normalises
 *    (fr-FR, fr-CA, es-ES, es-MX, es-419, ar-EG, en-GB). Old clients that send only ar or en keep working unchanged.
 *  - response: `locale` is the stored UI language, but a client that has not announced the widened contract
 *    (header `x-kiorly-i18n: 1`) receives the legacy value (fr and es become en). `locale_full` always carries the stored value.
 *  - the UI language and the communication language are independent: a person can read Passport in French and receive codes in Arabic.
 */
export const I18N_CLIENT_HEADER = 'x-kiorly-i18n';

/** Stable semantic error codes. Display text is localised on the client (`err.<code>`) and never carried in the code. */
export type LocaleErrorCode = 'invalid_locale' | 'locale_not_available' | 'invalid_communication_locale' | 'communication_locale_not_available';
export const LOCALE_ERROR_CODES: readonly LocaleErrorCode[] = ['invalid_locale', 'locale_not_available', 'invalid_communication_locale', 'communication_locale_not_available'];

export type ProfileLanguageResult = { ok: true; locale: Lang } | { ok: false; code: LocaleErrorCode; allowed: Lang[] };

const allowedOf = (support: Support): Lang[] => LANGS.filter((l) => support[l]?.selectable === true);

function parse(input: unknown, support: Support, invalid: LocaleErrorCode, disabled: LocaleErrorCode): ProfileLanguageResult {
  const c = explicitLocaleChoice(input, undefined, support);
  if (c.ok) return { ok: true, locale: c.locale as Lang };
  return { ok: false, code: c.reason === 'disabled' ? disabled : invalid, allowed: allowedOf(support) };
}

/** Validates a profile (UI) language. Allowlist ar|en|fr|es after normalisation; fr and es need their flag ON. */
export const parseProfileLanguage = (input: unknown, support: Support): ProfileLanguageResult => parse(input, support, 'invalid_locale', 'locale_not_available');
/** Validates the communication language, which is chosen independently from the UI language. */
export const parseCommunicationLanguage = (input: unknown, support: Support): ProfileLanguageResult => parse(input, support, 'invalid_communication_locale', 'communication_locale_not_available');

/** Reads a stored column value defensively: unknown, null or corrupted becomes null (callers then fall through the resolution order). */
export const readStoredLanguage = (v: unknown): Lang | null => normalizeLang(v);

export const clientAcceptsWidened = (header: string | string[] | undefined): boolean => (Array.isArray(header) ? header[0] : header)?.trim() === '1';

export interface ProfileLanguageView { locale: Lang | 'ar' | 'en'; locale_full: Lang; communication_locale: Lang | null }
/** The additive response fields for GET and PATCH /api/account. */
export function profileLanguageView(stored: string | null | undefined, communication: string | null | undefined, widened: boolean): ProfileLanguageView {
  const full = readStoredLanguage(stored) ?? 'en';
  return { locale: widened ? full : legacyLang(full), locale_full: full, communication_locale: readStoredLanguage(communication) };
}

/**
 * The language an outbound message (OTP, notification) is sent in. Independent from the UI language: the communication preference wins,
 * else the UI language. Languages whose `messaging` switch is OFF (fr and es, until human-reviewed templates exist) fall back to English.
 */
export function effectiveCommunicationLanguage(communication: string | null | undefined, ui: string | null | undefined, support: Support): Lang {
  const pick = readStoredLanguage(communication) ?? readStoredLanguage(ui) ?? 'en';
  return support[pick]?.messaging === true || pick === 'ar' || pick === 'en' ? pick : legacyLang(pick);
}

/**
 * The two-language locale the existing outbound channels (OTP, WhatsApp, SMS, the dev inbox) can render. French and Spanish templates need
 * HUMAN_REVIEWED text first (contract: messaging domain), so until then a person whose communication language is fr or es receives English.
 */
export const messageLocale = (a: { locale?: string | null; communication_locale?: string | null }): 'ar' | 'en' => legacyLang(effectiveCommunicationLanguage(a.communication_locale, a.locale, SUPPORT_OFF));

/** Stable error code to localized display (also mirrored as `err.<code>` in the Passport catalogues). */
export const LOCALE_ERROR_DISPLAY: Readonly<Record<LocaleErrorCode, Record<Lang, string>>> = Object.freeze({
  invalid_locale: {
    ar: 'اختر العربية أو الإنجليزية أو الفرنسية أو الإسبانية.', en: 'Choose Arabic, English, French or Spanish.',
    fr: 'Choisissez l’arabe, l’anglais, le français ou l’espagnol.', es: 'Elija árabe, inglés, francés o español.',
  },
  locale_not_available: {
    ar: 'هذه اللغة غير متاحة بعد.', en: 'This language is not available yet.',
    fr: 'Cette langue n’est pas encore disponible.', es: 'Este idioma aún no está disponible.',
  },
  invalid_communication_locale: {
    ar: 'اختر لغة صالحة للرسائل.', en: 'Choose a valid language for messages.',
    fr: 'Choisissez une langue valide pour les messages.', es: 'Elija un idioma válido para los mensajes.',
  },
  communication_locale_not_available: {
    ar: 'هذه اللغة غير متاحة للرسائل بعد.', en: 'This language is not available for messages yet.',
    fr: 'Cette langue n’est pas encore disponible pour les messages.', es: 'Este idioma aún no está disponible para los mensajes.',
  },
});
export const localeErrorMessage = (lang: Lang, code: LocaleErrorCode): string => LOCALE_ERROR_DISPLAY[code][lang];
