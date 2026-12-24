import { guidesFromMarkdown, toGuideLocale, type Guide, type GuideLocale } from '@kiorly/ui-components/guides';
import rawGuideTexts from 'virtual:kiorly-account-guides';

/** In-app routes a guide may deep-link to: this app's own account area only (the guide viewer additionally rejects anything but a single-slash path). */
const ACCOUNT_ROUTE = /^\/account(?:\/[a-z0-9-]+)*$/;

/**
 * The account guides name the screen they start on in a code span (`/account/security`) but carry no `deepLink` front matter, so the
 * glue adds one from the first such path. Texts that already declare a `deepLink`, or name no account route, are returned unchanged.
 */
export function withDeepLink(markdown: string): string {
  if (/^deepLink:/m.test(markdown)) return markdown;
  const m = /^guideId:.*$/m.exec(markdown);
  const route = /`(\/account(?:\/[a-z0-9-]+)*)`/.exec(markdown)?.[1];
  if (!m || !route || !ACCOUNT_ROUTE.test(route)) return markdown;
  return `${markdown.slice(0, m.index + m[0].length)}\ndeepLink: ${route}${markdown.slice(m.index + m[0].length)}`;
}

/**
 * The account guides end a conditional step with a localized `_(If ...)_` note; the viewer reads the condition from `_(applies when: ...)_`.
 * Numbered step lines are rewritten to that marker (the localized condition text is kept as is); other lines and already-marked steps are untouched.
 */
export function withStepConditions(markdown: string): string {
  return markdown.replace(/^(\s*\d+\.\s.*?)\s*_\((?!applies when:)(.+)\)_[ \t]*$/gm, '$1 _(applies when: $2)_');
}

const prepare = (markdown: string): string => withStepConditions(withDeepLink(markdown));

/** Guides built from raw markdown texts (exported for tests). Non-article files and unparseable texts are dropped by the library. */
export function buildAccountGuides(texts: readonly string[]): Guide[] { return guidesFromMarkdown(texts.map(prepare)); }

/** Every account-holder guide, bundled at build time from Docs/guides/account. All of them are shown to any signed-in account holder (no personas). */
export const ACCOUNT_GUIDES: Guide[] = buildAccountGuides(rawGuideTexts);

/** The app language is one of ar, en, fr, es: the guide locale is the same id (anything else would fall back to English). */
export const guideLocaleOf = (lang: string): GuideLocale => toGuideLocale(lang);
