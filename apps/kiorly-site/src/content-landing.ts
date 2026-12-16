/**
 * Copy for the landing chapters: the hero demo workspace, surgical care coordination, the connected network, shared operations, the assistant and the anatomy visual.
 * Same rules as content.ts. Anything on screen that looks like data is demo data and is labelled so. Surgical care is a PREVIEW (its public flag is off) and the
 * assistant is a SCRIPTED demo (not generally available): neither may be reworded into a launch claim. Arabic is functional DRAFT wording that needs a native review.
 */
import type { L10n } from './config';

import { t } from './i18n/t';

export const DEMO = {
  tag: t('بيانات تجريبية', 'Demo data'),
  pricing: t('الباقات والأسعار', 'See pricing'),
  compare: t('قارن الباقات', 'Compare plans'),
};

export const SURGICAL = {
  nav: t('العمليات الجراحية', 'Surgical care'),
  eyebrow: t('تنسيق العمليات الجراحية', 'Surgical care coordination'),
  title: t('تنسيق رحلة العمليات الجراحية من الطلب إلى المتابعة.', 'Connected surgical care, from inquiry to follow-up.'),
  lead: t('للجراحين ومراكز الجراحة والعيادات والمستشفيات المشاركة في حالات تبدأ على سوق كيورلي: صورة واحدة لمن عليه الخطوة التالية.', 'For surgeons, surgical centres, clinics and hospitals taking part in cases that start on the Kiorly marketplace: one clear view of who owns the next step.'),
  preview: t('معاينة', 'Preview'),
  previewNote: t('خدمة العمليات الجراحية لم تطلق بعد. ما يلي يوضح المسار المخطط ولا يستقبل حالات حقيقية.', 'Surgical care has not launched. What follows shows the planned journey and does not take real cases.'),
  boardTitle: t('مسار حالة تجريبية', 'A demo case, stage by stage'),
  advance: t('انقل الحالة للمرحلة التالية', 'Move the demo case on'),
  card: t('حالة تجريبية', 'Demo case'),
  stages: t([
    { name: 'الاستفسار', owner: 'المريض عبر سوق كيورلي' }, { name: 'التقييم', owner: 'الطبيب المعالج' }, { name: 'عرض السعر', owner: 'مقدم الخدمة' }, { name: 'التنسيق', owner: 'مقدم الخدمة' }, { name: 'المتابعة', owner: 'العيادة أو التمريض' },
  ], [
    { name: 'Inquiry', owner: 'Patient, via the marketplace' }, { name: 'Assessment', owner: 'Treating clinician' }, { name: 'Quotation', owner: 'The provider' }, { name: 'Coordination', owner: 'The provider' }, { name: 'Follow-up', owner: 'Clinic or nursing' },
  ]),
  owners: t([
    { k: 'clinic', t: 'ما تديره في كيورلي', x: 'المواعيد وطلبات التحاليل وإحالات الأشعة وملف المريض وزيارات المتابعة، حسب المنتجات المفعلة لديك.' },
    { k: 'discover', t: 'ما يخص بوابة شركاء كيورلي', x: 'استقبال طلبات الحالات الجراحية وعروض الأسعار والانضمام كمقدم جراحي: مخطط ضمن بوابة الشركاء وليس متاحا بعد.' },
    { k: 'lock', t: 'ما يبقى لدى المنشأة', x: 'الموافقة المستنيرة والتصريح الطبي وغرف العمليات والتخدير والإقامة وسجلات العملية تبقى لدى مقدم الخدمة ونظامه. كيورلي ليس نظام مستشفى.' },
  ], [
    { k: 'clinic', t: 'What you run in Kiorly', x: 'Appointments, lab orders, imaging referrals, the patient file and follow-up visits, according to the products you have enabled.' },
    { k: 'discover', t: 'What belongs to the Kiorly Partner Portal', x: 'Surgical case requests, quotations and joining as a surgical provider: planned for the Partner Portal and not available yet.' },
    { k: 'lock', t: 'What stays with your facility', x: 'Informed consent, medical clearance, operating rooms, anaesthesia, inpatient care and operative records stay with the provider and its own system. Kiorly is not a hospital system.' },
  ]),
  cta: t('اطلب عرضا توضيحيا', 'Request a demo'),
};

export const NETWORK = {
  region: t('شبكة مقدمي الرعاية', 'The provider network'),
  center: t('عمليات كيورلي', 'Kiorly operations'),
  hint: t('اختر عقدة لمعرفة كيف تتصل. كل ربط اختياري، ولا تُشارك سجلات المرضى تلقائيا.', 'Choose a node to see how it connects. Every connection is opt-in, and patient records are not shared automatically.'),
  nodes: t([
    { id: 'clinic', name: 'العيادات', x: 'تدير مواعيدها وملفاتها وحدها، ويمكنها النشر على سوق كيورلي ليحجز المرضى.' },
    { id: 'dental', name: 'الأسنان', x: 'خطط العلاج ومخطط الأسنان داخل العيادة، وتضاف الخدمات إلى نفس الإدراج على سوق كيورلي.' },
    { id: 'pharmacy', name: 'الصيدليات', x: 'طلبات ومخزون وصرف، وتستقبل طلبات المرضى عند تفعيل الربط.' },
    { id: 'lab', name: 'المعامل', x: 'من الطلب إلى النتيجة، وتستقبل طلبات الأطباء من كيورلي كلينيك.' },
    { id: 'radiology', name: 'الأشعة', x: 'تبدأ الفحوصات بإحالة من طبيب وبموافقة المريض.' },
    { id: 'nurse', name: 'التمريض', x: 'زيارات منزلية بنطاق ممارسة واضح، وتُطلب عبر سوق كيورلي عند الربط.' },
    { id: 'discover', name: 'سوق كيورلي', x: 'اختياري ويمر بمراجعة. يمكنك استخدام كيورلي دونه تماما.' },
    { id: 'surgical', name: 'شركاء الجراحة', x: 'معاينة: مشاركة مقدمي الجراحة في الحالات لم تطلق بعد.' },
  ], [
    { id: 'clinic', name: 'Clinics', x: 'Run bookings and records on their own, and can publish to the Kiorly marketplace so patients book them.' },
    { id: 'dental', name: 'Dental', x: 'Charting and treatment plans in the practice; services attach to the same marketplace listing.' },
    { id: 'pharmacy', name: 'Pharmacy', x: 'Orders, stock and dispensing; receives patient orders when connected.' },
    { id: 'lab', name: 'Laboratory', x: 'From order to result; receives orders from doctors in Kiorly Clinic.' },
    { id: 'radiology', name: 'Radiology', x: 'Exams start from a clinician\'s referral, with the patient\'s consent.' },
    { id: 'nurse', name: 'Nursing', x: 'Home visits with a clear scope of practice; requested through the Kiorly marketplace when connected.' },
    { id: 'discover', name: 'Kiorly marketplace', x: 'Optional and reviewed. You can use Kiorly without it entirely.' },
    { id: 'surgical', name: 'Surgical partners', x: 'Preview: surgical providers taking part in cases has not launched.' },
  ]),
};

export const INTELLIGENCE = {
  nav: t('التشغيل', 'Operations'),
  title: t('قدرات مشتركة خلف كل منتج', 'Shared capabilities behind every product'),
  lead: t('نفس الأساس لكل منتج، وما يظهر لكل شخص حسب دوره.', 'One foundation for every product, with each person seeing what their role allows.'),
  tiles: t([
    { k: 'book', t: 'الجدولة', x: 'مواعيد الأطباء والغرف والأجهزة مع تذكير المرضى.' },
    { k: 'passport', t: 'ملفات المرضى', x: 'ملف لكل مريض بصلاحيات حسب الدور.' },
    { k: 'orders', t: 'الطلبات والنتائج', x: 'طلبات التحاليل والإحالات تصل إلى وجهتها وتعود النتيجة بعد المراجعة.' },
    { k: 'pay', t: 'الفواتير والمدفوعات', x: 'فواتير وتسجيل مدفوعات؛ وسائل الدفع المتاحة تعتمد على بلدك وإعداداتك.' },
    { k: 'recon', t: 'المخزون', x: 'مخزون وكتالوج وصرف جزئي في الصيدلية.' },
    { k: 'roles', t: 'الفريق والصلاحيات', x: 'أدوار واضحة، ولا يرى كل شخص إلا ما يخصه.' },
  ], [
    { k: 'book', t: 'Scheduling', x: 'Doctor, room and machine schedules with patient reminders.' },
    { k: 'passport', t: 'Patient records', x: 'A file per patient, with access by role.' },
    { k: 'orders', t: 'Orders and results', x: 'Lab orders and referrals reach their destination, and results return after review.' },
    { k: 'pay', t: 'Billing and payments', x: 'Invoices and payment records; the payment methods offered depend on your country and setup.' },
    { k: 'recon', t: 'Stock', x: 'Pharmacy stock, catalogue and partial dispensing.' },
    { k: 'roles', t: 'Team and permissions', x: 'Clear roles, so each person sees only what concerns them.' },
  ]),
};

export const ASSISTANT = {
  eyebrow: t('مساعد مقدم الخدمة', 'Provider copilot'),
  title: t('مساعد يقترح، وأنت تقرر', 'An assistant that drafts; you decide'),
  lead: t('فكرة المساعد: تلخيص قائمة مصرح لك برؤيتها أو صياغة مهمة إدارية، ولا شيء ينفذ دون موافقتك. لا يشخّص ولا يتخذ قرارا طبيا.', 'The idea: summarise a queue you are allowed to see or draft an administrative task, with nothing done until you approve it. It does not diagnose or make clinical decisions.'),
  note: t('عرض توضيحي مكتوب مسبقا. المساعد غير متاح للعموم بعد.', 'A scripted demonstration. The assistant is not generally available yet.'),
  lines: t([
    { s: 'listen', x: 'لخّص قائمة انتظار هذا الصباح.' },
    { s: 'think', x: 'أقرأ القائمة المصرح لك بها فقط…' },
    { s: 'respond', x: 'ثلاثة مرضى تجريبيين: واحد وصل، وواحد في الكشف، وواحد محجوز. هل أصيغ رسالة تذكير للمحجوز؟ لن ترسل قبل موافقتك.' },
  ], [
    { s: 'listen', x: 'Summarise this morning\'s queue.' },
    { s: 'think', x: 'Reading only the queue you are allowed to see…' },
    { s: 'respond', x: 'Three demo patients: one arrived, one in consultation, one booked. Shall I draft a reminder for the booked one? Nothing is sent until you approve it.' },
  ]),
  replay: t('أعد العرض', 'Replay'),
  skip: t('تخط الحركة', 'Skip animation'),
};

export const HAND_ATLAS = {
  title: t('أطلس اليد: طبقة بعد طبقة', 'Hand atlas: one layer at a time'),
  group: t('اختر الطبقة التشريحية', 'Choose an anatomy layer'),
  layers: t(['الهيكل العظمي', 'الأربطة', 'الأوعية والأعصاب', 'الشبكة الكاملة'], ['Skeleton', 'Ligaments', 'Vessels and nerves', 'Full network']),
  note: t('رسم توضيحي، وليس صورة طبية لأي مريض', 'Illustration, not a medical image of any patient'),
};

export const ANATOMY = {
  eyebrow: t('التوضيح البصري', 'Clinical visualisation'),
  title: t('شرح مرئي يساعد المريض على الفهم', 'Visual explanations that help a patient follow'),
  lead: t('توضيح تعليمي عام، وليس صورة طبية ولا نتيجة لمريض بعينه، ولا يعرض كشفا أو نسبة ثقة. العروض التشريحية داخل المنتج تتاح حسب التخصص والإعداد.', 'A generic educational illustration: not a medical image, not a particular patient\'s result, and it shows no detection or confidence score. Anatomy views inside the product depend on specialty and setup.'),
  body: t('تجمّع توضيحي لشكل جسم', 'Illustration: a body forming from particles'),
  eye: t('تجمّع توضيحي لقزحية', 'Illustration: an iris forming from points'),
  replay: t('أعد الحركة', 'Replay'),
};

export const FINAL = {
  title: t('جرّبه على طريقة عملك', 'See it against your own workflow'),
  lead: t('أخبرنا بمنتجك وحجم فريقك ونرتب لك عرضا.', 'Tell us your products and team size and we will arrange a walkthrough.'),
  cta: t('اطلب عرضا توضيحيا', 'Request a demo'),
};
