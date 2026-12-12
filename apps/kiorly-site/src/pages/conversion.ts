/** Pricing, registration, demo request, contact and the demo library: a heading above the site's own live plans and lead form. */
import type { Lang, L10n } from '../config';
import { esc } from '../html';
import { MODULES } from '../content';
import { PRODUCTS } from './products';

const t = (ar: string, en: string): L10n => ({ ar, en });
export const CONVERSION: { slug: string; name: L10n; title: L10n; lead: L10n }[] = [
  { slug: 'pricing', name: t('الأسعار', 'Pricing'), title: t('أسعار كيورلي للأعمال', 'Kiorly for Business pricing'), lead: t('الباقات والأسعار تأتي من المنصة مباشرة. ما لم يعلن سعره يظهر كذلك.', 'Plans and prices come straight from the platform. What has no announced price says so.') },
  { slug: 'join', name: t('سجّل نشاطك', 'Register a business'), title: t('سجّل نشاطك في كيورلي', 'Register your business with Kiorly'), lead: t('أخبرنا عن نشاطك. إن كان لك حساب كيورلي نربط النشاط الجديد به بعد التحقق.', 'Tell us about your business. If you already have a Kiorly account, the new business is linked to it after verification.') },
  { slug: 'request-demo', name: t('اطلب عرضا', 'Request a demo'), title: t('اطلب عرضا توضيحيا', 'Request a demonstration'), lead: t('اترك بياناتك ويتواصل معك فريقنا.', 'Leave your details and our team will contact you.') },
  { slug: 'contact', name: t('تواصل معنا', 'Contact'), title: t('تواصل مع فريق كيورلي', 'Contact the Kiorly team'), lead: t('للمبيعات والمؤسسات وشركاء المستشفيات والسياحة العلاجية.', 'For sales, enterprise, hospital partners and medical travel companies.') },
  { slug: 'migration', name: t('نقل البيانات', 'Data migration'), title: t('نقل بياناتك إلى كيورلي', 'Moving your data to Kiorly'), lead: t('ما نستورده اليوم، وكيف نجرّب النقل قبل أن يلمس بياناتك، وكيف تتراجع.', 'What we import today, how we rehearse the move before it touches your data, and how you go back.') },
  { slug: 'try', name: t('جرّب في دقيقة', 'Try in a minute'), title: t('جرّب يوما واحدا في دقيقة', 'Try one working day in a minute'), lead: t('معاينة محاكاة لعيادة وأسنان وتمريض على بيانات وهمية. لا يُرسل شيء.', 'A simulated preview of clinic, dental and nursing work on fictitious data. Nothing is sent.') },
  { slug: 'demos', name: t('العروض التجريبية', 'Product demos'), title: t('جرّب لوحات العمل', 'Try the dashboards'), lead: t('لوحات ببيانات تجريبية لكل منتج. لا تنشئ أي سجل.', 'Dashboards with demo data for each product. Nothing you do creates a record.') },
];

const MORE: [string, L10n][] = [
  ['hospitals', t('شريك المستشفى', 'Hospital partner')], ['surgical-partners', t('الرعاية الجراحية', 'Surgical care')], ['professionals', t('الممارس الصحي', 'Professional home')],
  ['business-owners', t('مساحة صاحب النشاط', 'Organisation home')], ['action-center', t('مركز الإجراءات', 'Action Center')], ['digital-twin', t('التوأم الرقمي', 'Digital Twin')],
  ['ai', t('مساعد كيورلي', 'Assistant')], ['identity', t('الهوية الموحدة', 'Unified identity')], ['download', t('تطبيق الأعمال', 'Business app')],
];

export function conversionHero(l: Lang, slug: string): string {
  const p = CONVERSION.find((x) => x.slug === slug)!;
  const demos = slug === 'demos' ? `<ul class="chips">${PRODUCTS.map((x) => `<li><a href="/${l}/${x.slug}/#dashboard">${esc(MODULES[x.id][l].name)}</a></li>`).join('')}<li><a href="/${l}/medical-tourism/#dashboard">${esc(l === 'ar' ? 'شركة السفر العلاجي' : 'Medical travel agency')}</a></li><li><a href="/${l}/financial-intelligence/#dashboard">${esc(l === 'ar' ? 'الذكاء المالي' : 'Financial Intelligence')}</a></li>${MORE.map(([slug, name]) => `<li><a href="/${l}/${slug}/">${esc(name[l])}</a></li>`).join('')}</ul>` : '';
  return `<section class="hero small pd-hero" id="top" aria-labelledby="hero-h"><div class="wrap"><h1 id="hero-h">${esc(p.title[l])}</h1><p class="lead">${esc(p.lead[l])}</p>${demos}</div></section>`;
}
