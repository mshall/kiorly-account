import {
  DEFAULT_SUPPORT, I18N_LANGUAGE_FLAGS, LOCALE_IDS, localeSupportFromFlags, toLegacyLocale, toLocaleId,
  type LocaleSupport,
} from '@kiorly/contracts/i18n';

/** The four Kiorly UI languages (contract 1.91.0). Order is fixed: Arabic, English, French, Spanish. */
export type Lang = 'ar' | 'en' | 'fr' | 'es';
export const LANGS: readonly Lang[] = LOCALE_IDS as readonly Lang[];
/** Autonyms: each language in its own script, never translated, never a flag. */
export const AUTONYMS: Readonly<Record<Lang, string>> = Object.freeze({ ar: 'العربية', en: 'English', fr: 'Français', es: 'Español' });
export const DIR: Readonly<Record<Lang, 'rtl' | 'ltr'>> = Object.freeze({ ar: 'rtl', en: 'ltr', fr: 'ltr', es: 'ltr' });
export const dirOfLang = (l: Lang): 'rtl' | 'ltr' => DIR[l];

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);

/** Languages that only exist for old clients on the wire: fr and es become English (contract toLegacyLocale). */
export const legacyLang = (l: Lang): 'ar' | 'en' => toLegacyLocale(l) as 'ar' | 'en';

/** Normalises any tag (fr-FR, fr-CA, es-ES, es-MX, es-419, ar-EG, en-GB, FR_fr) to one of the four ids, or null. Never throws. */
export const normalizeLang = (v: unknown): Lang | null => toLocaleId(v) as Lang | null;

export type Support = LocaleSupport;
/** Rollout switches: ar and en always on; fr and es follow the flags `platform.i18n_fr` and `platform.i18n_es` (default OFF). */
export const SUPPORT_OFF: Support = DEFAULT_SUPPORT;
export const supportFromFlags = (isOn: (flagKey: string) => boolean, opts?: { messaging?: boolean }): Support => localeSupportFromFlags(isOn, opts);
export const FLAG_KEYS = I18N_LANGUAGE_FLAGS;

/** Server side: the account convention `KX_FLAG_<KEY>` (dots to underscores, upper case) equal to the text `true`. Anything else is OFF (fail closed). */
export function supportFromEnv(env: Record<string, string | undefined>, opts?: { messaging?: boolean }): Support {
  const flagEnv = (key: string) => `KX_FLAG_${key.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase()}`;
  return supportFromFlags((k) => env[flagEnv(k)] === 'true', opts);
}
/** Client side: the languages a server announced as selectable (`/api/meta` `i18n.selectable`). Unknown or malformed input is OFF. */
export function supportFromSelectable(list: unknown): Support {
  const on = new Set<string>(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  return supportFromFlags((k) => (k === FLAG_KEYS.fr && on.has('fr')) || (k === FLAG_KEYS.es && on.has('es')));
}
export const selectableLangs = (s: Support): Lang[] => LANGS.filter((l) => s[l]?.selectable === true);
export const isSelectable = (l: Lang, s: Support): boolean => s[l]?.selectable === true;
