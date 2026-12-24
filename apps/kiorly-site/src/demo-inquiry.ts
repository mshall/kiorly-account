/**
 * Short demo inquiry (Depth Master 07): a name, a phone number, the product and consent. It is NOT a registration: no facility name, no licence, no choice of mode.
 * The platform stores it with intent DEMO; it cannot start onboarding or publication until a person converts it. Mirrors apps/api/src/leads/lead-validation.ts.
 */
import { toLegacyLocale, type Lang } from './i18n/locales';
import type { L10n } from './config';
import { CONSENT_TEXT_VERSION } from './form-text';
import { normalisePhone } from './lead';
import { esc } from './html';
import { holdActionHtml, isHeldLocale } from './i18n/review';

import { t } from './i18n/t';
import { CTA_COPY, DEFAULT_CTA_MODE } from './cta-mode';
export const DEMO_TEXT = {
  title: CTA_COPY[DEFAULT_CTA_MODE].label, lead: t('اترك اسمك ورقمك ويتواصل معك فريقنا. لا تسجيل للمنشأة ولا مستندات في هذه الخطوة.', 'Leave your name and number and our team will contact you. No facility registration and no documents at this step.'),
  name: t('اسمك', 'Your name'), phone: t('رقم الهاتف', 'Phone number'), consent: t('أوافق على أن تتواصل معي كيورلي بخصوص هذا الطلب.', 'I agree that Kiorly contacts me about this request.'),
  send: t('أرسل الطلب', 'Send request'), sending: t('جار الإرسال...', 'Sending...'), done: t('تم استلام طلبك. رقمك المرجعي:', 'We received your request. Your reference:'), failed: t('تعذر الإرسال. حاول مرة أخرى.', 'We could not send it. Please try again.'),
  errName: t('أدخل اسمك', 'Enter your name'), errPhone: t('أدخل رقم هاتف صحيحا', 'Enter a valid phone number'), errConsent: t('يجب الموافقة للمتابعة', 'You must agree to continue'),
  product: t('المنتج', 'Product'), choose: t('اختر...', 'Choose...'), errType: t('اختر المنتج', 'Choose the product'),
  retry: t('أعد المحاولة', 'Try again'), already: t('استلمنا طلبك قبل قليل. رقمك المرجعي:', 'We already received your request a moment ago. Your reference:'),
  mock: t('نسخة تجريبية: لم يُرسل شيء.', 'Preview: nothing was sent.'),
};
/** The six products a demo can be requested for: the keys are the platform's provider types. */
export const DEMO_TYPES: Array<{ key: string; module: string; label: L10n }> = ([
  ['CLINIC', 'CLINIC', 'عيادة', 'Clinic'], ['DENTAL_PRACTICE', 'DENTAL', 'عيادة أسنان', 'Dental practice'],
  ['PHARMACY', 'PHARMACY', 'صيدلية', 'Pharmacy'], ['LAB', 'LAB', 'معمل', 'Laboratory'],
  ['RADIOLOGY_CENTRE', 'RADIOLOGY', 'مركز أشعة', 'Imaging centre'], ['NURSE', 'NURSE', 'تمريض ورعاية منزلية', 'Nursing and home care'],
] as const).map(([key, module, ar, en]) => ({ key, module, label: t(ar, en) }));
export interface DemoState { contactName: string; phone: string; consent: boolean; providerType: string; module?: string }
export type DemoErrors = Partial<Record<'contactName' | 'phone' | 'consent' | 'providerType', 'required' | 'invalid'>>;

export function validateDemo(s: DemoState, dialCode = '+20'): DemoErrors {
  const e: DemoErrors = {};
  const n = s.contactName.trim();
  if (!n || n.length > 100 || /[\u0000-\u001f\u007f<>]/.test(n)) e.contactName = 'required';
  if (!s.phone.trim() || s.phone.length > 30 || !normalisePhone(s.phone, dialCode)) e.phone = 'invalid';
  if (!s.consent) e.consent = 'required';
  if (!s.providerType) e.providerType = 'required';
  return e;
}
export function buildDemoPayload(s: DemoState, ctx: { env: string; now: Date; locale: Lang; dialCode?: string; website?: string }): Record<string, unknown> {
  const o: Record<string, unknown> = {
    source: 'kiorly-site', env: ctx.env, submittedAt: ctx.now.toISOString(), intent: 'DEMO', providerType: s.providerType, contactName: s.contactName.trim(),
    phone: normalisePhone(s.phone, ctx.dialCode ?? '+20'), locale: toLegacyLocale(ctx.locale), consent: { accepted: true, textVersion: CONSENT_TEXT_VERSION },
  };
  if (s.module) o.modules = [s.module];
  if (ctx.website) o.website = ctx.website;
  return o;
}

const RECENT = 'kiorly-callback-recent'; const RECENT_MS = 10 * 60_000;
function recent(fp: string): string | null { try { const j = JSON.parse(sessionStorage.getItem(RECENT) ?? 'null') as { fp?: string; ref?: string; at?: number } | null; return j && j.fp === fp && typeof j.at === 'number' && Date.now() - j.at < RECENT_MS ? j.ref ?? '' : null; } catch { return null; } }
function remember(fp: string, ref: string): void { try { sessionStorage.setItem(RECENT, JSON.stringify({ fp, ref, at: Date.now() })); } catch { /* private mode */ } }

export function mountDemoForm(root: HTMLElement, o: { lang: Lang; env: string; endpoint: string | null; providerType: string; module?: string; title?: string }): void {
  const l = o.lang; const x = <K extends keyof typeof DEMO_TEXT>(k: K) => DEMO_TEXT[k][l] as string;
  root.innerHTML = `<form novalidate data-demo-form><h2>${esc(o.title || x('title'))}</h2><p>${esc(x('lead'))}</p>
${o.providerType ? '' : `<div class="field"><label for="dm-type">${esc(x('product'))}</label><select id="dm-type" name="providerType"><option value="">${esc(x('choose'))}</option>${DEMO_TYPES.map((d) => `<option value="${d.key}">${esc(d.label[l])}</option>`).join('')}</select></div>`}
<div class="field"><label for="dm-name">${esc(x('name'))}</label><input id="dm-name" name="contactName" autocomplete="name" maxlength="100"></div>
<div class="field"><label for="dm-phone">${esc(x('phone'))}</label><input id="dm-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="30"></div>
<div class="field trap" aria-hidden="true"><label for="dm-web">Website</label><input id="dm-web" name="website" tabindex="-1" autocomplete="off"></div>
<div class="field check"><input id="dm-consent" name="consent" type="checkbox"><label for="dm-consent">${esc(x('consent'))}</label></div>
${isHeldLocale(l) ? holdActionHtml(l, typeof location === 'undefined' ? '/' : location.pathname, esc) : ''}<p class="err" role="alert" data-err hidden></p><button class="btn" type="submit"${isHeldLocale(l) ? ' disabled' : ''}>${esc(x('send'))}</button><p class="status" role="status" tabindex="-1" data-status></p></form>`;
  const form = root.querySelector<HTMLFormElement>('[data-demo-form]')!; const err = root.querySelector<HTMLElement>('[data-err]')!; const status = root.querySelector<HTMLElement>('[data-status]')!;
  let idem = ''; let busy = false;
  /** A failed send keeps its idempotency key, so a retry can never create a second request. */
  const fail = () => { status.textContent = `${x('failed')} `; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.textContent = x('retry'); b.addEventListener('click', () => form.requestSubmit()); status.append(b); };
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (busy || isHeldLocale(l)) return;
    const f = new FormData(form);
    const s: DemoState = { contactName: String(f.get('contactName') ?? ''), phone: String(f.get('phone') ?? ''), consent: f.get('consent') === 'on', providerType: o.providerType || String(f.get('providerType') ?? ''), module: o.module || DEMO_TYPES.find((d) => d.key === String(f.get('providerType') ?? ''))?.module };
    const e = validateDemo(s);
    if (Object.keys(e).length) { err.hidden = false; err.textContent = e.providerType ? x('errType') : e.contactName ? x('errName') : e.phone ? x('errPhone') : x('errConsent'); return; }
    err.hidden = true; busy = true; status.textContent = x('sending');
    const website = String(f.get('website') ?? '');
    if (website) { status.textContent = `${x('done')} KL-XXXXXXXX`; busy = false; return; } // a filled honeypot gets a fake success
    const fp = `${o.providerType || s.providerType}|${s.phone.replace(/\D/g, '')}`; const prev = recent(fp);
    if (prev) { status.textContent = `${x('already')} ${prev}`; busy = false; return; } // the same number and product within ten minutes is one request
    idem ||= (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
    try {
      if (!o.endpoint) { status.textContent = `${x('mock')} ${x('done')} KL-SAMPLE00`; return; }
      const r = await fetch(o.endpoint, { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': idem }, body: JSON.stringify(buildDemoPayload(s, { env: o.env, now: new Date(), locale: l })), credentials: 'omit', referrerPolicy: 'no-referrer' });
      const j = (await r.json().catch(() => ({}))) as { reference?: string };
      if (r.status === 201 || r.status === 200) { status.textContent = `${x('done')} ${j.reference ?? ''}`; remember(fp, j.reference ?? ''); form.reset(); idem = ''; } else fail();
    } catch { fail(); } finally { busy = false; }
  });
}
