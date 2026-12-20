/**
 * Real product screens and the "after you join" block. The screens are captures of Kiorly Clinic running on a local database filled with the fictional demo
 * clinic (assets/shots/, 1280x800); no real person or patient appears. The application link is shown only when the platform says the applicant portal is on.
 */
import { LANGS, type Lang, type SiteConfig } from './config';
import { localize, t } from './i18n/t';
import { esc, sectionHead } from './html';

type Shot = { file: string; alt: string; caption: string };
const SHOT_TEXT = localize<Omit<Shot, 'file'>[]>({
  ar: [
    { alt: 'لوحة التحكم في كيورلي كلينيك بأعداد اليوم: المواعيد والوصول والانتظار والمعاينة', caption: 'يومك في نظرة' },
    { alt: 'لوحة الاستقبال في كيورلي كلينيك: قائمة الانتظار والمرضى في غرف الفحص والغرف الفارغة', caption: 'لوحة الاستقبال' },
  ],
  en: [
    { alt: 'Kiorly Clinic dashboard with the counts of today: appointments, checked in, waiting and seen', caption: 'The day at a glance' },
    { alt: 'Kiorly Clinic front desk board with the waiting queue, patients in exam rooms and free rooms', caption: 'The front desk board' },
    { alt: 'Kiorly Clinic appointment list with branch, status and booking source', caption: 'Appointments and where they were booked' },
  ],
});
/** The captures are of the English interface (no French or Spanish capture exists); only the alternative text and the caption are in the page language. */
const SHOT_FILES: Record<Lang, string[]> = { ar: ['clinic-today-ar', 'clinic-board-ar'], en: ['clinic-today-en', 'clinic-board-en', 'clinic-appointments-en'], fr: ['clinic-today-en', 'clinic-board-en', 'clinic-appointments-en'], es: ['clinic-today-en', 'clinic-board-en', 'clinic-appointments-en'] };
export const SHOTS: Record<Lang, readonly Shot[]> = Object.fromEntries(LANGS.map((l) => [l, SHOT_FILES[l].map((file, i) => ({ file, ...SHOT_TEXT[l][i]! }))])) as unknown as Record<Lang, readonly Shot[]>;
export const SCREENS = {
  eyebrow: t('من المنتج', 'From the product'),
  title: t('شاشات حقيقية من كيورلي كلينيك', 'Real screens from Kiorly Clinic'),
  lead: t('مأخوذة من المنتج نفسه ببيانات عيادة تجريبية خيالية. لا يظهر فيها أي مريض حقيقي.', 'Taken from the product itself, filled with a fictional demo clinic. No real patient appears.'),
} as const;
/**
 * ONE enrollment availability model (R13). The block is always in exactly one of two states and every sentence belongs to a state, so "you can complete it online" and
 * "online is not open yet" can never be on screen together. `closed` is the server-rendered default and the fallback for any flag failure; the platform's public flag
 * (APPLY_FLAG) switches the block to `open` in the browser.
 */
export type EnrollmentState = 'closed' | 'open';
export const APPLY = {
  title: t('بعد إرسال طلبك', 'After you send your request'),
  states: {
    closed: {
      status: t('الاستكمال عبر الإنترنت: لم يُفتح بعد', 'Completing online: not open yet'),
      lead: t('بعد إرسال طلبك يراجعه فريقنا ويتواصل معك لاستكمال الانضمام. المسودة المحفوظة ورفع المستندات ومتابعة حالة المراجعة عبر الإنترنت لم تُفتح بعد.', 'After you send your request, our team reviews it and contacts you to finish joining. A saved draft, document upload and review tracking online are not open yet.'),
    },
    open: {
      status: t('الاستكمال عبر الإنترنت: مفتوح', 'Completing online: open'),
      lead: t('يمكنك استكمال طلب الانضمام بنفسك: يُحفظ كمسودة وأنت تكتبه، وترفع المستندات المطلوبة، وتتابع حالة المراجعة.', 'You can complete your application yourself: it is saved as a draft while you write it, you upload the documents asked for, and you follow the review.'),
      action: t('استكمل طلبك', 'Complete your application'),
    },
  },
} as const;
/** Staged alias (V5 brand): the site asks for the Kiorly key and still honours the legacy key until the platform serves the new one. */
export const APPLY_FLAG = 'kiorly.provider_applicant_portal';
export const APPLY_FLAG_LEGACY = 'kiorly.provider_applicant_portal';

export function screens(l: Lang): string {
  const items = SHOTS[l].map((s) => `<li class="shot reveal"><figure><a href="/assets/shots/${s.file}.webp"><img src="/assets/shots/${s.file}.webp" width="1280" height="800" loading="lazy" decoding="async" alt="${esc(s.alt)}"></a><figcaption>${esc(s.caption)}</figcaption></figure></li>`).join('');
  return `<section class="sec alt" id="screens" aria-labelledby="screens-h"><div class="wrap">${sectionHead('screens', SCREENS.eyebrow[l], SCREENS.title[l], SCREENS.lead[l])}<ul class="shots">${items}</ul></div></section>`;
}

/** The flags address is the platform's public one, next to the plans it already reads. Without a plans endpoint the block states that the portal is not open. */
export function applyBlock(cfg: SiteConfig, l: Lang): string {
  const flags = cfg.plansEndpoint ? new URL('flags/effective?market=EG', cfg.plansEndpoint).href.replace('/public/flags', '/flags') : '';
  const data = flags ? ` data-apply-flags="${esc(flags)}" data-apply-flag="${APPLY_FLAG}" data-apply-flag-legacy="${APPLY_FLAG_LEGACY}"` : '';
  const c = APPLY.states.closed, o = APPLY.states.open;
  return `<div class="note-box apply-next reveal" data-enrollment="closed"${data}><h3>${esc(APPLY.title[l])}</h3><div data-apply-closed><p class="apply-status"><strong>${esc(c.status[l])}</strong></p><p>${esc(c.lead[l])}</p></div><div data-apply-open hidden><p class="apply-status"><strong>${esc(o.status[l])}</strong></p><p>${esc(o.lead[l])}</p><p><a class="btn" href="${cfg.homeUrl}/${l}/apply">${esc(o.action[l])}</a></p></div></div>`;
}
