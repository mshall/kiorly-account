/**
 * Copy for the redesigned sections of the Kiorly page (1 Dec 2026): the hero journey, the five verticals, how joining works, who it is for, the shared platform.
 * Same rules as content.ts: describes what the products do, no price, certification, customer number, uptime or legal-validity claim. Electronic prescriptions are
 * only ever described as an operational draft that is under legal review. Arabic is functional DRAFT wording that still needs a native review.
 */
import type { L10n } from './config';

import { t } from './i18n/t';

/** Order of the six verticals on the page. The staff app and hospitals and chains stay in the detail section below. */
export const VERTICALS = ['clinic', 'dental', 'pharmacy', 'lab', 'radiology', 'nurse'] as const;
export type VerticalId = (typeof VERTICALS)[number];

export const VERTICALS_COPY = {
  title: t('ستة منتجات لكل حلقات الرعاية', 'Six products for every link in care'),
  lead: t('كل منتج يعمل وحده، وتجمعها جميعا بحساب كيورلي واحد وهوية واحدة. اختر ما يناسب عملك اليوم وأضف غيره لاحقا.', 'Each product works on its own, and they share one Kiorly account and one identity. Start with what your work needs today and add more later.'),
  explore: t('التفاصيل', 'See details'),
  statusLabel: t('الحالة', 'Status'),
  available: t('متاح', 'Available'),
  beta: t('تجريبي (Beta)', 'Beta (pilot)'),
  betaNote: t('نجري التجربة مع عدد محدود من مقدمي الخدمة. السعر لم يحدد بعد.', 'Running as a pilot with a small number of providers. Price not set yet.'),
  items: t({
    clinic: { who: 'للعيادات', line: 'المواعيد وملفات المرضى والفواتير والفريق في مكان واحد.', pts: ['جدول الأطباء والغرف مع تذكير المرضى', 'ملف لكل مريض بصلاحيات حسب الدور', 'طلبات التحاليل وإحالات الأشعة من داخل الزيارة'] },
    pharmacy: { who: 'للصيدليات', line: 'طلبات المرضى والمخزون والصرف والتوصيل بلا ورق.', pts: ['طابور طلبات واضح من الجديد إلى المصروف', 'كتالوج وأسعار ومخزون تحدّثها بنفسك', 'صرف جزئي ورد جزئي مسجلان بوضوح'] },
    lab: { who: 'للمعامل', line: 'حجوزات التحاليل وسحب العينات ونشر النتائج بإشراف المريض.', pts: ['من الطلب إلى العينة إلى النتيجة', 'مراجعة النتائج قبل نشرها للمريض', 'يستقبل طلبات الأطباء من كيورلي كلينيك'] },
    radiology: { who: 'لمراكز الأشعة', line: 'إحالات الأشعة وجدولة الفحوصات والتقارير لمركزك.', pts: ['استقبال إحالات الأطباء بموافقة المريض', 'جدولة حسب الجهاز والغرفة والسعة', 'تتبع الفحص من الحجز حتى التقرير النهائي'] },
    nurse: { who: 'للتمريض والرعاية المنزلية', line: 'زيارات منزلية منظمة بنطاق ممارسة واضح لكل مهنة.', pts: ['زيارات بخط سير وتسجيل وصول', 'سجل زيارة ومتابعة لكل مريض', 'للممرض المستقل أو للوكالة'] },
    dental: { who: 'لعيادات الأسنان', line: 'مخطط الأسنان وخطط العلاج ومعمل الأسنان والتعقيم.', pts: ['مخطط الأسنان ومخطط اللثة', 'خطط علاج بمراحل وبنود واضحة', 'طلبات معمل الأسنان وسجلات التعقيم'] },
  }, {
    clinic: { who: 'For clinics', line: 'Appointments, patient records, billing and your team in one place.', pts: ['Doctor and room schedule with patient reminders', 'A file per patient, with access by role', 'Lab orders and imaging referrals from inside the visit'] },
    pharmacy: { who: 'For pharmacies', line: 'Patient orders, stock, dispensing and delivery without paper.', pts: ['A clear order queue from new to dispensed', 'A catalogue, prices and stock you keep up to date', 'Partial dispensing and refunds recorded clearly'] },
    lab: { who: 'For laboratories', line: 'Test bookings, sample collection and results published under the patient\'s control.', pts: ['From order to sample to result', 'Results reviewed before they reach the patient', 'Receives orders from doctors in Kiorly Clinic'] },
    radiology: { who: 'For imaging centres', line: 'Imaging referrals, exam scheduling and reports for your centre.', pts: ['Referrals from doctors, with patient consent', 'Scheduling by modality, room and capacity', 'Track an exam from booking to the final report'] },
    nurse: { who: 'For nurses and home care', line: 'Organised home visits, with a clear scope of practice for each profession.', pts: ['Visits with a route and arrival check-in', 'A visit and follow-up record for each patient', 'For a solo nurse or an agency'] },
    dental: { who: 'For dental practices', line: 'Odontogram, treatment plans, dental lab work and sterilization records.', pts: ['Odontogram and periodontal chart', 'Treatment plans in phases with clear items', 'Dental lab work orders and sterilization logs'] },
  }),
};

/** The hero panel: one illustrative patient thread across the products. */
export const FEED = {
  title: t('مريض واحد، رحلة واحدة', 'One patient, one thread'),
  sub: t('مثال توضيحي، دون بيانات حقيقية', 'Illustrative example, no real data'),
  foot: t('كل انتقال بين المنتجات يتم بموافقة المريض', 'Every hand-off between products follows the patient\'s consent'),
  rows: t([
    { id: 'clinic', name: 'كيورلي كلينيك', text: 'زيارة مسجلة وطلب تحليل' },
    { id: 'lab', name: 'كيورلي لاب', text: 'العينة والنتيجة بعد المراجعة' },
    { id: 'radiology', name: 'كيورلي راديولوجي', text: 'إحالة أشعة جاهزة للجدولة' },
    { id: 'dental', name: 'كيورلي للأسنان', text: 'خطة علاج بمراحل' },
    { id: 'pharmacy', name: 'كيورلي فارماسي', text: 'طلب صيدلية قيد التجهيز' },
  ], [
    { id: 'clinic', name: 'Kiorly Clinic', text: 'Visit recorded, lab test ordered' },
    { id: 'lab', name: 'Kiorly Lab', text: 'Sample and a reviewed result' },
    { id: 'radiology', name: 'Kiorly Radiology', text: 'Imaging referral ready to schedule' },
    { id: 'dental', name: 'Kiorly Dental', text: 'Treatment plan in phases' },
    { id: 'pharmacy', name: 'Kiorly Pharmacy', text: 'Pharmacy order being prepared' },
  ]),
};


export const HOW = {
  title: t('من الطلب إلى يوم عمل كامل', 'From request to a full working day'),
  lead: t('انضمامك خطوة بخطوة، وأنت من يقرر الإيقاع.', 'Joining is step by step, and you set the pace.'),
  steps: t([
    { t: 'عرّفنا بعملك', x: 'نموذج قصير: من أنت وأي منتجات تريد وهل تريد نظام إدارة المنشأة فقط أم مع استقبال حجوزات كيورلي. تحصل على رقم مرجعي.' },
    { t: 'نراجع طلبك', x: 'يراجع فريقنا طلبك ويتواصل معك بالوسيلة التي اخترتها. لا نتحقق من التراخيص تلقائيا.' },
    { t: 'نجهز مساحة عملك', x: 'فريقك وأدواره والمنتجات التي اخترتها، بالعربية أو الإنجليزية، خطوة بخطوة.' },
    { t: 'تدير يومك', x: 'المواعيد والملفات والطلبات والنتائج والفواتير في مكان واحد، على المتصفح وعلى تطبيق كيورلي.' },
    { t: 'اربط بسوق كيورلي إن أردت', x: 'الربط اختياري ويمر بمراجعة: يجدك المرضى ويحجزون على مواعيدك الحية. ويمكنك البقاء بنظام إدارة المنشأة فقط.' },
  ], [
    { t: 'Tell us about your work', x: 'A short form: who you are, which products you want, and whether you run alone or connected to the Kiorly marketplace. You get a reference number.' },
    { t: 'We review your request', x: 'Our team reviews it and contacts you through the channel you chose. We do not verify licences automatically.' },
    { t: 'We set up your workspace', x: 'Your team, their roles and the products you picked, in Arabic or English, step by step.' },
    { t: 'Run your day', x: 'Appointments, records, orders, results and invoices in one place, in the browser and in the Kiorly app.' },
    { t: 'Connect to the Kiorly marketplace if you want', x: 'Connecting is optional and goes through a review: patients find you and book your live slots. You can stay standalone.' },
  ]),
  stepLabel: t('الخطوة', 'Step'),
};

export const AUDIENCE = {
  title: t('لمن صُمم؟', 'Who it is for'),
  lead: t('كل دور يرى ما يخصه، من الاستقبال إلى المريض.', 'Everyone sees what concerns them, from the front desk to the patient.'),
  items: t([
    { id: 'clinic', t: 'للعيادات', pts: ['جدول ومواعيد وتذكيرات', 'ملفات مرضى بصلاحيات حسب الدور', 'فواتير ومدفوعات'], cta: 'كيورلي كلينيك' },
    { id: 'pharmacy', t: 'للصيدليات', pts: ['طابور طلبات ومخزون', 'مراجعة الوصفة قبل الصرف', 'توصيل وتسليم'], cta: 'كيورلي فارماسي' },
    { id: 'lab', t: 'للمعامل', pts: ['حجز التحاليل وسحب العينات', 'مراجعة النتائج ونشرها', 'طلبات الأطباء'], cta: 'كيورلي لاب' },
    { id: 'radiology', t: 'لمراكز الأشعة', pts: ['إحالات الأطباء', 'جدولة الأجهزة والغرف', 'تقارير موقعة ومشاركة بموافقة'], cta: 'كيورلي راديولوجي' },
    { id: 'dental', t: 'لعيادات الأسنان', pts: ['مخطط الأسنان واللثة', 'خطط علاج بمراحل', 'معمل الأسنان والتعقيم'], cta: 'كيورلي للأسنان' },
    { id: 'patient', t: 'للمرضى', pts: ['ابحث عن مقدمي رعاية موثقين واحجز', 'هوية واحدة بتحقق الهاتف', 'أنت من يقرر ما يُشارَك من سجلاتك'], cta: '' },
  ], [
    { id: 'clinic', t: 'Clinics', pts: ['Schedule, bookings and reminders', 'Patient files with access by role', 'Invoices and payments'], cta: 'Kiorly Clinic' },
    { id: 'pharmacy', t: 'Pharmacies', pts: ['Order queue and stock', 'Prescription check before dispensing', 'Delivery and hand-over'], cta: 'Kiorly Pharmacy' },
    { id: 'lab', t: 'Laboratories', pts: ['Test booking and sample collection', 'Result review and release', 'Orders from doctors'], cta: 'Kiorly Lab' },
    { id: 'radiology', t: 'Imaging centres', pts: ['Referrals from doctors', 'Scheduling of machines and rooms', 'Signed reports, shared with consent'], cta: 'Kiorly Radiology' },
    { id: 'dental', t: 'Dental practices', pts: ['Odontogram and periodontal chart', 'Treatment plans in phases', 'Dental lab and sterilization'], cta: 'Kiorly Dental' },
    { id: 'patient', t: 'Patients', pts: ['Find verified providers and book', 'One identity with phone verification', 'You decide what is shared from your records'], cta: '' },
  ]),
  patientTag: t('عبر سوق كيورلي', 'Through the marketplace'),
};

export const PLATFORM = {
  title: t('طبقة مشتركة تربط كل شيء', 'One shared layer that ties it together'),
  lead: t('هذه خدمات السوق التي تعمل مع كيورلي حين تختار الربط.', 'These marketplace services work alongside Kiorly when you choose to connect.'),
  items: t([
    { k: 'passport', t: 'حساب كيورلي', x: 'تسجيل دخول واحد لفريقك ولمرضاك بتحقق الهاتف ومفاتيح المرور.' },
    { k: 'discover', t: 'سوق كيورلي', x: 'مقدمو رعاية موثقون ومواعيد حية وحجز مباشر.' },
    { k: 'book', t: 'تطبيق المريض', x: 'مكان يتابع فيه المريض حجوزاته وطلباته والنتائج التي تتم مشاركتها.' },
    { k: 'audit', t: 'الوصفة الإلكترونية (مسودة)', x: 'مسار تشغيلي بين الطبيب والصيدلية لم يُعتمد قانونيا بعد، ولا ندّعي له أي وضع قانوني.' },
  ], [
    { k: 'passport', t: 'Kiorly account', x: 'One sign-in for your team and your patients, with phone verification and passkeys.' },
    { k: 'discover', t: 'Kiorly marketplace', x: 'Verified providers, live availability and direct booking.' },
    { k: 'book', t: 'Patient app', x: 'Where patients follow their bookings, orders and the results shared with them.' },
    { k: 'audit', t: 'Electronic prescriptions (draft)', x: 'An operational flow between doctor and pharmacy that is not legally approved yet. We claim no legal standing for it.' },
  ]),
  badgeDraft: t('مسودة', 'Draft'),
};

export const TRUST_NOTE = t(
  'لا تعرض هذه الصفحة شهادات أو أعداد عملاء أو نسب تشغيل، لأننا لا ندّعي ما لا نستطيع إثباته. سنُدرج الشهادات هنا عند وجودها.',
  'This page shows no certifications, customer numbers or uptime figures, because we do not claim what we cannot show. We will list certifications here once they exist.',
);

export const EXTRA_FAQ = t([
  { q: 'ما المنتجات المتاحة اليوم؟', a: 'كيورلي كلينيك وفارماسي ولاب والتمريض وكيورلي للأسنان وكيورلي راديولوجي متاحة كلها عبر الانضمام. الأسعار المعلنة تظهر في قسم الباقات، وما لم يعلن سعره بعد نوضحه لك عند الانضمام.' },
  { q: 'ما الوضع القانوني للوصفة الإلكترونية؟', a: 'مسار الوصفة الإلكترونية تشغيلي ولم يُعتمد قانونيا بعد. لا ندّعي له أي وضع قانوني قبل تأكيد كتابي.' },
], [
  { q: 'Which products are available today?', a: 'Kiorly Clinic, Pharmacy, Lab, Nurse, Dental and Radiology are all available through onboarding. Published prices are in the plans section; where a price is not published yet, we explain it when you join.' },
  { q: 'What is the legal status of electronic prescriptions?', a: 'The electronic prescription flow is operational and not legally approved yet. We claim no legal standing for it until we have written confirmation.' },
]);

export const UI = {
  theme: t('تبديل المظهر الفاتح والداكن', 'Switch between light and dark'),
  top: t('إلى أعلى الصفحة', 'Back to top'),
  nav: { how: t('كيف تنضم', 'How it works'), who: t('لمن؟', 'Who it is for'), platform: t('المنصة', 'Platform') },
};
