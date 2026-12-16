/**
 * Partner and enterprise pages. Surgical, hospital, travel and professional-calendar work is in preview: the pages say so and promise no availability,
 * result or saving. Calendar and dashboard content is synthetic and labelled on screen. Arabic needs a native review.
 */
import type { L10n } from '../config';
import { withCopy } from '../i18n/t';
import type { Pair, DemoTab } from './types';

export type Block =
  | { kind: 'cards'; id: string; title: string; lead?: string; items: Pair[] }
  | { kind: 'chips'; id: string; title: string; lead?: string; items: string[]; note?: string }
  | { kind: 'flow'; id: string; title: string; lead?: string; items: string[]; note?: string; prism?: boolean }
  | { kind: 'orbit'; id: string; title: string; lead?: string; label: string; bodies: { name: string; note: string }[] }
  | { kind: 'week'; id: string; title: string; lead?: string; days: string[]; rows: [string, string[]][]; note: string }
  | { kind: 'dashboard'; id: string; title: string; tabs: DemoTab[] }
  | { kind: 'links'; id: string; title: string; lead?: string; items: [slug: string, label: string][] }
  | { kind: 'twinlit'; id: string; title: string; lead?: string }
  | { kind: 'twin3d'; id: string; family: 'sagitta' | 'sulcara'; title: string; lead?: string }
  | { kind: 'advisor'; id: string; title: string; label: string; note: string; prompts: { label: string; reply: string }[] }
  | { kind: 'calculator'; id: string; title: string; price: string; volume: string; cost: string; fixed: string; capacity: string; revenue: string; margin: string; result: string; baseline: string; change: string; less: string; more: string; capped: string; note: string };
export interface SolutionCopy { name: string; title: string; description: string; h1: string; lead: string; blocks: Block[]; faq: Pair[] }
export interface SolutionPage { slug: string; icon: string; preview: boolean; join: { module: string; type: string }; copy: L10n<SolutionCopy> }

const tab = (name: string, kpis: [string, number, string?][], chart: [string, number[], string[]], items: [string, string][]): DemoTab =>
  ({ name, kpis: kpis.map(([label, value, unit]) => ({ label, value, ...(unit ? { unit } : {}) })), chart: { title: chart[0], points: chart[1], axis: chart[2] }, items: items.map(([title, state]) => ({ title, state })) });
const M_EN = ['May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']; const M_AR = ['مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر'];

type RawSolution = Omit<SolutionPage, 'copy'> & { copy: { ar: SolutionCopy; en: SolutionCopy } };
export const SOLUTIONS: SolutionPage[] = ([
  { slug: 'hospitals', icon: 'enterprise', preview: true, join: { module: 'ENTERPRISE', type: 'HOSPITAL' }, copy: {
    ar: { name: 'شركاء المستشفيات', title: 'كيورلي للمستشفيات الشريكة', description: 'مساحة عمل للمستشفى الشريك: الحالات والعروض وحجز الموارد والتسوية. لا تستبدل نظام المستشفى.',
      h1: 'مساحة شراكة للمستشفى', lead: 'بنية تشغيل وتكامل لحالات الشركاء. ليست بديلا عن نظام معلومات المستشفى.',
      blocks: [
        { kind: 'cards', id: 'identity', title: 'منشأة واحدة، هوية واحدة', items: [['هوية موحدة للمنشأة', 'فروع متعددة تحت كيان واحد.'], ['ممارسون موثقون', 'انتماءات الأطباء للمستشفى مسجلة ومحددة المدة.'], ['صلاحيات إجرائية', 'لكل طبيب ما يحق له إجراؤه في هذه المنشأة تحديدا.']] },
        { kind: 'flow', id: 'case', title: 'مسار الحالة', items: ['استلام الحالة', 'عرض السعر', 'حجز الغرفة والفريق', 'تنسيق المريض', 'إثبات الإتمام', 'التسوية المالية'], note: 'كل خطوة لها مالك وأثر مسجل.' },
        { kind: 'cards', id: 'protect', title: 'حماية الإيراد', items: [['عرض سعر محفوظ', 'ما اتفق عليه لا يتغير دون أثر.'], ['إتمام بأدلة من الأطراف', 'لا تسوية على كلمة طرف واحد.'], ['مطابقة', 'ما استحق وما حصّل في مكان واحد.']] },
      ],
      faq: [['هل تحل كيورلي محل نظام المستشفى؟', 'لا. هي طبقة شراكة وتكامل.'], ['هل هي متاحة الآن؟', 'هي في مرحلة المعاينة. تواصل معنا.']] },
    en: { name: 'Hospital partners', title: 'Kiorly for partner hospitals', description: 'A partner workspace for hospitals: cases, quotations, resource reservations and reconciliation. It does not replace your hospital system.',
      h1: 'A partnership workspace for your hospital', lead: 'Operating and integration infrastructure for partner cases. It is not a replacement for your hospital information system.',
      blocks: [
        { kind: 'cards', id: 'identity', title: 'One facility, one identity', items: [['A single facility identity', 'Several branches under one organisation.'], ['Verified practitioners', 'Each doctor’s affiliation with the hospital is recorded and dated.'], ['Procedure privileges', 'What each doctor may do at this facility, specifically.']] },
        { kind: 'flow', id: 'case', title: 'The case journey', items: ['Case received', 'Quotation', 'Room and team reserved', 'Patient coordination', 'Completion evidence', 'Reconciliation'], note: 'Every step has an owner and leaves a record.' },
        { kind: 'cards', id: 'protect', title: 'Revenue protection', items: [['A quotation that holds', 'What was agreed does not change without a trace.'], ['Completion with evidence', 'No settlement on one party’s word.'], ['Reconciliation', 'What is due and what was collected, in one place.']] },
      ],
      faq: [['Does Kiorly replace our hospital system?', 'No. It is a partnership and integration layer.'], ['Is it available now?', 'It is in preview. Talk to us.']] },
  } },
  { slug: 'surgical-partners', icon: 'surgical', preview: true, join: { module: 'ENTERPRISE', type: 'PHYSICIAN' }, copy: {
    ar: { name: 'شركاء الجراحة', title: 'كيورلي للجراحين وشركاء الجراحة', description: 'جراح واحد بهوية مهنية واحدة، عبر عيادات ومستشفيات وشركات سفر علاجي، وكل علاقة مستقلة.',
      h1: 'جراح واحد، علاقات كثيرة، كل منها مستقلة', lead: 'هوية مهنية واحدة موثقة، وانتماءات وصلاحيات واتفاقات تجارية منفصلة لكل جهة.',
      blocks: [
        { kind: 'orbit', id: 'network', title: 'شبكة الجراح', label: 'رسم توضيحي لجراح واحد حوله أربع جهات', bodies: [{ name: 'العيادات', note: 'انتماء لكل عيادة' }, { name: 'المستشفيات', note: 'صلاحيات لكل منشأة' }, { name: 'شركات السفر العلاجي', note: 'اتفاق لكل شركة' }, { name: 'التقويم', note: 'تنسيق الأوقات' }] },
        { kind: 'cards', id: 'rules', title: 'قواعد العلاقة', items: [['هوية واحدة', 'لا يعاد إنشاء الجراح عند كل جهة.'], ['صلاحيات محلية', 'ما يحق له في مستشفى لا ينتقل تلقائيا لآخر.'], ['تجارة منفصلة', 'لا ترى جهة اتفاقك مع أخرى.']] },
        { kind: 'flow', id: 'case', title: 'من الاستفسار إلى المتابعة', items: ['الاستفسار', 'التقييم', 'العرض', 'الموعد', 'الإجراء', 'المتابعة'] },
      ],
      faq: [['هل تضمن كيورلي توافر المواعيد خارج المنظومة؟', 'لا. التنسيق يشمل الأنظمة المشاركة فقط.'], ['هل هناك رسوم إحالة؟', 'لا نعلن أي رسوم لم تعتمد قانونيا.']] },
    en: { name: 'Surgical partners', title: 'Kiorly for surgeons and surgical partners', description: 'One surgeon with one professional identity across clinics, hospitals and medical travel companies, each relationship independent.',
      h1: 'One surgeon, many relationships, each independent', lead: 'One verified professional identity, with separate affiliations, privileges and commercial agreements for each organisation.',
      blocks: [
        { kind: 'orbit', id: 'network', title: 'The surgeon’s network', label: 'Illustration of one surgeon with four kinds of relationship around them', bodies: [{ name: 'Clinics', note: 'An affiliation each' }, { name: 'Hospitals', note: 'Privileges per facility' }, { name: 'Travel companies', note: 'An agreement each' }, { name: 'Calendar', note: 'Times coordinated' }] },
        { kind: 'cards', id: 'rules', title: 'How the relationships work', items: [['One identity', 'The surgeon is not re-created at each organisation.'], ['Local privileges', 'What is allowed at one hospital does not carry to another.'], ['Separate terms', 'No organisation sees your agreement with another.']] },
        { kind: 'flow', id: 'case', title: 'From inquiry to follow-up', items: ['Inquiry', 'Assessment', 'Quotation', 'Date', 'Procedure', 'Follow-up'] },
      ],
      faq: [['Does Kiorly guarantee availability outside participating systems?', 'No. Coordination covers participating systems only.'], ['Are there referral fees?', 'We advertise no fee that has not been legally approved.']] },
  } },
  { slug: 'medical-tourism', icon: 'discover', preview: true, join: { module: 'ENTERPRISE', type: 'OTHER' }, copy: {
    ar: { name: 'السفر العلاجي', title: 'كيورلي لشركات السياحة العلاجية', description: 'برنامج تشغيل لشركتك: العملاء والحالات والشركاء والباقات والأموال. كيورلي شريك تقني لا منافس.',
      h1: 'شغّل شركة السفر العلاجي بصورة كاملة', lead: 'كيورلي شريك تقني. الفنادق والسيارات والسائقون وعمليات السفر ملك لشركتك أو مورديك.',
      blocks: [
        { kind: 'chips', id: 'capabilities', title: 'ما تديره', items: ['العملاء والاستفسارات', 'علاقات الأطباء والمستشفيات', 'الاتفاقات التجارية', 'بناء الباقات وعروض الأسعار', 'خط سير الرحلة', 'الاستقبال والإقامة والنقل', 'المترجمون والمنسقون', 'المصروفات والمستحقات', 'ربحية الباقة والتسوية'] },
        { kind: 'flow', id: 'model', title: 'النموذج خفيف الأصول', items: ['المريض الدولي', 'سوق كيورلي (اختياري)', 'شركتك بعلامتها', 'شركاء طبيون وموردو سفر معتمدون'], note: 'تحتفظ بعملائك الخاصين وأسعار مورديك. يمكنك العمل دون السوق.' },
        { kind: 'dashboard', id: 'dashboard', title: 'لوحة الشركة', tabs: [
          tab('الحالات', [['استفسارات نشطة', 34], ['وصول هذا الأسبوع', 5], ['إجراءات قادمة', 7]], ['استفسارات تحولت إلى حالات (أرقام توضيحية)', [6, 8, 9, 7, 11, 12], M_AR], [['حالة تجريبية أ', 'تأكيد الإقامة'], ['حالة تجريبية ب', 'نقل من المطار'], ['حالة تجريبية ج', 'استثناء يحتاج قرارا']]),
          tab('المال', [['مستحقات من العملاء', 12], ['التزامات للموردين', 9], ['هامش الباقة', 18, '٪']], ['هامش المساهمة (أرقام توضيحية)', [14, 16, 15, 19, 17, 18], M_AR], [['باقة تجريبية 1', 'رابحة'], ['باقة تجريبية 2', 'تحت المراجعة']])] },
      ],
      faq: [['هل تنافسني كيورلي على تشغيل الرحلات؟', 'لا. نقدم البرنامج والوصول الاختياري للسوق.'], ['هل يلزمني السوق؟', 'لا، يمكنك العمل مستقلا.']] },
    en: { name: 'Medical travel', title: 'Kiorly for medical travel companies', description: 'Operating software for your agency: customers, cases, partners, packages and money. Kiorly is a technology partner, not a competitor.',
      h1: 'Run your medical travel company end to end', lead: 'Kiorly is a technology partner. Hotels, vehicles, drivers and travel operations belong to you or your suppliers.',
      blocks: [
        { kind: 'chips', id: 'capabilities', title: 'What you manage', items: ['Customers and inquiries', 'Doctor and hospital relationships', 'Commercial agreements', 'Package builder and quotations', 'Itineraries', 'Reception, accommodation and transport', 'Interpreters and coordinators', 'Expenses and receivables', 'Package profit and reconciliation'] },
        { kind: 'flow', id: 'model', title: 'The asset-light model', items: ['International patient', 'Kiorly marketplace (optional)', 'Your company, your brand', 'Authorised medical and travel partners'], note: 'You keep your private customers and supplier prices. You can work without the marketplace.' },
        { kind: 'dashboard', id: 'dashboard', title: 'The agency dashboard', tabs: [
          tab('Cases', [['Active inquiries', 34], ['Arriving this week', 5], ['Procedures ahead', 7]], ['Inquiries that became cases (example figures)', [6, 8, 9, 7, 11, 12], M_EN], [['Demo case A', 'Hotel to confirm'], ['Demo case B', 'Airport pick-up'], ['Demo case C', 'Exception to decide']]),
          tab('Money', [['Customer receivables', 12], ['Supplier liabilities', 9], ['Package margin', 18, '%']], ['Contribution margin (example figures)', [14, 16, 15, 19, 17, 18], M_EN], [['Demo package 1', 'Profitable'], ['Demo package 2', 'Under review']])] },
      ],
      faq: [['Will Kiorly compete with me on travel operations?', 'No. We provide software and optional marketplace access.'], ['Must I join the marketplace?', 'No, you can work on your own.']] },
  } },
  { slug: 'professionals', icon: 'roles', preview: true, join: { module: 'CLINIC', type: 'PHYSICIAN' }, copy: {
    ar: { name: 'الممارسون الصحيون', title: 'كيورلي للأطباء والممارسين الصحيين', description: 'هوية مهنية واحدة وانتماءات متعددة وتقويم يجمع التزاماتك داخل المنظومة.',
      h1: 'حياتك المهنية في مكان واحد', lead: 'للأطباء والجراحين وأطباء الأسنان والتمريض والصيادلة وغيرهم من المؤهلين.',
      blocks: [
        { kind: 'cards', id: 'identity', title: 'ما يجمعه حسابك', items: [['هوية مهنية', 'مؤهلاتك وانتماءاتك مع كل منشأة.'], ['تبديل آمن للأدوار', 'لكل مساحة عمل صلاحياتها.'], ['المهام والمستحقات', 'ما عليك وما لك عبر جهاتك.']] },
        { kind: 'week', id: 'calendar', title: 'التقويم الموحد', lead: 'ترى انشغالك دون كشف تفاصيل المرضى.', days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'], rows: [['صباحا', ['عيادتك', 'مستشفى', 'عيادتك', 'جراحة', 'عيادة أخرى']], ['ظهرا', ['متاح', 'مستشفى', 'استشارة عن بعد', 'جراحة', 'متاح']], ['مساء', ['عيادة أخرى', 'وقت خاص', 'عيادتك', 'متاح', 'حالة سفر علاجي']]], note: 'مثال توضيحي. لا يمكن ضمان رؤية الحجوزات خارج الأنظمة المشاركة.' },
      ],
      faq: [['هل يرى أحد أسماء مرضاي من جهة أخرى؟', 'لا. تظهر حالة الانشغال فقط.'], ['هل لي ملف عام؟', 'الملف العام اختياري وبعد التحقق.']] },
    en: { name: 'Healthcare professionals', title: 'Kiorly for doctors and healthcare professionals', description: 'One professional identity, several affiliations and a calendar that gathers your commitments inside the platform.',
      h1: 'Your professional life in one place', lead: 'For doctors, surgeons, dentists, nurses, pharmacists and other qualified professionals.',
      blocks: [
        { kind: 'cards', id: 'identity', title: 'What your account gathers', items: [['Professional identity', 'Your credentials and your affiliation with each facility.'], ['Secure role switching', 'Each workspace keeps its own access.'], ['Tasks and earnings', 'What you owe and what you are owed across organisations.']] },
        { kind: 'week', id: 'calendar', title: 'One calendar', lead: 'You see when you are busy without exposing patient details.', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], rows: [['Morning', ['Own clinic', 'Hospital', 'Own clinic', 'Surgery', 'Other clinic']], ['Afternoon', ['Free', 'Hospital', 'Telemedicine', 'Surgery', 'Free']], ['Evening', ['Other clinic', 'Personal', 'Own clinic', 'Free', 'Travel case']]], note: 'Illustration. Bookings outside participating systems cannot be guaranteed to show.' },
      ],
      faq: [['Can another organisation see my patients’ names?', 'No. It sees only that you are busy.'], ['Do I get a public profile?', 'A public profile is optional and follows verification.']] },
  } },
  { slug: 'business-owners', icon: 'growth', preview: false, join: { module: 'ENTERPRISE', type: 'CHAIN' }, copy: {
    ar: { name: 'أصحاب الأعمال', title: 'كيورلي لأصحاب أكثر من نشاط صحي', description: 'حساب واحد لإدارة عيادة وصيدلية ومعمل وغيرها، مع موظفين وصلاحيات واشتراكات مستقلة.',
      h1: 'حساب واحد، وأكثر من نشاط', lead: 'كل نشاط له اشتراكه وموظفوه وصلاحياته، وأنت تنتقل بينها بأمان.',
      blocks: [
        { kind: 'chips', id: 'kinds', title: 'ما يمكن أن تملكه', items: ['عيادات', 'صيدليات', 'معامل', 'عيادات أسنان', 'مراكز أشعة', 'تمريض ورعاية منزلية'] },
        { kind: 'flow', id: 'add', prism: true, title: 'إضافة نشاط جديد', items: ['ادخل بحسابك', 'اختر النشاط الجديد', 'قدّم بياناته وترخيصه', 'يتم التحقق', 'تفتح مساحة العمل'], note: 'التحقق من هويتك لا يغني عن ترخيص كل نشاط.' },
        { kind: 'cards', id: 'separate', title: 'ما يبقى منفصلا', items: [['الموظفون', 'لكل منشأة فريقها.'], ['الصلاحيات', 'لا تنتقل من نشاط لآخر.'], ['الأموال', 'إيراد المنشأة ليس دخلا شخصيا.']] },
      ],
      faq: [['هل أحتاج حسابا لكل نشاط؟', 'لا، حساب واحد.'], ['هل تجمع التقارير المالية؟', 'للأنشطة التي يحق لك رؤيتها، وحسب الباقة.']] },
    en: { name: 'Business owners', title: 'Kiorly for owners of several healthcare businesses', description: 'One account for a clinic, a pharmacy, a lab and more, with separate staff, access and subscriptions.',
      h1: 'One account, more than one business', lead: 'Each business has its own subscription, staff and access, and you move between them safely.',
      blocks: [
        { kind: 'chips', id: 'kinds', title: 'What you may own', items: ['Clinics', 'Pharmacies', 'Laboratories', 'Dental practices', 'Imaging centres', 'Nursing and home care'] },
        { kind: 'flow', id: 'add', prism: true, title: 'Adding a business', items: ['Sign in', 'Choose the new business', 'Give its details and licence', 'It is verified', 'Its workspace opens'], note: 'Your verified identity does not replace each business’s own licence.' },
        { kind: 'cards', id: 'separate', title: 'What stays separate', items: [['Staff', 'Each facility has its own team.'], ['Access', 'It does not carry from one business to another.'], ['Money', 'A business’s revenue is not your personal income.']] },
      ],
      faq: [['Do I need an account per business?', 'No, one account.'], ['Are financial reports combined?', 'For businesses you are allowed to see, depending on the plan.']] },
  } },
  { slug: 'enterprise', icon: 'enterprise', preview: false, join: { module: 'ENTERPRISE', type: 'CHAIN' }, copy: {
    ar: { name: 'المؤسسات والسلاسل', title: 'كيورلي للمجموعات الطبية والسلاسل', description: 'هيكل المؤسسة والفروع والأدوار والاستحقاقات والتقارير المجمعة.',
      h1: 'كل الفروع على صورة واحدة', lead: 'للمجموعات الطبية والسلاسل والمنشآت متعددة الفروع والمنتجات.',
      blocks: [
        { kind: 'cards', id: 'org', title: 'كيف تنظم مؤسستك', items: [['هيكل المؤسسة', 'مجموعة ثم منشآت ثم فروع.'], ['أدوار وصلاحيات', 'حسب الدور والفرع.'], ['استحقاقات المنتجات', 'كل فرع بما يحتاجه.']] },
        { kind: 'chips', id: 'oversight', title: 'الإشراف والتشغيل', items: ['تقارير مالية مجمعة', 'التكاملات', 'نقل البيانات', 'سجل التدقيق', 'استمرارية العمل'], note: 'لا نعلن مستوى خدمة أو شهادة دون دليل معتمد.' },
      ],
      faq: [['هل تقدمون اتفاقية مستوى خدمة؟', 'تناقش في العقد، ولا نعلن أرقاما هنا.'], ['هل يمكن نقل بياناتنا؟', 'نعم بعد مراجعة صيغتها.']] },
    en: { name: 'Enterprise and chains', title: 'Kiorly for medical groups and chains', description: 'Organisation structure, branches, roles, entitlements and consolidated reporting.',
      h1: 'Every branch in one picture', lead: 'For medical groups, chains and organisations with several branches and products.',
      blocks: [
        { kind: 'cards', id: 'org', title: 'How your organisation is arranged', items: [['Hierarchy', 'Group, then facilities, then branches.'], ['Roles and access', 'By role and by branch.'], ['Product entitlements', 'Each branch gets what it needs.']] },
        { kind: 'chips', id: 'oversight', title: 'Oversight and operations', items: ['Consolidated financial reports', 'Integrations', 'Data migration', 'Audit trail', 'Business continuity'], note: 'We state no service level or certification without approved evidence.' },
      ],
      faq: [['Do you offer a service level agreement?', 'It is agreed in the contract; we publish no figures here.'], ['Can our data be migrated?', 'Yes, after a review of its format.']] },
  } },
] as RawSolution[]).map((p) => withCopy(p)) as SolutionPage[];
