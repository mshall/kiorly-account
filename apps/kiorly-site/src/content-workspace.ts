/**
 * The hero workspace: one illustrative day per product. Everything here is synthetic and labelled "Demo data" on screen; nothing is a customer,
 * a patient, a result or a performance claim. The drafted note is a scripted example (the assistant is not generally available). Arabic needs native review.
 */
import type { L10n } from './config';
import type { VerticalId } from './content-home';

import { t } from './i18n/t';

export interface Day { tab: string; title: string; stats: [number, string][]; listTitle: string; rows: [string, string, string][]; todoTitle: string; todos: string[]; draft: string }

export const WORKSPACE = {
  tabs: t('اختر المنتج لترى يوم عمله', 'Choose a product to see its day'),
  region: t('مثال تفاعلي لمساحة العمل، دون بيانات حقيقية', 'Interactive example workspace, no real data'),
  draftLabel: t('مثال لمسودة من المساعد، تراجعها أنت', 'Example assistant draft, for you to review'),
};

export const DAYS: Record<VerticalId, L10n<Day>> = {
  clinic: t<Day>(
    { tab: 'العيادة', title: 'يوم العيادة', stats: [[12, 'مواعيد اليوم'], [3, 'في الانتظار'], [2, 'نتائج للمراجعة']], listTitle: 'جدول الأطباء', rows: [['09:00', 'مريض تجريبي أ · متابعة', 'وصل'], ['09:20', 'مريض تجريبي ب · زيارة أولى', 'في الكشف'], ['09:40', 'مريض تجريبي ج · استشارة', 'محجوز']], todoTitle: 'مهام تنتظرك', todos: ['مراجعة نتيجة تحليل', 'توقيع ملاحظات زيارة'], draft: 'رسالة متابعة للمريض ب: موعد المراجعة بعد أسبوعين.' },
    { tab: 'Clinic', title: 'The clinic day', stats: [[12, 'Appointments'], [3, 'Waiting'], [2, 'Results to review']], listTitle: 'Doctor schedule', rows: [['09:00', 'Demo patient A · Follow-up', 'Arrived'], ['09:20', 'Demo patient B · First visit', 'In consultation'], ['09:40', 'Demo patient C · Consultation', 'Booked']], todoTitle: 'Waiting for you', todos: ['Review a lab result', 'Sign a visit note'], draft: 'Follow-up message for patient B: review visit in two weeks.' }),
  dental: t<Day>(
    { tab: 'الأسنان', title: 'يوم عيادة الأسنان', stats: [[8, 'مواعيد الكرسي'], [2, 'خطط علاج للمراجعة'], [4, 'متابعات مستحقة']], listTitle: 'جدول الكراسي', rows: [['10:00', 'كرسي 1 · فحص', 'جاهز'], ['10:30', 'كرسي 2 · حشو', 'قيد العلاج'], ['11:00', 'كرسي 1 · تنظيف', 'محجوز']], todoTitle: 'مهام تنتظرك', todos: ['تسجيل دورة تعقيم', 'طلب معمل الأسنان'], draft: 'ملخص خطة العلاج لمراجعتها مع المريض.' },
    { tab: 'Dental', title: 'The practice day', stats: [[8, 'Chair bookings'], [2, 'Plans to review'], [4, 'Recalls due']], listTitle: 'Chair schedule', rows: [['10:00', 'Chair 1 · Examination', 'Ready'], ['10:30', 'Chair 2 · Filling', 'In treatment'], ['11:00', 'Chair 1 · Cleaning', 'Booked']], todoTitle: 'Waiting for you', todos: ['Record a sterilization cycle', 'Send a dental lab order'], draft: 'Treatment plan summary to go through with the patient.' }),
  pharmacy: t<Day>(
    { tab: 'الصيدلية', title: 'طابور الصيدلية', stats: [[14, 'طلبات اليوم'], [3, 'وصفات للتحقق'], [5, 'أصناف منخفضة']], listTitle: 'الطلبات', rows: [['#101', 'استلام من الفرع', 'قيد التحقق'], ['#102', 'توصيل', 'جاهز'], ['#103', 'صرف جزئي', 'بانتظار المخزون']], todoTitle: 'مهام تنتظرك', todos: ['التحقق من وصفة', 'مراجعة تواريخ الانتهاء'], draft: 'رسالة للعميل: الطلب 102 جاهز للتوصيل.' },
    { tab: 'Pharmacy', title: 'The pharmacy queue', stats: [[14, 'Orders today'], [3, 'To verify'], [5, 'Low stock']], listTitle: 'Orders', rows: [['#101', 'Pickup at branch', 'Verifying'], ['#102', 'Delivery', 'Ready'], ['#103', 'Partial dispense', 'Awaiting stock']], todoTitle: 'Waiting for you', todos: ['Verify a prescription', 'Check expiry dates'], draft: 'Customer message: order 102 is ready for delivery.' }),
  lab: t<Day>(
    { tab: 'المعمل', title: 'مسار العينات', stats: [[26, 'عينات اليوم'], [6, 'قيد التشغيل'], [4, 'نتائج للاعتماد']], listTitle: 'العينات', rows: [['S-21', 'سحب منزلي', 'تم الجمع'], ['S-22', 'من العيادة', 'قيد التحليل'], ['S-23', 'عينة مرفوضة', 'إعادة سحب']], todoTitle: 'مهام تنتظرك', todos: ['اعتماد نتيجة', 'جدولة إعادة سحب'], draft: 'تعليمات تحضير إعادة السحب لمراجعتها.' },
    { tab: 'Lab', title: 'The sample pipeline', stats: [[26, 'Samples today'], [6, 'Processing'], [4, 'To validate']], listTitle: 'Samples', rows: [['S-21', 'Home collection', 'Collected'], ['S-22', 'From the clinic', 'Processing'], ['S-23', 'Sample rejected', 'Recollect']], todoTitle: 'Waiting for you', todos: ['Release a result', 'Book a recollection'], draft: 'Recollection instructions, for you to check.' }),
  radiology: t<Day>(
    { tab: 'الأشعة', title: 'قائمة العمل', stats: [[11, 'فحوصات اليوم'], [3, 'تقارير للقراءة'], [2, 'أجهزة']], listTitle: 'الفحوصات', rows: [['09:15', 'أشعة عادية', 'تم التصوير'], ['09:45', 'موجات صوتية', 'في الغرفة'], ['10:30', 'أشعة مقطعية', 'مجدول']], todoTitle: 'مهام تنتظرك', todos: ['اعتماد تقرير', 'تأكيد إحالة'], draft: 'خطاب إرسال التقرير للطبيب المحيل.' },
    { tab: 'Radiology', title: 'The imaging worklist', stats: [[11, 'Studies today'], [3, 'To report'], [2, 'Rooms']], listTitle: 'Studies', rows: [['09:15', 'X-ray', 'Acquired'], ['09:45', 'Ultrasound', 'In the room'], ['10:30', 'CT', 'Scheduled']], todoTitle: 'Waiting for you', todos: ['Sign off a report', 'Confirm a referral'], draft: 'Cover note returning the report to the referring doctor.' }),
  nurse: t<Day>(
    { tab: 'التمريض', title: 'زيارات اليوم', stats: [[6, 'زيارات'], [1, 'بانتظار القبول'], [2, 'للتوثيق']], listTitle: 'مسار اليوم', rows: [['08:30', 'زيارة منزلية · متابعة', 'تم الوصول'], ['10:00', 'زيارة منزلية · غيار', 'في الطريق'], ['12:00', 'زيارة منزلية · حقن', 'مقبولة']], todoTitle: 'مهام تنتظرك', todos: ['توثيق العلامات الحيوية', 'قبول زيارة جديدة'], draft: 'ملخص الزيارة للطبيب المعالج.' },
    { tab: 'Nursing', title: 'Today’s visits', stats: [[6, 'Visits'], [1, 'To accept'], [2, 'To document']], listTitle: 'The route', rows: [['08:30', 'Home visit · Follow-up', 'Checked in'], ['10:00', 'Home visit · Dressing', 'On the way'], ['12:00', 'Home visit · Injection', 'Accepted']], todoTitle: 'Waiting for you', todos: ['Record vital signs', 'Accept a new visit'], draft: 'Visit summary for the treating doctor.' }),
};
