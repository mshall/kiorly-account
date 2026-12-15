/**
 * Guided sandbox tasks for Pharmacy, Laboratory and Radiology (Depth Master 12.1, test T21; slice K2). Same rules as guided.ts: one 60-120 second task per sector on a
 * fictitious tenant, run in the visitor's browser, nothing sent off-device (local resume via guided-sandbox.ts), a labelled PREVIEW that is never integration proof. The people, items,
 * devices and amounts are invented. What each task cannot show, and where the real test is described, is stated on the task itself.
 * Types come from guided.ts (type-only import, so there is no runtime cycle); guided.ts registers these tasks.
 */
import type { L10n } from './config';
import type { Option, Row, Task } from './guided';

const t = <T,>(ar: T, en: T): L10n<T> => ({ ar, en });
const yes = (id: string, ar: string, en: string): Option => ({ id, label: t(ar, en) });

// ---- Pharmacy: route a test order from review through pickup or delivery ----------------------------------------------------------------
// Fictitious stock: test analgesic 10 on hand at 60 EGP; test antibiotic (prescription) 1 on hand at 90 EGP. The order asks for 2 and 2, so the shelf covers part of it.
const PH_BILLED = 2 * 60 + 1 * 90;
export const pharmacy: Task = {
  id: 'pharmacy', seconds: 95,
  name: t('الصيدلية', 'Pharmacy'),
  intro: t('صيدلية تجريبية وطلب وهمي لا تغطيه الأرفف كاملا. راجع الطلب ثم وجّهه للاستلام من الصيدلية أو التوصيل.', 'A fictitious pharmacy and a fictitious order the shelf cannot cover in full. Review it, then route it to pickup or delivery.'),
  steps: [
    { id: 'review', prompt: t('طلب جديد: عبوتان من مسكن تجريبي وعبوتان من مضاد حيوي تجريبي (بوصفة). راجع المخزون', 'A new order: 2 packs of a test analgesic and 2 packs of a test antibiotic (prescription). Review the stock'), options: [yes('go', 'اقبل ما تغطيه الأرفف', 'Accept what the shelf can cover')], consequence: () => t('حُجزت عبوتان من المسكن (المتاح 10 إلى 8). المضاد الحيوي متاح منه عبوة واحدة فقط: حُجزت وعُلّم الطلب "ملبّى جزئيا" وظهرت العبوة الناقصة للعميل.', 'Two analgesic packs are reserved (available 10 to 8). Only one antibiotic pack is on the shelf: it is reserved, the order is marked partly filled and the missing pack shows to the customer.') },
    { id: 'verify', prompt: t('المضاد الحيوي بوصفة: يعتمد الصيدلي الوصفة', 'The antibiotic needs a prescription: the pharmacist signs it off'), options: [yes('go', 'اعتماد الصيدلي', 'Pharmacist sign-off')], consequence: () => t('سُجّل اعتماد الصيدلي باسمه ووقته. من دونه لا يمكن تسليم المضاد الحيوي.', 'The pharmacist\'s sign-off is recorded with name and time. Without it the antibiotic cannot be handed over.') },
    { id: 'route', prompt: t('كيف يستلم العميل طلبه؟', 'How does the customer receive the order?'), options: [yes('pickup', 'استلام من الصيدلية', 'Pickup at the pharmacy'), yes('delivery', 'توصيل', 'Delivery')], consequence: (p) => p === 'delivery' ? t('أُضيف الطلب إلى جولة توصيل اليوم. الوحدات ما زالت محجوزة ولم تخرج من المخزون.', 'The order joined today\'s delivery run. The units are still reserved and have not left stock.') : t('الطلب جاهز للاستلام برمز عند الكاونتر. الوحدات ما زالت محجوزة ولم تخرج من المخزون.', 'The order is ready for pickup with a code at the counter. The units are still reserved and have not left stock.') },
    { id: 'handover', prompt: t('سلّم الطلب', 'Hand over the order'), options: [yes('go', 'تأكيد التسليم', 'Confirm the handover')], consequence: () => t('تم التسليم: خرجت الوحدات المحجوزة من المخزون (المسكن 10 إلى 8، المضاد 1 إلى 0)، وسُجّلت المدفوعات، وأُغلق الطلب. نقد التوصيل يُعدّ عند إغلاق الجولة.', 'Handed over: the reserved units left stock (analgesic 10 to 8, antibiotic 1 to 0), the payment is recorded and the order closes. A delivery\'s cash is counted when the run closes.') },
  ],
  rows: (p) => {
    const rows: Row[] = [];
    if (p.length >= 1) rows.push({ label: t('المسكن: المتاح', 'Analgesic: available'), value: t(p.length >= 4 ? '8 (بعد التسليم)' : '8 (2 محجوزة)', p.length >= 4 ? '8 (after handover)' : '8 (2 reserved)'), tone: 'info' });
    if (p.length >= 1) rows.push({ label: t('المضاد الحيوي: المتاح', 'Antibiotic: available'), value: t(p.length >= 4 ? '0 (نفد)' : '0 (1 محجوزة، 1 ناقصة)', p.length >= 4 ? '0 (sold out)' : '0 (1 reserved, 1 short)'), tone: 'wait' });
    if (p.length >= 1) rows.push({ label: t('حالة الطلب', 'Order status'), value: p.length >= 4 ? t('مسلّم جزئيا', 'Delivered in part') : t('ملبّى جزئيا', 'Partly filled'), tone: p.length >= 4 ? 'ok' : 'wait' });
    if (p.length >= 2) rows.push({ label: t('اعتماد الصيدلي', 'Pharmacist sign-off'), value: t('مسجّل', 'Recorded'), tone: 'ok' });
    if (p.length >= 3) rows.push({ label: t('التسليم', 'Fulfilment'), value: p[2] === 'delivery' ? t('جولة توصيل', 'Delivery run') : t('استلام من الصيدلية', 'Pickup'), tone: 'info' });
    return rows;
  },
  money: (p) => (p.length < 4 ? null : { billed: PH_BILLED, collected: PH_BILLED, outstanding: 0, refunded: 0 }),
  limits: t('لا تُظهر هذه المعاينة فرعين، ولا مبيعات مسجلة أثناء انقطاع الاتصال، ولا مرتجعا أو إلغاء يتقاطعان مع حجز قائم، ولا حساب نقد جولة التوصيل. هذه تُختبر على الخدمات الحقيقية.', 'This preview does not show two branches, sales rung up while offline, a return or a cancellation intersecting a live reservation, or the delivery run cash count. Those are tested on the real services.'),
  proof: t('الاختبار العميق: مطابقة الكميات المحجوزة والمتاحة بين فرعين عندما تتقاطع مبيعات غير متصلة وتلبية جزئية ومرتجع وإلغاء، دون خصم مكرر، مع توجيه الاستثناءات إلى الصيدلي.', 'Deep test: reserved and available quantities reconciled across two branches while offline sales, a partial fulfilment, a return and a cancellation intersect, with no duplicate deduction and exceptions routed to the pharmacist.'),
};

// ---- Laboratory: locate a synthetic order and follow its status to an approved example report ---------------------------------------------
export const lab: Task = {
  id: 'lab', seconds: 85,
  name: t('المعمل', 'Laboratory'),
  intro: t('طلب تحليل وهمي برقم SYN-1042. ابحث عنه وتتبّع حالته حتى يُعتمد تقرير مثال.', 'A fictitious lab order, SYN-1042. Find it and follow its status until an example report is approved.'),
  steps: [
    { id: 'find', prompt: t('ابحث عن الطلب الوهمي', 'Find the fictitious order'), options: [yes('barcode', 'امسح باركود العينة SYN-1042', 'Scan sample barcode SYN-1042'), yes('code', 'اكتب رقم الطلب SYN-1042', 'Type order number SYN-1042')], consequence: () => t('ظهر الطلب SYN-1042: تحليل سكر صائم، العينة سُحبت 08:10، الحالة "تم السحب".', 'Order SYN-1042 appears: a fasting glucose test, sample collected at 08:10, status "Collected".') },
    { id: 'receive', prompt: t('استلم العينة في المعمل بمسح ملصقها', 'Receive the sample at the lab by scanning its label'), options: [yes('go', 'امسح الملصق', 'Scan the label')], consequence: () => t('طابق الملصق العينة. سلسلة الحيازة تُظهر من سحبها ومن استلمها ومتى، والحالة "استُلمت".', 'The label matched the sample. The chain of custody shows who collected it, who received it and when; status "Received".') },
    { id: 'analyse', prompt: t('أدخل النتيجة وصادق عليها فنيا', 'Enter the result and validate it technically'), options: [yes('go', 'أدخل وصادق', 'Enter and validate')], consequence: () => t('أُدخلت النتيجة مرتين من شخصين وصودق عليها فنيا. الحالة "بانتظار الاعتماد" ولم يرها المريض بعد.', 'The result was entered twice by two people and validated technically. Status "Awaiting approval"; the patient cannot see it yet.') },
    { id: 'approve', prompt: t('المعتمد المرخّص يوقّع التقرير ويصدره', 'The authorised signatory signs and releases the report'), options: [yes('go', 'اعتمد وأصدر', 'Approve and release')], consequence: () => t('وُقّع الإصدار 1 من التقرير وأُصدر. يظهر الآن للمريض عبر رابط آمن، ولدى الطبيب المحيل إن كان له موافقة.', 'Version 1 of the report is signed and released. The patient now sees it through a secure link, and so does the referring doctor where there is consent.') },
    { id: 'view', prompt: t('افتح التقرير المعتمد (مثال)', 'Open the approved example report'), options: [yes('go', 'افتح التقرير', 'Open the report')], consequence: () => t('يعرض التقرير رمز تحقق ونسخته 1 واسم المعتمد التجريبي. من يمسح الرمز يرى أن التقرير حقيقي وأنه النسخة الحالية.', 'The report shows a verification code, version 1 and the test signatory\'s name. Anyone who checks the code sees that the report is genuine and is the current version.') },
  ],
  rows: (p) => {
    const status = ['', 'Collected', 'Received', 'Awaiting approval', 'Released', 'Released'][p.length]!;
    const statusAr = ['', 'تم السحب', 'استُلمت', 'بانتظار الاعتماد', 'صدر', 'صدر'][p.length]!;
    const rows: Row[] = [];
    if (p.length >= 1) rows.push({ label: t('حالة الطلب SYN-1042', 'Order SYN-1042 status'), value: t(statusAr, status), tone: p.length >= 4 ? 'ok' : 'wait' });
    if (p.length >= 2) rows.push({ label: t('سلسلة الحيازة', 'Chain of custody'), value: t('سُحبت ثم استُلمت', 'Collected then received'), tone: 'ok' });
    if (p.length >= 3) rows.push({ label: t('إدخال النتيجة', 'Result entry'), value: t('مرتان، صودق عليها', 'Entered twice, validated'), tone: 'ok' });
    if (p.length >= 4) rows.push({ label: t('التقرير', 'Report'), value: t('الإصدار 1، موقّع ومُصدر', 'Version 1, signed and released'), tone: 'ok' });
    if (p.length >= 5) rows.push({ label: t('ما تراه الجهات', 'What recipients see'), value: t('الإصدار 1 هو الحالي', 'Version 1 is the current one'), tone: 'info' });
    return rows;
  },
  limits: t('لا تُظهر هذه المعاينة زيارة سحب منزلية متأخرة أعيد إسنادها، ولا تقريرا صدر ثم صُحّح، ولا ما تراه كل جهة بعد التصحيح. هذه تُختبر على الخدمات الحقيقية.', 'This preview does not show a late home-collection visit being reassigned, a released report being corrected, or what each recipient sees after the correction. Those are tested on the real services.'),
  proof: t('الاختبار العميق: تأخّر زيارة سحب وإعادة إسنادها، وتصحيح تقرير مُصدر لإصدار 2، وتوقّف الرابط القديم للمريض عند إصدار التصحيح، وإشعار تصحيح واحد، واعتماد من صحّح النتيجة. لا يوجد بعد إقرار استلام من الجهة المستلمة.', 'Deep test: a late collection visit reassigned, a released report corrected to version 2, the patient\'s old link stopping when the correction is released, one correction notice, and the signatory who validated the correction on record. A recipient read-receipt does not exist yet.'),
};

// ---- Radiology: choose a device and schedule a sample referral --------------------------------------------------------------------------
const RA_FEE = 400;
export const radiology: Task = {
  id: 'radiology', seconds: 80,
  name: t('الأشعة', 'Radiology'),
  intro: t('مركز أشعة تجريبي وإحالة وهمية لسونار البطن. اختر الجهاز وحدّد الموعد، ثم شاهد ما يحدث عند تعطل الجهاز.', 'A fictitious imaging centre and a fictitious referral for an abdominal ultrasound. Choose the device and schedule it, then see what happens when the device fails.'),
  steps: [
    { id: 'referral', prompt: t('وصلت إحالة من طبيب (وهمي). تأكد أنها مكتملة', 'A referral arrived from a (fictitious) doctor. Check it is complete'), options: [yes('go', 'راجع الإحالة', 'Check the referral')], consequence: () => t('الإحالة مكتملة: بيانات المريض والمبرر السريري والأولوية ومرجع يمكن التحقق منه. رُبطت بخدمة سونار البطن.', 'The referral is complete: patient details, clinical indication, priority and a verifiable reference. It is matched to the abdominal ultrasound service.') },
    { id: 'device', prompt: t('اختر الجهاز', 'Choose the device'), options: [yes('room1', 'غرفة السونار 1', 'Ultrasound room 1'), yes('room2', 'غرفة السونار 2 (صيانة مخططة حتى 12:00)', 'Ultrasound room 2 (planned maintenance until 12:00)')], consequence: (p) => p === 'room2' ? t('الغرفة 2 في صيانة مخططة حتى 12:00، لذلك أول موعد متاح عليها 12:30.', 'Room 2 is under planned maintenance until 12:00, so its first free slot is 12:30.') : t('الغرفة 1 لديها موعد حر مدته 30 دقيقة عند 10:00.', 'Room 1 has a free 30-minute slot at 10:00.') },
    { id: 'schedule', prompt: t('أكّد الموعد', 'Confirm the appointment'), options: [yes('go', 'أكّد الحجز', 'Confirm the booking')], consequence: () => t(`تم الحجز وحُجز الموعد على هذا الجهاز وحده، وأُنشئ سجل دفع بقيمة ${RA_FEE} ج.م غير مدفوع حتى يحصّله الاستقبال.`, `Booked: the slot is held on that device only, and an unpaid payment record of ${RA_FEE} EGP exists until reception collects it.`) },
    { id: 'move', prompt: t('تعطل الجهاز المختار. انقل الحجز', 'The device you chose has broken down. Move the booking'), options: [yes('other', 'إلى الغرفة الأخرى', 'To the other room'), yes('tomorrow', 'إلى الغد 09:00', 'To tomorrow 09:00')], consequence: (p) => p === 'tomorrow' ? t('نُقل الحجز مرة واحدة إلى الغد 09:00. الموعد القديم حر، والدفع بقي مع الموعد، وأُبلغ المريض مرة واحدة.', 'The booking moved once to tomorrow 09:00. The old slot is free, the payment stayed with the appointment and the patient was told once.') : t('نُقل الحجز مرة واحدة إلى الغرفة الأخرى. الموعد القديم حر، والدفع بقي مع الموعد، وأُبلغ المريض مرة واحدة.', 'The booking moved once to the other room. The old slot is free, the payment stayed with the appointment and the patient was told once.') },
  ],
  rows: (p) => {
    const rows: Row[] = [];
    if (p.length >= 1) rows.push({ label: t('الإحالة', 'Referral'), value: t('مكتملة ومطابقة', 'Complete and matched'), tone: 'ok' });
    if (p.length >= 2) rows.push({ label: t('الجهاز والوقت', 'Device and time'), value: p[1] === 'room2' ? t('غرفة 2 عند 12:30', 'Room 2 at 12:30') : t('غرفة 1 عند 10:00', 'Room 1 at 10:00'), tone: 'info' });
    if (p.length >= 3) rows.push({ label: t('الحجز', 'Booking'), value: p.length >= 4 ? (p[3] === 'tomorrow' ? t('نُقل إلى الغد 09:00', 'Moved to tomorrow 09:00') : t('نُقل إلى الغرفة الأخرى', 'Moved to the other room')) : t('مؤكد', 'Confirmed'), tone: p.length >= 4 ? 'wait' : 'ok' });
    if (p.length >= 3) rows.push({ label: t('الجهاز المعطل', 'Failed device'), value: p.length >= 4 ? t('خارج الخدمة، لا حجوزات جديدة', 'Out of service, no new bookings') : t('في الخدمة', 'In service'), tone: p.length >= 4 ? 'wait' : 'ok' });
    return rows;
  },
  money: (p) => (p.length < 3 ? null : { billed: RA_FEE, collected: 0, outstanding: RA_FEE, refunded: 0 }),
  limits: t('لا تُظهر هذه المعاينة مركزا مستقلا وقسما داخل مستشفى معا، ولا تقريرا معدّلا بعد إصداره، ولا روابط مشاركة تنتهي أو تُلغى. هذه تُختبر على الخدمات الحقيقية.', 'This preview does not show an independent centre and a hospital department side by side, a report amended after release, or share links that expire or are revoked. Those are tested on the real services.'),
  proof: t('الاختبار العميق: قسم داخلي ومركز مستقل، تعطل جهاز ونقل الحجز مرة واحدة، تقرير معدّل يصل للجميع بأحدث نسخة مصرّح بها، روابط مشاركة تنتهي وتُلغى، ولكل طرف نطاقه فقط.', 'Deep test: an internal department and an independent centre, a device breakdown with the booking moved once, an amended report reaching everyone as the latest authorised version, share links that expire and are revoked, and each party seeing only its scope.'),
};
