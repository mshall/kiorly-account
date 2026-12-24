/**
 * The ONE place that decides what the primary call to action of the Business site says and where it goes (founder decision D-Y, 26 Dec 2026).
 *
 * Until the commercial, renewal, cancellation, tax and legal terms are published, the public page offers a reversible and accurate action: to register interest
 * or to ask for a quote. It never offers a trial, a free period, a discount or any other term that has not been approved and published. When the terms are
 * published the switch is one build setting (KIORLY_CTA_MODE), not a code change:
 *
 *   interest  (default) «Register your interest»: a name and a number, the team calls back. No price, trial or legal promise.
 *   quote               «Request a quote»: the same short form, worded as a quote request.
 *   trial               «Request a trial»: the previous wording. Use it only once the trial terms are approved and published.
 *
 * Every mode uses the same form and the same lead intent, so switching changes the words and the target only; nothing is sent differently.
 * The module-level defaults elsewhere (HERO.cta, DEMO_TEXT.title, GUIDED_UI.next) are the DEFAULT mode, so a surface that is not given the configured copy
 * still shows the accurate wording, never the trial wording.
 * No term (period, percentage, price) is held here: those come from the platform's commercial configuration, never from this file.
 */
import { t } from './i18n/t';
import type { L10n } from './i18n/locales';

export const CTA_MODES = ['interest', 'quote', 'trial'] as const;
export type CtaMode = (typeof CTA_MODES)[number];
export const DEFAULT_CTA_MODE: CtaMode = 'interest';

export interface CtaCopy {
  /** The primary button on the landing and the title of the short form it opens. */
  label: L10n<string>;
  /** The conversion button at the end of the guided sandbox. */
  guidedNext: L10n<string>;
  /** Where the primary button goes (an anchor on the same page: the short form). */
  target: string;
}

export const CTA_COPY: Record<CtaMode, CtaCopy> = {
  interest: { label: t('سجّل اهتمامك', 'Register your interest'), guidedNext: t('سجّل اهتمامك', 'Register your interest'), target: '#demo-request' },
  quote: { label: t('اطلب عرض سعر', 'Request a quote'), guidedNext: t('اطلب عرض سعر', 'Request a quote'), target: '#demo-request' },
  trial: { label: t('اطلب تجربة', 'Request a trial'), guidedNext: t('اطلب تجربة كاملة', 'Request a full trial'), target: '#demo-request' },
};

export const isCtaMode = (v: unknown): v is CtaMode => (CTA_MODES as readonly unknown[]).includes(v);

/** Reads the build setting. Unset gives the default; an unknown value is refused (a typo must not silently pick a mode). */
export function resolveCtaMode(raw: string | undefined): CtaMode {
  const v = raw?.trim().toLowerCase();
  if (!v) return DEFAULT_CTA_MODE;
  if (!isCtaMode(v)) throw new Error(`KIORLY_CTA_MODE must be one of ${CTA_MODES.join(', ')}, got "${raw}"`);
  return v;
}

export const ctaFor = (mode: CtaMode): CtaCopy => CTA_COPY[mode];
