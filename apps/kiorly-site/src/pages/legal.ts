/**
 * Trust and policy pages of the Kiorly for Business site: privacy, terms, support, complaints, refunds, data access and status.
 *
 * Honest structure only. None of these pages carries legal text that counsel has not approved, a service time, a response time, a certification or a number.
 * Each one says plainly what is true today (what the site does and does not do), who to ask, and how. A policy that is not published yet says "not published
 * yet" in the page itself, so no link in the footer or the join form leads to nothing. When approved wording exists it replaces the `status` paragraph of the
 * page, and nothing else here has to change.
 */
import type { Lang, L10n } from '../config';
import { esc } from '../html';

const t = <T = string>(ar: T, en: T): L10n<T> => ({ ar, en });
export interface LegalPage { slug: string; name: L10n; title: L10n; lead: L10n; /** what is true today */ facts: L10n<string[]>; /** the state of the formal document */ status: L10n; }

const NOT_YET = t('النص الرسمي الكامل لم يُنشر بعد. لا نعرض هنا صياغة لم تُعتمد، وننشره في هذه الصفحة عند اعتماده.', 'The full official text is not published yet. We show no wording that has not been approved, and we will publish it on this page once it is.');

export const LEGAL: LegalPage[] = [
  { slug: 'privacy', name: t('الخصوصية', 'Privacy'), title: t('الخصوصية وبياناتك', 'Privacy and your details'), lead: t('ما نفعله ببيانات طلبك الآن، بلا صياغة قانونية لم تُعتمد.', 'What we do with your request details today, without legal wording that has not been approved.'),
    facts: t(['ما تكتبه في نموذج الانضمام يصل إلى فريق كيورلي ليتواصل معك بشأن طلبك.', 'بيانات التواصل وأرقام التراخيص تُحفظ مشفرة، ولا نتحقق من أرقام التراخيص لدى أي جهة.', 'لا نطلب كلمات مرور ولا بيانات بطاقات ولا سجلات مرضى في هذا الموقع.', 'تستطيع أن تطلب الاطلاع على بيانات طلبك أو تصحيحها أو حذفها من صفحة طلب الاطلاع على البيانات.'],
      ['What you type in the join form reaches the Kiorly team so they can contact you about your request.', 'Contact details and licence numbers are stored encrypted, and we do not check licence numbers with any authority.', 'This site asks for no passwords, no card details and no patient records.', 'You can ask to see, correct or delete your request details from the data access page.']),
    status: t('سياسة الخصوصية الكاملة: ' + NOT_YET.ar, 'The full privacy policy: ' + NOT_YET.en) },
  { slug: 'terms', name: t('الشروط', 'Terms'), title: t('شروط الاستخدام', 'Terms of use'), lead: t('ما الذي يعنيه استخدام هذا الموقع اليوم.', 'What using this site means today.'),
    facts: t(['نموذج الانضمام طلب تواصل فقط. لا ينشئ حسابا ولا عقدا ولا التزاما ماليا.', 'لا نفعّل أي خدمة قبل أن تراجع الشروط والأسعار وتوافق عليها.', 'الربط بسوق كيورلي له شروطه الخاصة، وتُعرض عليك قبل تفعيله.'],
      ['The join form is a request to be contacted only. It creates no account, no contract and no financial commitment.', 'We switch no service on before you have reviewed and accepted the terms and prices.', 'Connecting to the Kiorly marketplace has its own terms, shown to you before it is switched on.']),
    status: t('شروط الاستخدام الكاملة: ' + NOT_YET.ar, 'The full terms of use: ' + NOT_YET.en) },
  { slug: 'support', name: t('الدعم', 'Support'), title: t('الدعم والمساعدة', 'Support and help'), lead: t('كيف تصل إلى فريق كيورلي إن احتجت مساعدة.', 'How to reach the Kiorly team when you need help.'),
    facts: t([
      'اطلب المساعدة من صفحة التواصل، واذكر رقمك المرجعي إن كان لديك طلب انضمام (يبدأ بـ KL) أو وصف المشكلة.',
      'بعد الإرسال يصلك رقم تذكرة للمتابعة؛ المالك التشغيلي الافتراضي لطلبات الموقع هو فريق المبيعات والدعم في كيورلي للأعمال.',
      'إن كانت المشكلة إغلاقا للسوق أو عدم توفر حجوزات، فهذا قرار توفر وليس انقطاعا — راجع صفحة حالة الخدمة.',
      'الأسئلة الشائعة في الصفحة الرئيسية تجيب عن أكثر ما يُسأل عنه.',
      'ساعات الدعم الرسمية ومدة الرد المستهدفة لم تعتمد بعد من المالك التشغيلي؛ لذلك نكتب «غير معلنة» ولا نخترع أرقاما.',
    ], [
      'Ask for help from the contact page, and give your reference number if you have a join request (it starts with KL) or describe the problem.',
      'After you send, you get a ticket reference to follow up; the default operational owner for site requests is the Kiorly for Business sales and support team.',
      'If the issue is a closed market or unavailable booking, that is an availability decision, not an outage — see the service status page.',
      'The questions on the home page answer what is asked most.',
      'Official support hours and target response times are not yet approved by the operational owner; we therefore write “unannounced” and invent no figures.',
    ]),
    status: t('سياسة الدعم المكتوبة لم تُنشر بعد. ساعات الرد والتصعيد يعلنها مالك العمليات عند اعتمادها.', 'A written support policy is not published yet. Response hours and escalation are announced by the operations owner once adopted.') },
  { slug: 'complaints', name: t('الشكاوى', 'Complaints'), title: t('تقديم شكوى', 'Make a complaint'), lead: t('إن لم تكن راضيا عن خدمة أو رد، أخبرنا.', 'If you are not satisfied with a service or a reply, tell us.'),
    facts: t(['اكتب لنا من صفحة التواصل، واذكر ما حدث والرقم المرجعي لطلبك إن وجد.', 'يقرأ فريق كيورلي الشكوى ويرد عليك بالوسيلة التي تختارها.', 'مدة معالجة الشكاوى لم تُحدد بعد ولن نعد بمدة قبل تحديدها.'],
      ['Write to us from the contact page and say what happened, with your request reference number if you have one.', 'The Kiorly team reads the complaint and replies by the channel you choose.', 'The time to handle complaints is not set yet and we will not promise one before it is.']),
    status: t('إجراء الشكاوى المكتوب لم يُنشر بعد.', 'A written complaints procedure is not published yet.') },
  { slug: 'refunds', name: t('الاسترداد', 'Refunds'), title: t('الاسترداد والمدفوعات', 'Refunds and payments'), lead: t('ما الذي يُدفع عبر هذا الموقع.', 'What is paid through this site.'),
    facts: t(['لا يُحصَّل أي مبلغ عبر هذا الموقع.', 'الأسعار المنشورة في قسم الباقات للاطلاع، وأي رسوم أو ضرائب أو عمولة تُذكر لك في عرض السعر قبل أي التزام.', 'سياسة الاسترداد تُنشر مع الشروط وقبل أي دفع.'],
      ['No money is collected through this site.', 'Published prices in the plans section are for information, and any fees, taxes or commission are stated in the quote before any commitment.', 'The refund policy is published with the terms and before any payment.']),
    status: t('سياسة الاسترداد الكاملة: ' + NOT_YET.ar, 'The full refund policy: ' + NOT_YET.en) },
  { slug: 'data-access', name: t('طلب الاطلاع على البيانات', 'Data access'), title: t('الاطلاع على بياناتك وتصحيحها وحذفها', 'See, correct or delete your details'), lead: t('كيف تطلب ما نحتفظ به عن طلبك.', 'How to ask for what we keep about your request.'),
    facts: t(['اطلب من صفحة التواصل، واذكر الرقم المرجعي لطلبك (يبدأ بـ KL) وطريقة التواصل التي سجلتها.', 'اكتب ما تريده بالضبط: الاطلاع أو التصحيح أو الحذف.', 'مدة تنفيذ هذه الطلبات لم تُحدد بعد.'],
      ['Ask from the contact page, with your request reference number (it starts with KL) and the contact details you registered.', 'Say exactly what you want: to see, correct or delete.', 'The time to complete these requests is not set yet.']),
    status: t('إجراء طلبات البيانات المكتوب لم يُنشر بعد.', 'A written data request procedure is not published yet.') },
  { slug: 'status', name: t('حالة الخدمة', 'Service status'), title: t('حالة الخدمة', 'Service status'), lead: t('ماذا يمكنك أن تعرف عن توفر الخدمة اليوم.', 'What you can know about availability today.'),
    facts: t([
      'نفرّق بين إغلاق السوق (قرار توفر) وانقطاع تقني (عطل). إغلاق الحجوزات في مصر حاليا قرار توفر معلن، وليس بالضرورة انقطاعا.',
      'لا نعرض نسبة توفر أو زمن استجابة لم نقسها في نافذة معلنة. إن لم توجد قراءة حديثة نكتب «غير معروف».',
      'مكونات نتابعها عند توفر القياس: الهوية، الحجوزات، المدفوعات، الإشعارات، خدمات الأعمال، نتائج التحاليل/الأشعة. حالتها العامة اليوم: غير معروف (لا لوحة عامة محدّثة).',
      'سجل الحوادث والصيانة العامة لم يُنشر بعد؛ إن واجهت عطلا تواصل معنا برقم تذكرة.',
      'إن لم يعمل الموقع أو النموذج لديك، تواصل معنا وسنراجع المشكلة.',
    ], [
      'We separate market closure (an availability decision) from a technical outage. Booking being closed in Egypt today is a published availability decision, not necessarily an outage.',
      'We show no uptime percentage or response time we have not measured in a published window. Where there is no fresh reading we write “unknown”.',
      'Components we will track when measurement exists: identity, bookings, payments, notifications, business services, lab/imaging results. Public status today: unknown (no live public board).',
      'A public incident and maintenance history is not published yet; if you hit a fault, contact us with a ticket reference.',
      'If the site or the form does not work for you, contact us and we will look into it.',
    ]),
    status: t('لوحة الحالة العامة الآلية لم تُفعّل بعد. المالك: عمليات المنصة. لا اختراع لأرقام توفر.', 'An automated public status board is not enabled yet. Owner: platform operations. No invented availability figures.') },
];

/** Named owners for pages still waiting on approved formal text (do not invent legal wording). Public copy must avoid internal markers banned by T15. */
export const LEGAL_OWNERS: Record<string, L10n> = {
  privacy: t('خصوصية المنتج — النص الرسمي يُنشر هنا بعد اعتماده', 'Product privacy — the formal text will appear here once adopted'),
  terms: t('الشؤون التعاقدية — النص الرسمي يُنشر هنا بعد اعتماده', 'Contractual affairs — the formal text will appear here once adopted'),
  support: t('عمليات كيورلي للأعمال — ساعات الرد والتصعيد', 'Kiorly for Business operations — hours, response and escalation'),
  complaints: t('عمليات كيورلي للأعمال — إجراء الشكاوى', 'Kiorly for Business operations — complaints procedure'),
  refunds: t('المالية — قبل أي تحصيل حقيقي', 'Finance — before any real collection'),
  'data-access': t('خصوصية المنتج — طلبات الاطلاع والتصحيح والحذف', 'Product privacy — access, correction and deletion requests'),
  status: t('عمليات المنصة — قياس المكونات وسجل الحوادث', 'Platform operations — component measurement and incident history'),
};

export const LEGAL_L = {
  contact: t('تواصل معنا', 'Contact us'), also: t('صفحات أخرى', 'Other pages'), facts: t('ما نفعله اليوم', 'What is true today'), state: t('الصياغة الرسمية', 'The official text'),
  owner: t('المالك حتى الاعتماد', 'Owner until approval'),
  consentLink: t('اعرف كيف نستخدم بياناتك', 'See how we use your details'),
};

export const legalPaths = (): string[] => LEGAL.map((p) => `${p.slug}/`);
/** The body of one holding page: heading, what is true, the state of the official text, and one primary action (contact). */
export function legalBody(l: Lang, p: LegalPage, email: string | null): string {
  const others = LEGAL.filter((x) => x.slug !== p.slug).map((x) => `<li><a href="/${l}/${x.slug}/">${esc(x.name[l])}</a></li>`).join('');
  const owner = LEGAL_OWNERS[p.slug];
  return `<section class="hero small pd-hero" id="top" aria-labelledby="hero-h"><div class="wrap"><h1 id="hero-h">${esc(p.title[l])}</h1><p class="lead">${esc(p.lead[l])}</p></div></section>`
    + `<section class="sec" aria-labelledby="legal-facts"><div class="wrap narrow"><h2 id="legal-facts">${esc(LEGAL_L.facts[l])}</h2><ul class="ticks">${p.facts[l].map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`
    + `<h2>${esc(LEGAL_L.state[l])}</h2><div class="note-box" data-legal-status><p>${esc(p.status[l])}</p>${owner ? `<p data-legal-owner><strong>${esc(LEGAL_L.owner[l])}:</strong> ${esc(owner[l])}</p>` : ''}</div>`
    + `<p class="legal-cta"><a class="btn big" href="/${l}/contact/">${esc(LEGAL_L.contact[l])}</a>${email ? ` <a href="mailto:${esc(email)}" dir="ltr">${esc(email)}</a>` : ''}</p>`
    + `<nav aria-label="${esc(LEGAL_L.also[l])}"><h2>${esc(LEGAL_L.also[l])}</h2><ul class="chips">${others}</ul></nav></div></section>`;
}
