/**
 * Review status and the hold rules of the French and Spanish pages (contract 1.91.0, fallback policy per domain).
 *   - every French and Spanish page is MACHINE_DRAFT: selectable, noindex, outside the sitemap, with a visible draft strip;
 *   - pricing, legal, terms and consent wording is tier T3 (domain `financial`, `legal`, `consent`): it needs a native reviewer AND the domain owner
 *     (finance, counsel). Until then the page shows the approved English source for those entries, a localized notice says so, and the actions that
 *     need the visitor to understand them (consent, sending the request form) are held.
 * The catalogue keeps the machine draft of every held entry so a reviewer can read it; the build does not install it.
 */
import { t } from './t';
import { LOCALES, type Lang } from './locales';

/** Pages whose commercial or legal wording is held. `pricing/` is the plan comparison; the others are the trust pages (src/pages/legal.ts). */
export const HELD_SLUGS: readonly string[] = ['pricing/', 'privacy/', 'terms/', 'support/', 'complaints/', 'refunds/', 'data-access/', 'status/'];
export const heldPage = (slug?: string): boolean => !!slug && HELD_SLUGS.includes(slug);
/** Languages for which consent and pricing wording is still held (no native and domain review yet). */
export const isHeldLocale = (l: Lang): boolean => !LOCALES[l].critical;

export const REVIEW_STRIP = t(
  'هذه الصفحة ترجمة مبدئية لم يراجعها بعد متحدث أصلي. النسختان العربية والإنجليزية هما المرجع.',
  'This page is a draft translation that a native speaker has not reviewed yet. The Arabic and English pages are the reference.',
);
export const HELD_NOTICE = t(
  'نصوص الأسعار والشروط والموافقة تظهر بصيغتها الإنجليزية المعتمدة إلى أن يراجعها متحدث أصلي والجهة المختصة.',
  'The wording on prices, terms and consent is shown in its approved English version until a native speaker and the responsible owner have reviewed it.',
);
export const heldNotice = (l: Lang): string => HELD_NOTICE[l];
export const HOLD_ACTION = t(
  'لا يمكن إرسال الطلب من هذه النسخة قبل مراجعة نص الموافقة. استخدم النسخة العربية أو الإنجليزية من هذه الصفحة لإرساله.',
  'The request cannot be sent from this version until the consent wording has been reviewed. Use the Arabic or English version of this page to send it.',
);

/** The held-action notice as HTML for a browser form: the localized sentence plus links to the same page in the approved languages (path kept). */
export const holdActionHtml = (l: Lang, path: string, esc: (s: string) => string): string => {
  const to = (to: 'en' | 'ar') => path.replace(/^\/(fr|es)(?=\/|$)/, `/${to}`);
  return `<p class="hold-note" role="note" data-hold>${esc(HOLD_ACTION[l])} <a href="${esc(to('en'))}" hreflang="en" lang="en">English</a> · <a href="${esc(to('ar'))}" hreflang="ar" lang="ar" dir="rtl">العربية</a></p>`;
};
