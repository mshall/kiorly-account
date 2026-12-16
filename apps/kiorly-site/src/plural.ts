/**
 * Locale-aware plural choice (ICU / CLDR through Intl.PluralRules). Arabic has six categories: zero (0), one (1), two (2), few (3 to 10), many (11 to 99) and
 * other (100 and over). English has one and other. French has one (0 and 1), many (exact millions) and other. Spanish has one, many (exact millions) and other.
 * A message is an object with a form per category; `other` is required and is the fallback for a missing category (a French or Spanish message that carries
 * only `one` and `other` is therefore complete for every count below one million).
 */
import { intlOf, type Lang } from './i18n/locales';
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
export type PluralForms = Partial<Record<PluralCategory, string>> & { other: string };

export function pluralCategory(n: number, lang: Lang): PluralCategory {
  return new Intl.PluralRules(intlOf(lang)).select(n) as PluralCategory;
}

/** Picks the form for `n` and fills `{n}` with the number in Western digits (the approved wording table writes counts that way; prices keep the locale's own digits). */
export function plural(n: number, forms: PluralForms, lang: Lang): string {
  const form = forms[pluralCategory(n, lang)] ?? forms.other;
  return form.replace('{n}', new Intl.NumberFormat('en', { useGrouping: false }).format(n));
}
