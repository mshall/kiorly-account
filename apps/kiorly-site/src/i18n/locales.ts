/**
 * The four languages of the Kiorly for Business site (programme KIORLY_I18N_FR_ES, W2-AC-SITE). The registry mirrors `@kiorly/contracts/i18n` 1.91.0
 * (`LOCALE_IDS`, autonyms, `dir`, `intl` locale, `LocaleSupport`); this repository does not vendor that package, so the few facts the site needs are kept
 * here, in one place, and the test `test/i18n-registry.test.ts` pins them. No flag, no country: a language is shown by its autonym only.
 *
 * Rollout (`LocaleSupport`): `selectable` = the language switch offers it; `indexable` = it appears in sitemaps and hreflang. French and Spanish are selectable
 * but NOT indexable until a native reviewer has read the public pages (tier T2, status HUMAN_REVIEWED). Flip `indexable` only with that review.
 */
export const LANGS = ['ar', 'en', 'fr', 'es'] as const;
export type Lang = (typeof LANGS)[number];
export type L10n<T = string> = Record<Lang, T>;

export type ReviewStatus = 'SOURCE_APPROVED' | 'MACHINE_DRAFT' | 'HUMAN_REVIEWED';
export interface LocaleDef {
  dir: 'rtl' | 'ltr';
  /** BCP 47 tag for <html lang>, hreflang and Intl */
  bcp47: string;
  /** locale for Intl number and date formatting (Western digits for fr and es; Arabic keeps the Egyptian locale the site has always used) */
  intl: string;
  /** the language's own name, in its own script; never translated, never a flag */
  autonym: string;
  ogLocale: string;
  /** formal address required by the style guide */
  formality: 'source' | 'vous' | 'usted';
  selectable: boolean;
  /** in sitemaps and hreflang (HUMAN_REVIEWED copy only) */
  indexable: boolean;
  review: ReviewStatus;
  /** the tier T3 wording (pricing, legal, consent) has native and domain approval in this language; false = shown in the approved source, actions held */
  critical: boolean;
}

export const LOCALES: Record<Lang, LocaleDef> = {
  ar: { dir: 'rtl', bcp47: 'ar', intl: 'ar-EG', autonym: 'العربية', ogLocale: 'ar_EG', formality: 'source', selectable: true, indexable: true, review: 'SOURCE_APPROVED', critical: true },
  en: { dir: 'ltr', bcp47: 'en', intl: 'en', autonym: 'English', ogLocale: 'en_US', formality: 'source', selectable: true, indexable: true, review: 'SOURCE_APPROVED', critical: true },
  fr: { dir: 'ltr', bcp47: 'fr', intl: 'fr-FR', autonym: 'Français', ogLocale: 'fr_FR', formality: 'vous', selectable: true, indexable: false, review: 'MACHINE_DRAFT', critical: false },
  es: { dir: 'ltr', bcp47: 'es', intl: 'es-ES', autonym: 'Español', ogLocale: 'es_ES', formality: 'usted', selectable: true, indexable: false, review: 'MACHINE_DRAFT', critical: false },
};

/** The platform's lead and event schemas still carry locale as ar or en (contract 1.91.0, widening order: servers first). A French or Spanish page sends en. */
export type LegacyLocale = 'ar' | 'en';
export const toLegacyLocale = (l: Lang): LegacyLocale => (l === 'ar' ? 'ar' : 'en');
export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);
/** The page language of a value read from the DOM or a URL; anything else is Arabic (the site default). */
export const toLang = (v: unknown): Lang => (isLang(v) ? v : 'ar');
export const dirOf = (l: Lang): 'rtl' | 'ltr' => LOCALES[l].dir;
export const intlOf = (l: Lang): string => LOCALES[l].intl;
/** Languages that appear in sitemaps and hreflang. */
export const indexableLangs = (): Lang[] => LANGS.filter((l) => LOCALES[l].indexable);
