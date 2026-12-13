import type { L10n } from './config';

const t = <T,>(ar: T, en: T): L10n<T> => ({ ar, en });

/** Scenario calculators on the pricing page (Depth Master 09 and 12.2). Arithmetic only; the result is always labelled a scenario. */
export const CALC = {
  title: t('احسب بنفسك', 'Work it out yourself'),
  lead: t('أرقام من افتراضاتك أنت. نحسبها هنا ولا نرسلها لأحد.', 'Numbers from your own assumptions. We work them out here and send them to no one.'),
  roiTitle: t('سيناريو العائد على الاشتراك', 'Subscription return scenario'),
  roiHelp: t('القيم الابتدائية أمثلة تغيّرها بما يناسب منشأتك.', 'The starting values are examples you change to fit your business.'),
  dailyAppointments: t('مواعيد في اليوم', 'Appointments a day'), operatingDays: t('أيام العمل في الشهر', 'Operating days a month'), fee: t('سعر الكشف', 'Fee per visit'),
  absencePct: t('نسبة التغيب الحالية %', 'Current absence rate %'), recoveryPct: t('نسبة التغيب التي تفترض استردادها %', 'Share of absences you assume you recover %'),
  adminHours: t('ساعات إدارية موفّرة في الشهر (اختياري)', 'Admin hours saved a month (optional)'), hourlyCost: t('تكلفة الساعة (اختياري)', 'Cost of an hour (optional)'),
  subscription: t('اشتراكك الشهري', 'Your monthly subscription'), extraCharges: t('رسوم شهرية أخرى (اختياري)', 'Other monthly charges (optional)'),
  subscriptionHint: t('اختر باقة أعلاه لتملأه، أو اكتب رقمك.', 'Choose a plan above to fill it, or type your own figure.'),
  scheduled: t('قيمة المواعيد المجدولة', 'Scheduled value'), atRisk: t('معرّضة للتغيب', 'At risk from absence'), recovered: t('مستردّة افتراضًا', 'Recovered, as assumed'),
  labor: t('وقت إداري موفّر', 'Admin time saved'), subscriptionLine: t('الاشتراك', 'Subscription'), extraLine: t('رسوم أخرى', 'Other charges'),
  net: t('الصافي في الشهر', 'Net a month'), netNoSub: t('الصافي في الشهر قبل أي اشتراك', 'Net a month before any subscription'),
  scenario: t('هذا سيناريو توضيحي من افتراضاتك. ليس وعدًا بربح ولا نتيجة مضمونة. القيمة المجدولة ليست إيرادًا محصّلًا.', 'This is an illustrative scenario from your assumptions. It is not a promise of profit or a guaranteed result. Scheduled value is not collected revenue.'),
  fix: t('صحّح الحقول المعلَّمة لنحسب.', 'Correct the marked fields and we will work it out.'),
  required: t('هذا الحقل مطلوب.', 'This field is required.'), invalid: t('أدخل رقمًا صحيحًا في الحدود المقبولة.', 'Enter a valid number within the accepted range.'),
  costTitle: t('تقدير تكلفة الباقة', 'Plan cost estimate'), costNeedPlan: t('اختر باقة منشورة السعر من القائمة أعلاه لنحسب تكلفتها.', 'Choose a plan with a published price above and we will work out its cost.'),
  clinicians: t('عدد الأطباء', 'Number of clinicians'), messages: t('رسائل في الشهر (افتراض)', 'Messages a month (assumption)'),
  planLine: t('سعر الباقة', 'Plan price'), extraClinicians: t('أطباء إضافيون', 'Extra clinicians'), totalLine: t('الإجمالي للفترة', 'Total for the period'), effectiveMonthly: t('ما يعادل شهريًا', 'Equivalent a month'),
  extraUnpriced: t('لا يوجد سعر منشور للطبيب الإضافي: يُذكر في عرض السعر.', 'No published price for an extra clinician: it is stated in the quote.'),
  quoteLead: t('لا نضع رقمًا لهذه البنود. يُذكر كل بند في عرض السعر قبل أي التزام:', 'We put no figure on these. Each is stated in the quote before any commitment:'),
  perPeriodMonthly: t('الفترة: شهريًا', 'Period: monthly'), perPeriodAnnual: t('الفترة: سنويًا', 'Period: annual'),
  quoteItems: t(
    { setup: 'التأسيس', migration: 'نقل البيانات', messages: 'تكلفة الرسائل', support: 'الدعم', training: 'التدريب', taxes: 'الضرائب المطبقة', payment: 'رسوم الدفع', commission: 'العمولة' },
    { setup: 'Setup', migration: 'Data migration', messages: 'Message costs', support: 'Support', training: 'Training', taxes: 'Applicable taxes', payment: 'Payment fees', commission: 'Commission' },
  ),
  pricingTitle: t('اختر الباقة المناسبة لمنشأتك', 'Choose the plan that fits your business'),
  pricingLead: t('اختر نوع منشأتك ثم فترة الدفع. الأسعار بالجنيه المصري. ما لم يُنشر سعره تطلب له عرض سعر.', 'Pick your type of business, then a billing period. Prices are in Egyptian pounds. Where no price is published, ask for a quote.'),
};
