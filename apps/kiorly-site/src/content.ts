/**
 * All visible copy of the Kiorly site, Arabic and English side by side. Functional DRAFT wording: it needs a native-Arabic and brand review (Docs/NEEDS_HUMAN.md).
 * It makes no price, fee, legal, certification, compliance or performance claim; every statement describes something the products do. Where a human decision is
 * required the text says so and carries the platform's marker TODO_NEEDS_HUMAN (shown as a visible note in preview builds only).
 */
import type { L10n } from './config';
export { CALC } from './content-calc';

import { locAll, t } from './i18n/t';
import { CTA_COPY, DEFAULT_CTA_MODE } from './cta-mode';
export const BRAND = t('كيورلي', 'Kiorly');

export const NAV = {
  products: t('المنتجات', 'Products'), connected: t('مع سوق كيورلي', 'With the marketplace'), workflows: t('كيف تعمل', 'Workflows'), security: t('الأمان', 'Security'), plans: t('الباقات', 'Plans'), pricing: t('الأسعار', 'Pricing'), resources: t('المراجع', 'Resources'), account: t('حسابي', 'Account'), faq: t('أسئلة شائعة', 'FAQ'),
  join: t('انضم إلينا', 'Join us'), signIn: t('تسجيل الدخول', 'Sign in'), menu: t('القائمة', 'Menu'), skip: t('انتقل إلى المحتوى', 'Skip to content'), languageLabel: t('اللغة', 'Language'), primary: t('التنقل الرئيسي', 'Main navigation'),
};

export const HERO = {
  title: t('كيورلي للأعمال: كل ما يحتاجه مقدم الرعاية الصحية في مكان واحد', 'Kiorly for Business: everything a care provider needs, in one place'),
  description: t('كيورلي للعيادات والصيدليات والمعامل ومراكز الأشعة وعيادات الأسنان والتمريض والمستشفيات والسلاسل. يعمل وحده، أو متصلا بسوق كيورلي للمرضى. بالعربية والإنجليزية.', 'Kiorly for clinics, pharmacies, laboratories, imaging centres, dental practices, nurses, hospitals and chains. Works on its own, or connected to the Kiorly patient marketplace. Arabic and English.'),
  eyebrow: t('منصة مقدمي الرعاية الصحية', 'The platform for care providers'),
  h1: t('أدِر منشأتك الطبية من مكان واحد', 'Run your medical facility from one place'),
  lead: t('نظّم حجوزاتك، تابع المرضى والتحصيلات والفريق، واستقبل مرضى جدد من كيورلي عندما تختار تفعيل الربط', 'Organise your bookings, follow your patients, collections and team, and receive new patients from Kiorly when you choose to turn the connection on'),
  // The primary action is configured in src/cta-mode.ts (D-Y): this is the DEFAULT mode, so a surface not given the configured copy never shows trial wording.
  cta: CTA_COPY[DEFAULT_CTA_MODE].label, ctaSecondary: t('جرّب العرض التفاعلي', 'Try the interactive demo'),
  // CTA hierarchy (R13): primary = register interest or request a quote (team contacts you; mode in cta-mode.ts), secondary = the hands-on /try/ interactive demo (simulation, not integration), tertiary = compare plans (text link).
  points: t(['يعمل بالعربية والإنجليزية من اليمين إلى اليسار', 'يعمل وحده دون سوق كيورلي', 'أنت من يقرر الربط بسوق كيورلي'], ['Arabic and English, right to left and left to right', 'Works on its own, without the marketplace', 'You decide whether to connect to the Kiorly marketplace']),
  alt: t('رحلة مريض واحد عبر كيورلي كلينيك ولاب وراديولوجي وللأسنان وفارماسي', 'One patient journey across Kiorly Clinic, Lab, Radiology, Dental and Pharmacy'),
};

export interface ModuleCopy {
  id: 'clinic' | 'pharmacy' | 'lab' | 'nurse' | 'dental' | 'radiology' | 'staff' | 'enterprise'; name: string; tag: string; pitch: string; benefits: string[]; standalone: string[]; connected: string[]; flow: string[]; mock: string;
  /** Optional status note shown as a badge and a line, for a product that is not yet generally available (none today: Dental and Radiology became available on 4 Dec 2026). */
  status?: { badge: string; note: string };
}
export const MODULES_TITLE = t('منتجات كيورلي', 'The Kiorly products');
export const MODULES_LEAD = t('اختر ما يناسب عملك. كل منتج يعمل مستقلا، ويمكنك الجمع بينها بحساب كيورلي واحد.', 'Pick what fits your work. Every product works on its own, and they combine under one Kiorly account.');
export const MODULES = locAll<ModuleCopy['id'], ModuleCopy>({
  clinic: {
    ar: { id: 'clinic', name: 'كيورلي كلينيك', tag: 'للعيادات', pitch: 'جدول المواعيد وملفات المرضى والفواتير وفريق العيادة في مكان واحد.', mock: 'واجهة جدول المواعيد في كيورلي كلينيك',
      benefits: ['جدول يومي وأسبوعي للأطباء والغرف مع تأكيد المواعيد وتذكير المرضى', 'قائمة انتظار تملأ المواعيد الفارغة عند الإلغاء', 'ملف لكل مريض: زيارات وملاحظات وتاريخ مرضي بصلاحيات حسب الدور', 'تسجيل المدفوعات وإصدار الفواتير وتصدير البيانات لمحاسب العيادة', 'مطابقة هوية المريض عند التسجيل لتفادي ملفات مكررة أو دمج شخصين بالخطأ', 'طلبات التحاليل وإحالات الأشعة من داخل زيارة المريض'],
      standalone: ['يحجز المرضى بالهاتف أو الاستقبال أو رابط الحجز الخاص بك', 'لا تحتاج إلى حساب في السوق', 'بياناتك داخل مساحة العمل الخاصة بعيادتك'],
      connected: ['تظهر العيادة المعتمدة في سوق كيورلي ويحجز المرضى مواعيدك الحية', 'عربون الحجز عبر كيورلي باي عند تفعيله', 'العمولة واضحة لك وللطرفين دون مفاجآت'],
      flow: ['المريض يحجز موعدا', 'الاستقبال يؤكد ويظهر الموعد في الجدول', 'الطبيب يفتح الملف ويسجل الزيارة', 'الفاتورة والمتابعة والتذكير التالي'] },
    en: { id: 'clinic', name: 'Kiorly Clinic', tag: 'For clinics', pitch: 'Your schedule, patient records, billing and clinic team in one place.', mock: 'The Kiorly Clinic schedule screen',
      benefits: ['Daily and weekly schedule for doctors and rooms, with confirmations and patient reminders', 'A waiting list that fills open slots when someone cancels', 'A file for every patient: visits, notes and history, with access by role', 'Record payments, issue invoices and export data for the clinic accountant', 'Patient identity matching at registration, to avoid duplicate charts and never merge two people by mistake', 'Lab orders and imaging referrals from inside the patient visit'],
      standalone: ['Patients book by phone, at reception or through your own booking link', 'No marketplace account needed', 'Your data stays inside your clinic workspace'],
      connected: ['A verified clinic is listed on the Kiorly marketplace and patients book your live slots', 'Booking deposits through Kiorly Pay when it is switched on', 'The commission is visible to you and to Kiorly, with no surprises'],
      flow: ['A patient books an appointment', 'Reception confirms and it appears on the schedule', 'The doctor opens the file and records the visit', 'Invoice, follow-up and the next reminder'] },
  },
  pharmacy: {
    ar: { id: 'pharmacy', name: 'كيورلي فارماسي', tag: 'للصيدليات', pitch: 'طلبات المرضى والمخزون والصرف والتوصيل بلا ورق.', mock: 'واجهة طلبات الصيدلية في كيورلي فارماسي',
      benefits: ['طابور طلبات واضح: جديد وجاهز وفي الطريق ومصروف', 'كتالوج وأسعار ومخزون تحدّثها بنفسك', 'مراجعة الوصفة الإلكترونية وتأكيد الكميات غير المذكورة قبل الصرف', 'تسجيل الصرف الجزئي والرد الجزئي بوضوح'],
      standalone: ['تدير طلبات الهاتف والحضور والتوصيل التي تخصك', 'تتابع المخزون وتطبع الإيصالات', 'لا حاجة لأي ربط خارجي'],
      connected: ['تصلك طلبات مرضى كيورلي بعد موافقة المريض', 'تحديثات الحالة تصل المريض تلقائيا: جاهز، في الطريق، تم الصرف', 'تسوية العمولة تظهر لك وللطرف الآخر'],
      flow: ['يصل طلب جديد', 'الصيدلي يراجع الوصفة والمخزون', 'يجهز الطلب ويحدّث الحالة', 'التوصيل أو التسليم وإقفال الطلب'] },
    en: { id: 'pharmacy', name: 'Kiorly Pharmacy', tag: 'For pharmacies', pitch: 'Patient orders, stock, dispensing and delivery without paper.', mock: 'The Kiorly Pharmacy orders screen',
      benefits: ['A clear order queue: new, ready, on the way, dispensed', 'A catalogue, prices and stock that you keep up to date yourself', 'Review the electronic prescription and confirm any unstated quantity before dispensing', 'Partial dispensing and partial refunds recorded clearly'],
      standalone: ['Manage your own phone, walk-in and delivery orders', 'Track stock and print receipts', 'No outside connection required'],
      connected: ['Receive orders from Kiorly patients, with the patient\'s consent', 'Status updates reach the patient automatically: ready, on the way, dispensed', 'The commission settlement is visible to you and to the other side'],
      flow: ['A new order arrives', 'The pharmacist checks the prescription and stock', 'Prepares the order and updates its status', 'Delivery or pick-up and the order is closed'] },
  },
  lab: {
    ar: { id: 'lab', name: 'كيورلي لاب', tag: 'للمعامل', pitch: 'حجوزات التحاليل وسحب العينات ونشر النتائج بإشراف المريض.', mock: 'واجهة طلبات التحاليل في كيورلي لاب',
      benefits: ['كتالوج التحاليل ومواعيد الحجز والسعة اليومية', 'تتبع العينة من الاستلام حتى النتيجة', 'نشر النتيجة للمريض بموافقته وبصلاحيات واضحة', 'سحب عينات منزلي بالتنسيق مع فريق التمريض', 'تقرير نتيجة برمز تحقق يتيح لمن يستلمه التأكد من أنه صادر عن المعمل ولم يتغير'],
      standalone: ['تستقبل حجوزاتك الخاصة وتدير الطلبات والنتائج داخليا', 'تُصدر النتائج للمرضى ولأطبائهم بالطريقة التي تحددها', 'تعمل بلا ربط خارجي'],
      connected: ['حجوزات تحاليل من مرضى كيورلي بمواعيد من جدولك', 'إشعار المريض عند جاهزية النتيجة', 'تسوية واضحة للعمولة والمطابقة'],
      flow: ['حجز تحليل أو طلب من طبيب', 'استلام العينة أو سحبها من المنزل', 'إدخال النتيجة ومراجعتها', 'نشر النتيجة للمريض'] },
    en: { id: 'lab', name: 'Kiorly Lab', tag: 'For labs', pitch: 'Test bookings, sample collection and results released under the patient\'s control.', mock: 'The Kiorly Lab requests screen',
      benefits: ['A test catalogue, booking slots and daily capacity', 'Track a sample from reception to result', 'Release the result to the patient with their consent and clear permissions', 'Home sample collection coordinated with the nursing team', 'A result report with a verification code, so whoever receives it can check it came from the lab and was not altered'],
      standalone: ['Take your own bookings and manage requests and results internally', 'Hand results to patients and their doctors the way you choose', 'No outside connection required'],
      connected: ['Test bookings from Kiorly patients into slots from your own schedule', 'The patient is notified when the result is ready', 'Clear commission settlement and reconciliation'],
      flow: ['A test is booked or requested by a doctor', 'The sample is received or collected at home', 'The result is entered and reviewed', 'The result is released to the patient'] },
  },
  nurse: {
    ar: { id: 'nurse', name: 'كيورلي للتمريض', tag: 'للتمريض والرعاية المنزلية', pitch: 'زيارات منزلية منظمة بنطاق ممارسة واضح لكل مهنة.', mock: 'واجهة زيارة منزلية في كيورلي للتمريض',
      benefits: ['نسخة من كيورلي كلينيك للممرضين والأخصائيين مثل العلاج الطبيعي', 'نطاق ممارسة لكل مهنة: لا يظهر إلا ما يحق لها', 'زيارات منزلية بخط سير وتسجيل وصول ونتائج الزيارة', 'للممرض المستقل أو للوكالة التي تدير فريقا'],
      standalone: ['تدير مرضاك وزياراتك وجدولك بنفسك', 'سجل زيارة ومتابعة لكل مريض', 'بلا حاجة إلى ربط'],
      connected: ['يطلب المرضى زيارة منزلية عبر سوق كيورلي', 'تأكيد الزيارة وخروج الممرض في الطريق يصلان إلى المريض وأسرته', 'الدفع والتسوية تظهر للطرفين'],
      flow: ['طلب زيارة منزلية', 'تعيين الممرض أو الأخصائي', 'الوصول وتنفيذ الزيارة وتسجيلها', 'المتابعة والفاتورة'] },
    en: { id: 'nurse', name: 'Kiorly Nurse', tag: 'For nurses and home care', pitch: 'Organised home visits, with a clear scope of practice for each profession.', mock: 'A Kiorly Nurse home visit screen',
      benefits: ['An edition of Kiorly Clinic for nurses and allied professionals such as physiotherapy', 'A scope of practice per profession: only what the role may do is shown', 'Home visits with a route, arrival check-in and visit outcomes', 'For a solo nurse or an agency running a team'],
      standalone: ['Manage your own patients, visits and schedule', 'A visit and follow-up record for each patient', 'No connection required'],
      connected: ['Patients request a home visit through the Kiorly marketplace', 'Confirmation and "nurse on the way" reach the patient and their family', 'Payment and settlement are visible to both sides'],
      flow: ['A home visit is requested', 'A nurse or specialist is assigned', 'Arrival, the visit and its record', 'Follow-up and the invoice'] },
  },
  dental: {
    ar: { id: 'dental', name: 'كيورلي للأسنان', tag: 'لعيادات الأسنان', pitch: 'مخطط الأسنان وخطط العلاج ومعمل الأسنان والتعقيم في مكان واحد، مع الأشعة عبر كيورلي راديولوجي.', mock: 'مخطط الأسنان في كيورلي للأسنان',
      benefits: ['مخطط الأسنان لتسجيل حالة كل سن', 'مخطط اللثة لتسجيل قياسات الجيوب', 'خطط علاج بمراحل وبنود واضحة للمريض', 'طلبات عمل لمعمل الأسنان وسجلات التعقيم', 'الأشعة عبر كيورلي راديولوجي'],
      standalone: ['تعمل داخل عيادتك دون أي ربط خارجي', 'ملفات المرضى وخطط العلاج في مكان واحد'],
      connected: ['إن كان طبيب الأسنان مدرجا على سوق كيورلي عبر كيورلي كلينيك فلا يظهر مرتين: تضاف الخدمات إلى نفس الإدراج'],
      flow: ['تسجيل حالة الأسنان في المخطط', 'وضع خطة علاج بمراحل', 'طلب عمل من معمل الأسنان وتسجيل التعقيم', 'طلب الأشعة ومتابعة الخطة'] },
    en: { id: 'dental', name: 'Kiorly Dental', tag: 'For dental clinics', pitch: 'Odontogram, treatment plans, dental lab work and sterilization records in one place, with imaging through Kiorly Radiology.', mock: 'The odontogram in Kiorly Dental',
      benefits: ['An odontogram to record the state of each tooth', 'A periodontal chart for pocket measurements', 'Treatment plans in phases, with clear items for the patient', 'Dental lab work orders and sterilization records', 'Imaging through Kiorly Radiology'],
      standalone: ['Works inside your own clinic with no outside connection', 'Patient records and treatment plans in one place'],
      connected: ['A dentist already listed on the Kiorly marketplace through Kiorly Clinic is not listed twice: dental services attach to the same listing'],
      flow: ['Record the state of the teeth on the chart', 'Build a treatment plan in phases', 'Send a work order to the dental lab and log sterilization', 'Request imaging and follow the plan'] },
  },
  radiology: {
    ar: { id: 'radiology', name: 'كيورلي راديولوجي', tag: 'لمراكز الأشعة', pitch: 'طلبات الأشعة وجدولة الفحوصات والنتائج والتقارير لمركزك، مع إحالات إلكترونية من الأطباء.', mock: 'قائمة فحوصات الأشعة في كيورلي راديولوجي',
      benefits: ['استقبال إحالات الأشعة من الأطباء مع بيانات المريض ومبرر الفحص', 'جدولة الفحوصات حسب الجهاز والغرفة والسعة', 'تتبع الفحص من الحجز حتى التقرير النهائي', 'مطابقة هوية المريض قبل الربط بملفه، دون دمج شخصين بالخطأ'],
      standalone: ['يعمل داخل مركزك دون أي ربط خارجي', 'تسجل الفحوصات والتقارير بنفسك'],
      connected: ['إحالة الأشعة من كيورلي كلينيك إلى مركزك بموافقة المريض', 'الحجز المباشر من المريض غير متاح؛ الفحص يبدأ بإحالة من طبيب'],
      flow: ['الطبيب يصدر إحالة أشعة', 'المريض يختار المركز بموافقته', 'المركز يجدول الفحص ويجريه', 'التقرير يصل إلى الطبيب والمريض'] },
    en: { id: 'radiology', name: 'Kiorly Radiology', tag: 'For imaging centres', pitch: 'Imaging requests, exam scheduling, results and reports for your centre, with electronic referrals from doctors.', mock: 'The imaging exam list in Kiorly Radiology',
      benefits: ['Receive imaging referrals from doctors with the patient details and the reason for the exam', 'Schedule exams by modality, room and capacity', 'Track an exam from booking to the final report', 'Match the patient\'s identity before linking to a chart, so two people are never merged by mistake'],
      standalone: ['Works inside your own centre with no outside connection', 'Record exams and reports yourself'],
      connected: ['An imaging referral from Kiorly Clinic reaches your centre, with the patient\'s consent', 'Patients cannot self-book imaging; an exam starts from a doctor\'s referral'],
      flow: ['The doctor issues an imaging referral', 'The patient chooses a centre, with their consent', 'The centre schedules and performs the exam', 'The report reaches the doctor and the patient'] },
  },
  staff: {
    ar: { id: 'staff', name: 'تطبيق كيورلي', tag: 'للفريق على الهاتف', pitch: 'تطبيق واحد للفريق: العيادة والتمريض والصيدلية والمعمل.', mock: 'تطبيق كيورلي على الهاتف',
      benefits: ['يبدأ الفريق يومه بالمهام والمواعيد والطلبات من هاتفه', 'وحدات العيادة والتمريض والصيدلية والمعمل في تطبيق واحد', 'تنبيهات السلامة تصل إلى كل الباقات', 'يعمل بحساب كيورلي نفسه'],
      standalone: ['يعمل مع منتجات كيورلي التي تستخدمها فقط', 'لا يتطلب سوق كيورلي', 'ميزات التطبيق الإضافية حسب الباقة'],
      connected: ['حجز جديد من سوق كيورلي يظهر في التطبيق فور وصوله', 'إشعارات الطلبات والنتائج والزيارات للفريق', 'الباقات والأسعار المنشورة في قسم الباقات'],
      flow: ['يسجل الفريق الدخول', 'يرى مهام اليوم', 'ينفذ ويحدّث الحالة', 'تصل التحديثات للجميع'] },
    en: { id: 'staff', name: 'The Kiorly app', tag: 'For your team on the phone', pitch: 'One app for the team: clinic, nursing, pharmacy and lab.', mock: 'The Kiorly app on a phone',
      benefits: ['The team starts the day with tasks, appointments and orders on their phone', 'Clinic, Nurse, Pharmacy and Lab modules in one app', 'Safety alerts reach every plan', 'Signs in with the same Kiorly account'],
      standalone: ['Works with the Kiorly products you use', 'Does not require the marketplace', 'Extra app features depend on the plan'],
      connected: ['A new Kiorly marketplace booking shows in the app as it arrives', 'Notifications for orders, results and visits', 'Published plans and prices are in the plans section'],
      flow: ['The team signs in', 'Sees the day\'s tasks', 'Acts and updates the status', 'Everyone sees the update'] },
  },
  enterprise: {
    ar: { id: 'enterprise', name: 'المستشفيات والسلاسل', tag: 'للمنشآت متعددة الفروع', pitch: 'فروع متعددة بإدارة واحدة وصلاحيات منضبطة.', mock: 'لوحة فروع المستشفى أو السلسلة',
      benefits: ['إدارة فروع متعددة ومنشآت تحت مؤسسة واحدة', 'أدوار وصلاحيات لكل فرع وقسم', 'أدوات إدارة الهوية لمسؤولي المؤسسة مثل رموز SCIM عبر حساب كيورلي', 'تقارير مجمعة لكل فرع للإدارة'],
      standalone: ['تنفذ المؤسسة على فروعها دون ربط خارجي', 'تحدد أنت إيقاع الانضمام فرعا بعد فرع', 'تواصل معنا لخطة تناسب حجمك'],
      connected: ['إتاحة فروع مختارة في سوق كيورلي', 'عمولة وتسوية لكل فرع على حدة', 'ربط تدريجي تقرره الإدارة'],
      flow: ['إعداد المؤسسة والفروع', 'دعوة المديرين والفريق', 'تفعيل المنتجات لكل فرع', 'متابعة مجمعة للإدارة'] },
    en: { id: 'enterprise', name: 'Hospitals and chains', tag: 'For multi-site providers', pitch: 'Many branches under one management, with controlled access.', mock: 'A hospital or chain branch overview',
      benefits: ['Manage many branches and facilities under one organisation', 'Roles and permissions per branch and department', 'Identity admin tools for organisation owners, such as SCIM tokens through the Kiorly account', 'Consolidated views per branch for management'],
      standalone: ['The organisation rolls out on its branches without an outside connection', 'You set the pace of onboarding, branch by branch', 'Talk to us for a plan that fits your size'],
      connected: ['Make selected branches available on the Kiorly marketplace', 'Commission and settlement per branch', 'A gradual connection that management decides'],
      flow: ['Set up the organisation and branches', 'Invite managers and teams', 'Switch on products per branch', 'Consolidated follow-up for management'] },
  },
});
export const MODULE_ORDER: ModuleCopy['id'][] = ['clinic', 'pharmacy', 'lab', 'nurse', 'dental', 'radiology', 'staff', 'enterprise'];
export const MODULE_UI = {
  benefits: t('ما تحصل عليه', 'What you get'), standalone: t('نظام إدارة المنشأة فقط', 'Facility management only'), connected: t('مع استقبال حجوزات كيورلي', 'With Kiorly bookings'), flow: t('يوم عمل نموذجي', 'A typical flow'), join: t('انضم إلى هذا المنتج', 'Join for this product'),
  tabs: t('منتجات كيورلي', 'Kiorly products'),
};

export const MODES = {
  title: t('نظام إدارة المنشأة فقط، أم مع استقبال حجوزات كيورلي؟', 'Facility management only, or with Kiorly bookings?'),
  lead: t('كيورلي يعمل كاملا بدون سوق كيورلي. الربط خيار تضيفه حين تريد مرضى جددا وتسوية مالية منظمة.', 'Kiorly works fully without the marketplace. Connecting is an option you add when you want new patients and organised settlements.'),
  standalone: { title: t('نظام إدارة المنشأة فقط', 'Facility management system only'), text: t('كيورلي وحده لإدارة عملك اليومي.', 'Kiorly on its own, to run your daily work.'), points: t(['مواعيدك وملفاتك وطلباتك وفريقك', 'مرضاك الحاليون وقنواتك الخاصة', 'بيانات في مساحة عملك فقط', 'يمكنك الربط لاحقا دون إعادة البدء'], ['Your appointments, records, orders and team', 'Your current patients and your own channels', 'Data in your own workspace only', 'You can connect later without starting over']) },
  connected: { title: t('إدارة المنشأة مع استقبال حجوزات كيورلي', 'Facility management plus Kiorly bookings'), text: t('كل ما سبق، ويصلك مرضى كيورلي.', 'Everything on the left, and Kiorly patients can reach you.'), points: t(['ظهور في سوق كيورلي بعد التحقق واعتماد السوق', 'حجز مباشر على مواعيدك الحية', 'هوية المريض عبر حساب كيورلي', 'عربون الحجز عبر كيورلي باي عند تفعيله'], ['Listing on the Kiorly marketplace after verification and market go-live', 'Direct booking on your live slots', 'Patient identity through the Kiorly account', 'Booking deposits through Kiorly Pay when it is switched on']) },
  note: t('الربط بسوق كيورلي يتطلب التحقق من بياناتك وقبول شروط الربط قبل تفعيله.', 'Connecting to the Kiorly marketplace requires verifying your details and accepting the connection terms before it is switched on.'),
};

export const CONNECTED = {
  title: t('ماذا يضيف الربط بالسوق؟', 'What does connecting to the marketplace add?'),
  lead: t('سوق كيورلي هو المكان الذي يحجز منه المرضى. حين تربط عملك بكيورلي مع سوق كيورلي تحصل على هذه القدرات، وكلها قابلة للإيقاف بقرار منك أو منا.', 'The Kiorly marketplace is where patients book. When you connect your Kiorly workspace to the Kiorly marketplace you get these capabilities, each of which can be switched off.'),
  items: t([
    { k: 'discover', title: 'اكتشاف المرضى', text: 'يظهر مقدمو الرعاية الموثقون في البحث ويقارن المرضى بينهم.' },
    { k: 'book', title: 'حجوزات على مواعيدك الحية', text: 'المريض يرى مواعيدك الفعلية، وتُحجز مؤقتا حتى يؤكد، وكيورلي هو السجل الوحيد للمواعيد.' },
    { k: 'passport', title: 'حساب كيورلي', text: 'هوية واحدة للمريض ولفريقك بتحقق بالهاتف ومفاتيح المرور، ومطابقة هوية المريض عند التسجيل عبر QR أو الرقم القومي بحذر شديد.' },
    { k: 'pay', title: 'كيورلي باي', text: 'عربون حجز بنظام رصيد مغلق لكل طرف. كيورلي لا تحتفظ بأموالك ولا توجد محفظة نقدية.' },
    { k: 'growth', title: 'محرك النمو', text: 'صفحات بحث وإحالات وحملات بموافقة المريض، دون بيانات صحية في التحليلات.' },
    { k: 'commission', title: 'عمولة بشفافية للطرفين', text: 'تُحسب وتُعرض لك ولكيورلي معا بنفس الأرقام. النسب والتفاصيل تحددها الإدارة (TODO_NEEDS_HUMAN).' },
    { k: 'recon', title: 'مطابقة وتسوية', text: 'كشف تسوية وتطابق بين مطالبة العمولة والنسبة المعتمدة قبل أي تحصيل.' },
    { k: 'orders', title: 'الطلبات والتحاليل والصيدلية', text: 'طلبات الصيدلية وحجوزات المعمل والزيارات المنزلية تتحرك بين المنتجات بحالات واضحة.' },
  ], [
    { k: 'discover', title: 'Patient discovery', text: 'Verified providers appear in search and patients compare them.' },
    { k: 'book', title: 'Bookings on your live slots', text: 'Patients see your real availability; a slot is held briefly until they confirm, and Kiorly stays the one record of appointments.' },
    { k: 'passport', title: 'Kiorly account', text: 'One identity for the patient and your team, with phone verification and passkeys, and careful patient identity matching at registration by QR or national ID.' },
    { k: 'pay', title: 'Kiorly Pay', text: 'Booking deposits with a closed-loop credit for each side. Kiorly does not hold your money and there is no cash wallet.' },
    { k: 'growth', title: 'Growth engine', text: 'Search pages, referrals and campaigns with patient consent, and no health data in analytics.' },
    { k: 'commission', title: 'Commission, visible to both sides', text: 'Calculated and shown to you and to Kiorly with the same numbers. Rates and details are set by management (TODO_NEEDS_HUMAN).' },
    { k: 'recon', title: 'Reconciliation and settlement', text: 'A settlement statement, and a match between each commission claim and the approved rate before anything is collected.' },
    { k: 'orders', title: 'Orders, labs and pharmacy', text: 'Pharmacy orders, lab bookings and home visits move between the products through clear statuses.' },
  ]),
  diagramAlt: t('رسم يوضح رحلة المريض من البحث في سوق كيورلي إلى الحجز في كيورلي ثم التسوية', 'A diagram of the patient journey from search on the Kiorly marketplace to a booking in Kiorly and then settlement'),
};

export const FLOWS = {
  title: t('كيف تعمل الرحلات بين المنتجات', 'How the journeys move between products'),
  lead: t('أربع رحلات شائعة. كل خطوة تظهر حالتها لكل طرف مشارك.', 'Four common journeys. Every step shows its status to each party involved.'),
  items: t([
    { id: 'booking', title: 'من البحث إلى الزيارة', steps: ['المريض يبحث في سوق كيورلي', 'يختار موعدا من جدول العيادة الحي', 'يؤكد ويدفع العربون إن كان مفعلا', 'العيادة تستقبله وتسجل الزيارة', 'تُسجل العمولة ويراها الطرفان'] },
    { id: 'rx', title: 'من الوصفة إلى الصيدلية', steps: ['الطبيب يكتب وصفة إلكترونية (مسار تشغيلي لم يُعتمد قانونيا بعد)', 'المريض يختار صيدلية بموافقته', 'الصيدلية تتحقق وتجهز الطلب', 'التوصيل أو الاستلام وتحديث الحالة', 'تسوية الطلب والعمولة'] },
    { id: 'lab', title: 'من الطلب إلى نتيجة التحليل', steps: ['حجز التحليل أو طلب من الطبيب', 'سحب العينة في المعمل أو المنزل', 'المعمل يدخل النتيجة ويراجعها', 'المريض يستلم النتيجة بموافقته', 'إشعار للطبيب إن شاركها المريض'] },
    { id: 'home', title: 'الزيارة المنزلية', steps: ['المريض يطلب زيارة منزلية', 'تعيين ممرض أو أخصائي بنطاق مناسب', 'الممرض في الطريق والأسرة تُبلَّغ', 'تسجيل الزيارة ونتيجتها', 'المتابعة والتسوية'] },
  ], [
    { id: 'booking', title: 'From search to visit', steps: ['The patient searches on the Kiorly marketplace', 'Picks a slot from the clinic\'s live schedule', 'Confirms, and pays the deposit if it is switched on', 'The clinic receives them and records the visit', 'The commission is recorded and both sides can see it'] },
    { id: 'rx', title: 'From prescription to pharmacy', steps: ['The doctor writes an electronic prescription (an operational flow, not legally approved yet)', 'The patient chooses a pharmacy, with their consent', 'The pharmacy verifies and prepares the order', 'Delivery or pick-up, and the status updates', 'The order and the commission are settled'] },
    { id: 'lab', title: 'From request to lab result', steps: ['A test is booked or a doctor requests it', 'The sample is taken at the lab or at home', 'The lab enters and reviews the result', 'The patient receives it, under their consent', 'The doctor is notified if the patient shares it'] },
    { id: 'home', title: 'The home visit', steps: ['The patient requests a home visit', 'A nurse or specialist with the right scope is assigned', 'The nurse is on the way and the family is told', 'The visit and its outcome are recorded', 'Follow-up and settlement'] },
  ]),
  stepLabel: t('الخطوة', 'Step'),
};

export const SECURITY = {
  title: t('الأمان والخصوصية', 'Security and privacy'),
  lead: t('بيانات الرعاية الصحية حساسة. هذه ما يفعله النظام اليوم، دون وعود لا نستطيع إثباتها.', 'Care data is sensitive. This is what the system does today, with no promise we cannot prove.'),
  items: t([
    { k: 'lock', title: 'تشفير الحقول الحساسة', text: 'الحقول الحساسة مثل أرقام الهوية وبيانات التواصل في الطلبات مشفرة داخل قاعدة البيانات.' },
    { k: 'roles', title: 'صلاحيات حسب الدور', text: 'كل عضو في الفريق يرى ما يخص دوره فقط، والأدوار الإدارية تتطلب تحققا إضافيا.' },
    { k: 'audit', title: 'سجل تدقيق', text: 'تغييرات الحالة والإسناد والتصدير تُسجل بمن فعلها ومتى، دون بيانات شخصية داخل السجل.' },
    { k: 'consent', title: 'موافقة المريض', text: 'مشاركة السجلات والنتائج ورسائل التسويق تتطلب موافقة صريحة يمكن سحبها.' },
    { k: 'sign', title: 'ربط موقّع بين الأنظمة', text: 'الاتصال بين مساحة عملك وسوق كيورلي موقّع بمفاتيح سرية ومحدود المعدل، وكل منتج له قاعدة بياناته الخاصة.' },
    { k: 'phi', title: 'لا بيانات صحية في التحليلات', text: 'لا نرسل بيانات صحية أو هويات مرضى إلى منصات الإعلانات أو التحليلات.' },
  ], [
    { k: 'lock', title: 'Sensitive fields are encrypted', text: 'Sensitive fields such as identity numbers and contact details in requests are encrypted inside the database.' },
    { k: 'roles', title: 'Access by role', text: 'Each team member sees only what their role needs, and administrative roles need an extra verification step.' },
    { k: 'audit', title: 'An audit trail', text: 'Status changes, assignment and exports are recorded with who did them and when, with no personal data in the log.' },
    { k: 'consent', title: 'Patient consent', text: 'Sharing records, results and marketing messages needs explicit consent that can be withdrawn.' },
    { k: 'sign', title: 'Signed connections between systems', text: 'The connection between your workspace and the Kiorly marketplace is signed with secret keys and rate limited, and each product has its own database.' },
    { k: 'phi', title: 'No health data in analytics', text: 'We do not send health data or patient identities to advertising or analytics platforms.' },
  ]),
  note: t('لا نعلن شهادة امتثال لم نحصل عليها. لمعرفة موقع استضافة البيانات وسياسة الاحتفاظ تواصل معنا.', 'We announce no compliance certificate we do not hold. To learn where data is hosted and the retention policy, contact us.'),
};

export const PLANS = {
  title: t('الباقات والأسعار', 'Plans and pricing'),
  lead: t('نعرض الأسعار المنشورة كما تحددها كيورلي. ما لم يُنشر له سعر نقول ذلك، ونعطيك طريقة لمعرفة السعر.', 'We show the prices Kiorly has published. Where a price is not published we say so and give you a way to get it.'),
  /** only for a build with no plans endpoint, and inside <noscript>: it states what is true, never "coming soon" */
  fallback: t('تواصل معنا لمعرفة الأسعار المتاحة.', 'Contact us to learn the available prices.'),
  contact: t('تواصل معنا', 'Contact us'),
  ask: t('اطلب عرض سعر', 'Request a quote'),
  enterCost: t('أدخل تكلفة شهرية تقديرية', 'Enter an estimated monthly cost'),
  maxViable: t('احسب أقصى اشتراك مجدٍ', 'Work out the maximum worthwhile subscription'),
  quoteOnlyLead: t('لا توجد باقة منشورة لهذا المنتج. الحقل الفارغ يعني أن التكلفة غير معروفة، وليست مجانية.', 'No plan is published for this product. A blank cost means unknown, never free.'),
  choose: t('اختر هذه الباقة', 'Choose this plan'),
  chosen: t('تم اختيار هذه الباقة', 'Selected'),
  tabs: t('منتجات الباقات', 'Products'),
  modules: t(
    { clinic: 'العيادة', pharmacy: 'الصيدلية', lab: 'المعمل', radiology: 'مركز الأشعة', dental: 'الأسنان', nurse: 'التمريض' },
    { clinic: 'Clinic', pharmacy: 'Pharmacy', lab: 'Lab', radiology: 'Radiology', dental: 'Dental', nurse: 'Nursing' },
  ),
  loading: t('جارٍ تحميل الباقات', 'Loading plans'),
  tbd: t('السعر غير منشور بعد. تواصل معنا لمعرفته.', 'Price not published yet. Contact us to learn it.'),
  quote: t('السعر بعرض خاص. اطلب عرض سعر.', 'Priced by quote. Request a quote.'),
  noCadence: t('لا يوجد سعر منشور لهذه الفترة. اطلب عرض سعر.', 'No published price for this billing period. Request a quote.'),
  includes: t('تشمل', 'Includes'),
  free: t('مجانا', 'Free'),
  unavailable: t('تعذر عرض باقات هذا المنتج الآن. حاول مرة أخرى أو تواصل معنا.', 'We cannot show this product\'s plans right now. Try again or contact us.'),
  noPlans: t('لا توجد باقات منشورة لهذا المنتج.', 'No plans are published for this product.'),
  emptyAll: t('لا توجد باقات منشورة الآن. تواصل معنا لمعرفة الأسعار المتاحة.', 'No plans are published right now. Contact us to learn the available prices.'),
  failed: t('تعذر تحميل الباقات.', 'We could not load the plans.'),
  timedOut: t('استغرق تحميل الباقات وقتا أطول من المعتاد.', 'Loading the plans took longer than usual.'),
  retry: t('إعادة المحاولة', 'Try again'),
  stale: t('هذه آخر باقات حملناها في {when}. قد تكون تغيرت.', 'These are the last plans we loaded, at {when}. They may have changed.'),
  /** each form gets the count in `{n}` (CLDR categories; Arabic has six) */
  more: t(
    { zero: 'لا مزايا إضافية', one: 'عرض ميزة إضافية واحدة', two: 'عرض ميزتين إضافيتين', few: 'عرض {n} مزايا إضافية', many: 'عرض {n} ميزة إضافية', other: 'عرض {n} ميزة إضافية' },
    { one: 'Show {n} more feature', other: 'Show {n} more features' },
  ),
  compare: t('قارن الباقات', 'Compare plans'), feature: t('الميزة', 'Feature'), yes: t('متاحة', 'Included'), no: t('غير متاحة', 'Not included'),
  marketNote: t('الأسعار ب{currency} في {market}.', 'Prices are in {currency} for {market}.'),
  cadenceLabel: t('فترة الدفع', 'Billing period'), monthly: t('شهريًا', 'Monthly'), annual: t('سنويًا', 'Annual'),
  perMonth: t('شهريًا', 'month'), perYear: t('سنويًا', 'year'), perClinic: t('لكل عيادة', 'per clinic'), perClinician: t('لكل طبيب', 'per clinician'), perPharmacy: t('لكل صيدلية', 'per pharmacy'), perLab: t('لكل معمل', 'per lab'),
  perCentre: t('لكل مركز', 'per centre'), perPractice: t('لكل عيادة أسنان', 'per practice'), perNursing: t('لكل جهة تمريض', 'per provider'),
  effective: t('أي {amount} شهريًا', 'about {amount} a month'),
  saving: t('توفير {amount} ({pct}) مقارنة بالدفع الشهري', 'Save {amount} ({pct}) compared with paying monthly'),
  included: t('الأطباء المشمولون', 'Clinicians included'), extra: t('طبيب إضافي', 'Extra clinician'),
  chargesTitle: t('تكاليف لا يشملها سعر الباقة', 'Costs the plan price does not include'),
  chargesLead: t('لا ننشر رقما لما لم يُعتمد بعد. يُذكر كل بند في عرض السعر قبل أي التزام.', 'We publish no figure for anything not yet approved. Each item is stated in the quote before any commitment.'),
  chargesValue: t('يُحدد في عرض السعر', 'Stated in the quote'),
  charges: t(
    ['الإعداد والنقل من نظامك الحالي', 'تكلفة الرسائل', 'الدعم', 'التدريب', 'فترة التجربة', 'الضرائب المطبقة', 'الإلغاء', 'التجديد', 'الانتقال إلى باقة أقل', 'تصدير بياناتك', 'العمولة', 'رسوم الدفع', 'طبيب أو فرع أو مساعد إضافي'],
    ['Setup and migration from your current system', 'Message costs', 'Support', 'Training', 'Trial terms', 'Applicable taxes', 'Cancellation', 'Renewal', 'Downgrading', 'Exporting your data', 'Commission', 'Payment fees', 'Extra doctors, branches or assistants'],
  ),
  offerNew: t('للمشتركين الجدد فقط', 'for new subscribers only'),
  selectedTitle: t('الباقة التي اخترتها', 'Your selected plan'),
  selectedNone: t('', ''),
  continue: t('متابعة إلى التسجيل', 'Continue to registration'),
  clear: t('إلغاء الاختيار', 'Clear selection'),
  gone: t('الباقة المطلوبة لم تعد متاحة. اختر من الباقات المعروضة.', 'The requested plan is no longer available. Choose from the plans shown.'),
  countryNote: t('الأسعار المعروضة لسوق {market}.', 'The prices shown are for {market}.'),
};

export const FAQ = {
  title: t('أسئلة شائعة', 'Frequently asked questions'),
  items: t([
    { q: 'هل أحتاج إلى سوق كيورلي لاستخدام كيورلي؟', a: 'لا. كيورلي يعمل كاملا بمفرده. الربط بسوق كيورلي خيار تضيفه حين تريد.' },
    { q: 'هل أستطيع الربط بسوق كيورلي لاحقا؟', a: 'نعم. تبدأ بنظام إدارة المنشأة فقط ثم تطلب استقبال حجوزات كيورلي، وبياناتك تبقى كما هي. الربط يمر بمراجعة وتحقق.' },
    { q: 'ماذا يحدث لبياناتي ومرضاي؟', a: 'بياناتك داخل مساحة عملك. مشاركة أي سجل مع سوق كيورلي أو غيره تتطلب موافقة المريض، ويمكنك التحكم في ما يُتاح.' },
    { q: 'كم تبلغ الرسوم والعمولة؟', a: 'الأسعار المنشورة في قسم الباقات. ما لم يُنشر له سعر نقول ذلك ونعرض عليك عرض سعر. العمولة والرسوم تحددها الإدارة وتُعرض عليك قبل أي التزام.' },
    { q: 'هل يعمل بالعربية؟', a: 'نعم. كل الواجهات بالعربية والإنجليزية مع دعم الكتابة من اليمين إلى اليسار.' },
    { q: 'هل أحتاج أجهزة خاصة؟', a: 'لا. يعمل على الحاسوب والهاتف من المتصفح، ويمكن لفريقك استخدام تطبيق كيورلي على الهاتف.' },
    { q: 'هل يمكن نقل بياناتي من برنامجي الحالي؟', a: 'اذكر برنامجك الحالي في النموذج وسنراجع معك خيارات النقل. لا نعد بتوقيت قبل مراجعة حالتك.' },
    { q: 'ما الذي يحدث بعد إرسال الطلب؟', a: 'تحصل على رقم مرجعي، ثم يراجع فريقنا طلبك ويتواصل معك بالوسيلة التي اخترتها، ثم نبدأ الانضمام خطوة بخطوة.' },
    { q: 'هل بياناتي في النموذج آمنة؟', a: 'بيانات التواصل وأرقام التراخيص مشفرة، ولا نتحقق من أرقام التراخيص لدى أي جهة. التفاصيل في صفحة الخصوصية.' },
  ], [
    { q: 'Do I need the marketplace to use Kiorly?', a: 'No. Kiorly works fully on its own. Connecting to the Kiorly marketplace is an option you add when you want it.' },
    { q: 'Can I connect to the Kiorly marketplace later?', a: 'Yes. You start standalone and ask to connect later; your data stays as it is. Connecting goes through a review and verification.' },
    { q: 'What happens to my data and my patients?', a: 'Your data lives in your own workspace. Sharing any record with the marketplace or anyone else needs the patient\'s consent, and you control what is made available.' },
    { q: 'How much are the fees and the commission?', a: 'Published prices are in the plans section. Where a price is not published we say so and offer a quote. Commission and fees are set by management and shown to you before any commitment.' },
    { q: 'Does it work in Arabic?', a: 'Yes. Every screen is in Arabic and English, with right-to-left support.' },
    { q: 'Do I need special equipment?', a: 'No. It runs in a browser on a computer or a phone, and your team can use the Kiorly app on their phones.' },
    { q: 'Can I move my data from my current software?', a: 'Tell us your current software in the form and we will review the options with you. We promise no timing before reviewing your case.' },
    { q: 'What happens after I send the request?', a: 'You get a reference number, our team reviews your request and contacts you through the channel you chose, and we then start onboarding step by step.' },
    { q: 'Is the data I enter in the form safe?', a: 'Contact details and licence numbers are encrypted, and we do not check licence numbers with any authority. Details are on the privacy page.' },
  ]),
};

export const JOIN = {
  title: t('انضم إلى كيورلي', 'Join Kiorly'),
  lead: t('أخبرنا عن عملك في خمس خطوات قصيرة. لا يستغرق الأمر أكثر من بضع دقائق.', 'Tell us about your work in five short steps. It takes only a few minutes.'),
  choose: t('كيف تريد الانضمام؟', 'How do you want to join?'),
  noscript: t('نموذج الانضمام يحتاج إلى جافاسكربت. فعّله أو راسلنا مباشرة.', 'The join form needs JavaScript. Please enable it, or contact us directly.'),
  mockBanner: t('نسخة تجريبية: النموذج يتحقق من البيانات لكنه لا يرسل شيئا.', 'Preview: the form validates your answers but sends nothing.'),
};

export const FOOT = {
  line: t('كيورلي للأعمال', 'Kiorly for Business'), blurb: t('منتجات كيورلي: كيورلي كلينيك وكيورلي للأسنان وكيورلي فارماسي وكيورلي لاب وكيورلي راديولوجي وكيورلي للتمريض.', 'Kiorly Clinic, Kiorly Dental, Kiorly Pharmacy, Kiorly Lab, Kiorly Radiology and Kiorly Nurse.'),
  contact: t('تواصل', 'Contact'), sections: t('الأقسام', 'Sections'), preview: t('بيئة اختبار. لا تُدخل بيانات حقيقية.', 'Test environment. Do not enter real data.'),
  legal: t('الثقة والسياسات', 'Trust and policies'),
};
export const COMMON = {
  notFoundTitle: t('الصفحة غير موجودة', 'Page not found'), notFoundText: t('هذه الصفحة غير موجودة.', 'This page does not exist.'), backHome: t('العودة إلى الرئيسية', 'Back to the home page'),
  chooser: t('اختر اللغة', 'Choose your language'), previewBanner: FOOT.preview,
};

