import { guidesFromMarkdown, toGuideLocale, type Guide, type GuideLocale } from '@kiorly/ui-components/guides';
import rawGuideTexts from 'virtual:kiorly-account-guides';

/**
 * The screen each guide starts on (the guides name it in the text but carry no `deepLink` front matter). Build-time data owned by this
 * product: in-app account routes only; the viewer additionally rejects anything but a single-slash path.
 */
export const GUIDE_ROUTES: Readonly<Record<string, string>> = {
  'acc-email': '/account/security', 'acc-passkey': '/account/security', 'acc-sessions': '/account/security', 'acc-totp': '/account/security',
  'acc-org-accept': '/account/orgs', 'acc-org-create': '/account/orgs', 'acc-org-invite': '/account/orgs', 'acc-org-members': '/account/orgs',
  'acc-workspace': '/account/workspaces',
};

/**
 * Guides built from raw markdown texts (exported for tests). The guides end a conditional step with a localized bare `_(If ...)_` note:
 * `bareConditions` takes it off the step text (the condition is not shown, see the page). Non-article texts are dropped by the library.
 */
export function buildAccountGuides(texts: readonly string[]): Guide[] { return guidesFromMarkdown(texts, { routes: GUIDE_ROUTES, bareConditions: true }); }

/** Every account-holder guide, bundled at build time from Docs/guides/account. All of them are shown to any signed-in account holder (no personas). */
export const ACCOUNT_GUIDES: Guide[] = buildAccountGuides(rawGuideTexts);

/** The app language is one of ar, en, fr, es: the guide locale is the same id (anything else would fall back to English). */
export const guideLocaleOf = (lang: string): GuideLocale => toGuideLocale(lang);
