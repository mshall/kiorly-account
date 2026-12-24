/**
 * Guided sandbox tasks (Depth Master 12.1, test T21; V4-P1-CONV depth). One 60-120 second task per sector, run entirely in the
 * visitor's browser on an isolated fictitious tenant (see guided-sandbox.ts): nothing is sent off-device; progress may resume
 * locally within a TTL. This is a labelled PREVIEW (a simulation); it is never integration proof (the authenticated tests
 * against the real test services are separate).
 *
 * The state machine is pure (no DOM, no clock, no network) so it is unit-tested: `start`, `choose`, `undo`, `reset`, `view`.
 * Adding a sector means adding one `Task` here; the page and the client script need no change. All people and money are fictitious.
 */
import type { L10n } from './config';
import { lab, pharmacy, radiology } from './guided-ops';

import { t } from './i18n/t';
import { CTA_COPY, DEFAULT_CTA_MODE } from './cta-mode';

export type TaskId = 'clinic' | 'dental' | 'nursing' | 'pharmacy' | 'lab' | 'radiology';
export type Tone = 'ok' | 'wait' | 'info';
/** One option the visitor can pick at a step (a step with one option is a plain button). */
export interface Option { id: string; label: L10n }
export interface Step {
  id: string;
  /** What the visitor is asked to do, in the sector's own words. */
  prompt: L10n;
  options: Option[];
  /** What visibly changed because of the choice: shown in the consequence line. */
  consequence: (pick: string) => L10n;
}
export interface Task {
  id: TaskId;
  name: L10n;
  /** Seconds the guide promises: stays inside 60-120. */
  seconds: number;
  intro: L10n;
  steps: Step[];
  /** Rows of the synthetic workspace after `picks` (one per completed step so far). */
  rows: (picks: string[]) => Row[];
  /** Billed, collected, outstanding (fictitious EGP) when the task has a money view. */
  money?: (picks: string[]) => Money | null;
  /**
   * Fictitious receipt shown once the task is done (T25). Only after every step including «اعرض الإيصال»
   * so the visitor never mistakes the money strip for a receipt document.
   */
  receipt?: (picks: string[]) => Receipt | null;
  /** What the real product adds that this preview cannot show. */
  limits: L10n;
  /** Where the real, authenticated acceptance test for this sector is described. */
  proof: L10n;
}
export interface Row { label: L10n; value: L10n; tone: Tone }
export interface Money { billed: number; collected: number; outstanding: number; refunded: number }
/** One labelled receipt line; every field is fictitious and marked as such in the UI. */
export interface Receipt {
  id: string;
  facility: L10n;
  patient: L10n;
  service: L10n;
  currency: L10n;
  total: number;
  collected: number;
  remaining: number;
  method: L10n;
  date: L10n;
  status: L10n;
}
/** Join form module/type for preserving the sector on «اطلب تجربة كاملة». */
export const TASK_JOIN: Record<TaskId, { module: string; type: string; product: string }> = {
  clinic: { module: 'CLINIC', type: 'CLINIC', product: 'clinic' },
  dental: { module: 'DENTAL', type: 'DENTAL_PRACTICE', product: 'dental' },
  nursing: { module: 'NURSE', type: 'NURSE', product: 'nurse' },
  pharmacy: { module: 'PHARMACY', type: 'PHARMACY', product: 'pharmacy' },
  lab: { module: 'LAB', type: 'LAB', product: 'lab' },
  radiology: { module: 'RADIOLOGY', type: 'RADIOLOGY_CENTRE', product: 'radiology' },
};

const yes = (id: string, ar: string, en: string): Option => ({ id, label: t(ar, en) });

// ---- Clinic: add appointment, check in, advance queue, close visit, receipt ----------------------------------------------------------
const CLINIC_FEE = 500;
const clinic: Task = {
  id: 'clinic', seconds: 90,
  name: t('العيادة', 'Clinic'),
  intro: t('عيادة تجريبية ومرضى وهميون. اتبع الخطوات الخمس لترى يوم زيارة واحدة من الحجز إلى الإيصال.', 'A fictitious clinic and fictitious patients. Follow the five steps to see one visit from booking to receipt.'),
  steps: [
    { id: 'add', prompt: t('أضف موعدا: مريض وهمي عند د. تجريبي الساعة 10:30', 'Add an appointment: a fictitious patient with Dr Test at 10:30'), options: [yes('go', 'أضف الموعد', 'Add the appointment')], consequence: () => t('الموعد في الجدول، والسعة المتبقية اليوم نقصت واحدا (7 إلى 6).', 'The appointment is on the schedule and today\'s remaining capacity dropped by one (7 to 6).') },
    { id: 'checkin', prompt: t('وصل المريض: سجّل الوصول عند الاستقبال', 'The patient has arrived: check in at reception'), options: [yes('go', 'سجّل الوصول', 'Check in')], consequence: () => t('دخل المريض الطابور برقم 3 وظهر لدى الطبيب كمنتظر.', 'The patient joined the queue as number 3 and shows as waiting for the doctor.') },
    { id: 'advance', prompt: t('الطبيب جاهز: انقل الطابور إلى المريض التالي', 'The doctor is ready: advance the queue to the next patient'), options: [yes('go', 'استدعِ المريض', 'Call the patient')], consequence: () => t('نُودي على المريض إلى غرفة الكشف، وتقدّم باقي الطابور مكانا واحدا.', 'The patient was called to the exam room and the rest of the queue moved up one place.') },
    { id: 'close', prompt: t('أنهِ الزيارة. كيف دفع المريض؟', 'Close the visit. How did the patient pay?'), options: [yes('cash', 'نقدا كاملا', 'Cash in full'), yes('split', 'جزء الآن والباقي لاحقا', 'Part now, the rest later')], consequence: (p) => p === 'split' ? t('أُغلقت الزيارة: صدرت فاتورة بـ 500 ج.م، وحُصّل 300 ويبقى 200 مستحقا ويظهر في المتأخرات.', 'Visit closed: a 500 EGP invoice was issued, 300 collected and 200 stays outstanding and shows in overdue.') : t('أُغلقت الزيارة: صدرت فاتورة بـ 500 ج.م وحُصّلت بالكامل.', 'Visit closed: a 500 EGP invoice was issued and collected in full.') },
    { id: 'receipt', prompt: t('اعرض الإيصال', 'Show the receipt'), options: [yes('go', 'اعرض الإيصال', 'Show the receipt')], consequence: () => t('الإيصال جاهز ويطابق إقفال اليوم: المفوتر والمحصّل والمستحق أدناه.', 'The receipt is ready and matches the day close: billed, collected and outstanding are below.') },
  ],
  rows: (p) => {
    const rows: Row[] = [{ label: t('السعة المتبقية اليوم', 'Capacity left today'), value: t(p.length >= 1 ? '6 من 8' : '7 من 8', p.length >= 1 ? '6 of 8' : '7 of 8'), tone: 'info' }];
    if (p.length >= 1) rows.push({ label: t('الموعد 10:30', 'Appointment 10:30'), value: p.length >= 4 ? t('مغلق', 'Closed') : p.length >= 3 ? t('في غرفة الكشف', 'In the exam room') : p.length >= 2 ? t('منتظر، رقم 3', 'Waiting, number 3') : t('محجوز', 'Booked'), tone: p.length >= 4 ? 'ok' : 'wait' });
    if (p.length >= 4) rows.push({ label: t('الفاتورة', 'Invoice'), value: p[3] === 'split' ? t('500 ج.م، 200 مستحقة', '500 EGP, 200 outstanding') : t('500 ج.م، مسددة', '500 EGP, paid'), tone: p[3] === 'split' ? 'wait' : 'ok' });
    return rows;
  },
  money: (p) => (p.length < 4 ? null : p[3] === 'split' ? { billed: CLINIC_FEE, collected: 300, outstanding: 200, refunded: 0 } : { billed: CLINIC_FEE, collected: CLINIC_FEE, outstanding: 0, refunded: 0 }),
  // Receipt appears only after the fifth pick («اعرض الإيصال»). Cash vs split change method/status; the id stays fixed so a double click cannot invent a second receipt.
  receipt: (p) => {
    if (p.length < 5) return null;
    const split = p[3] === 'split';
    return {
      id: 'SYN-RCPT-5001',
      facility: t('عيادة تجريبية — فرع المعادي', 'Demo Clinic — Maadi branch'),
      patient: t('مريض وهمي أ', 'Fictitious patient A'),
      service: t('كشف ومتابعة', 'Consultation and follow-up'),
      currency: t('الجنيه المصري (EGP)', 'Egyptian pound (EGP)'),
      total: CLINIC_FEE,
      collected: split ? 300 : CLINIC_FEE,
      remaining: split ? 200 : 0,
      method: split ? t('نقدا جزئيا', 'Partial cash') : t('نقدا كاملا', 'Cash in full'),
      date: t('اليوم · 10:45 (توقيت القاهرة)', 'Today · 10:45 (Cairo time)'),
      status: split ? t('مدفوع جزئيا — وهمي', 'Partly paid — fictitious') : t('مسدد — وهمي', 'Paid — fictitious'),
    };
  },
  limits: t('لا يُظهر هذا المعاينة تنافس مريض حضوري وطلب عبر الإنترنت وتغيير جدول على نفس السعة، ولا مطابقة حصة الطبيب مع إقفال اليوم. هذه تُختبر على الخدمات الحقيقية.', 'This preview does not show a walk-in, an online request and a schedule change competing for the same capacity, nor the doctor share reconciled with the day close. Those are tested on the real services.'),
  proof: t('الاختبار العميق: مريض حضوري وطلب إلكتروني وتغيير جدول على سعة واحدة، تحصيل مقسّم، حصة الطبيب مقابل إقفال اليوم، وإعادة فتح تصحيح بسبب وسجل.', 'Deep test: a walk-in, an online request and a schedule change on one capacity, a split collection, the doctor share against the day close, and a correction reopened with a reason and history.'),
};

// ---- Dental: select tooth, record stage, schedule next visit, show balance --------------------------------------------------------------
const DENTAL_TOTAL = 3000; const DENTAL_STAGE = 1000;
const TEETH: Option[] = [yes('16', 'ضرس 16', 'Tooth 16'), yes('26', 'ضرس 26', 'Tooth 26'), yes('36', 'ضرس 36', 'Tooth 36')];
const dental: Task = {
  id: 'dental', seconds: 80,
  name: t('الأسنان', 'Dental'),
  intro: t('مريض وهمي وخطة علاج من ثلاث مراحل. اختر السن وسجّل المرحلة ثم حدّد الزيارة التالية.', 'A fictitious patient and a three-stage treatment plan. Pick the tooth, record the stage, then schedule the next visit.'),
  steps: [
    { id: 'tooth', prompt: t('اختر السن من مخطط الأسنان', 'Select the tooth on the chart'), options: TEETH, consequence: (p) => t(`السن ${p} محدد في المخطط وخطة العلاج من ثلاث مراحل بإجمالي 3000 ج.م.`, `Tooth ${p} is selected on the chart and the three-stage plan totals 3,000 EGP.`) },
    { id: 'stage', prompt: t('سجّل المرحلة الأولى: تنظيف القناة', 'Record stage 1: canal cleaning'), options: [yes('go', 'سجّل المرحلة 1', 'Record stage 1')], consequence: () => t('اكتملت المرحلة 1 من 3 وسُجّلت في تاريخ السن، وصدر مستحق 1000 ج.م.', 'Stage 1 of 3 is complete and written to the tooth history; 1,000 EGP became due.') },
    { id: 'next', prompt: t('حدّد الزيارة التالية', 'Schedule the next visit'), options: [yes('week', 'بعد أسبوع', 'In one week'), yes('lab', 'بعد وصول التركيبة من المعمل', 'After the lab delivers the crown')], consequence: (p) => p === 'lab' ? t('الزيارة معلّقة على وصول التركيبة. يرى المريض المرحلتين المتبقيتين وحالة المعمل "بانتظار التسليم".', 'The visit waits on the crown delivery. The patient sees the two remaining stages and the lab status "awaiting delivery".') : t('الزيارة التالية بعد أسبوع، والمريض يرى المرحلتين المتبقيتين.', 'The next visit is in one week and the patient sees the two remaining stages.') },
    { id: 'balance', prompt: t('اعرض الرصيد كما يراه المريض', 'Show the balance as the patient sees it'), options: [yes('go', 'اعرض الرصيد', 'Show the balance')], consequence: () => t('المدفوع 1000 والمتبقي 2000 والمراحل المتبقية 2. لم تتغير المبالغ المعتمدة سابقا.', 'Paid 1,000, remaining 2,000, 2 stages left. Previously approved amounts did not change.') },
  ],
  rows: (p) => {
    const rows: Row[] = [];
    if (p.length >= 1) rows.push({ label: t('السن المحدد', 'Selected tooth'), value: t(p[0]!, p[0]!), tone: 'info' });
    if (p.length >= 2) rows.push({ label: t('المرحلة 1 من 3', 'Stage 1 of 3'), value: t('مكتملة', 'Complete'), tone: 'ok' });
    if (p.length >= 3) rows.push({ label: t('الزيارة التالية', 'Next visit'), value: p[2] === 'lab' ? t('بانتظار المعمل', 'Awaiting the lab') : t('بعد أسبوع', 'In one week'), tone: p[2] === 'lab' ? 'wait' : 'ok' });
    return rows;
  },
  money: (p) => (p.length < 4 ? null : { billed: DENTAL_TOTAL, collected: DENTAL_STAGE, outstanding: DENTAL_TOTAL - DENTAL_STAGE, refunded: 0 }),
  limits: t('لا يُظهر هذا المعاينة تعديل عرض مرحلي بعد دفعة جزئية وتأخر المعمل، ولا إعادة حساب المبالغ المصرّح بها فقط. هذه تُختبر على الخدمات الحقيقية.', 'This preview does not show a staged quotation edited after a partial payment and a late lab delivery, nor only the authorised amounts being recalculated. Those are tested on the real services.'),
  proof: t('الاختبار العميق: تعديل عرض مرحلي بعد دفعة جزئية وتأخر المعمل مع بقاء السجل المعتمد، وإعادة حساب المبالغ المصرّح بها فقط، ورؤية المريض للمراحل المتبقية.', 'Deep test: a staged quotation edited after a partial payment and a delayed lab delivery, approved history kept, only authorised amounts recalculated, and the patient seeing the remaining stages.'),
};

// ---- Nursing: assign visit, document arrival, close task ---------------------------------------------------------------------------------
const nursing: Task = {
  id: 'nursing', seconds: 75,
  name: t('التمريض والرعاية المنزلية', 'Nursing and home care'),
  intro: t('زيارة منزلية وهمية. أسند الزيارة ووثّق الوصول وأغلق المهمة، ثم انظر ما تراه الأسرة.', 'A fictitious home visit. Assign the visit, document arrival, close the task, then see what the family sees.'),
  steps: [
    { id: 'assign', prompt: t('أسند الزيارة المنزلية لممرضة متاحة', 'Assign the home visit to an available nurse'), options: [yes('a', 'ممرضة تجريبية أ (قريبة، 8 دقائق)', 'Test nurse A (near, 8 min)'), yes('b', 'ممرضة تجريبية ب (أبعد، 25 دقيقة)', 'Test nurse B (farther, 25 min)')], consequence: (p) => t(`أُسندت الزيارة إلى الممرضة ${p === 'a' ? 'أ' : 'ب'} وظهرت في جدولها مع العنوان والتعليمات المصرّح بها فقط.`, `The visit is assigned to nurse ${p.toUpperCase()} and appears on her schedule with the address and only the authorised instructions.`) },
    { id: 'arrive', prompt: t('وصلت الممرضة: وثّق الوصول', 'The nurse arrived: document arrival'), options: [yes('go', 'وثّق الوصول', 'Document arrival')], consequence: () => t('سُجّل وقت الوصول وإثباته، وأُخطرت المنسقة بأن الزيارة بدأت في موعدها.', 'Arrival time and evidence are recorded, and the coordinator is told the visit started on time.') },
    { id: 'close', prompt: t('أغلق المهمة بعد إتمام القائمة', 'Close the task after the checklist is done'), options: [yes('go', 'أغلق المهمة', 'Close the task')], consequence: () => t('أُغلقت المهمة ووُثّق ما تم. ترى الأسرة "اكتملت الزيارة" فقط، دون ملاحظات سريرية.', 'The task is closed and what was done is documented. The family sees only "visit completed", with no clinical notes.') },
  ],
  rows: (p) => {
    const rows: Row[] = [];
    if (p.length >= 1) rows.push({ label: t('الممرضة المسندة', 'Assigned nurse'), value: t(p[0] === 'a' ? 'أ' : 'ب', p[0] === 'a' ? 'A' : 'B'), tone: 'info' });
    if (p.length >= 2) rows.push({ label: t('الوصول', 'Arrival'), value: t('موثّق', 'Documented'), tone: 'ok' });
    if (p.length >= 3) rows.push({ label: t('المهمة', 'Task'), value: t('مغلقة', 'Closed'), tone: 'ok' });
    if (p.length >= 3) rows.push({ label: t('ما تراه الأسرة', 'What the family sees'), value: t('اكتملت الزيارة (دون ملاحظات سريرية)', 'Visit completed (no clinical notes)'), tone: 'info' });
    return rows;
  },
  limits: t('لا يُظهر هذا المعاينة تأخر زيارة وإعادة إسنادها، ولا مزامنة جهاز كان غير متصل، ولا مطابقة المواعيد المتكررة دون الكتابة فوق إسناد أحدث. هذه تُختبر على الخدمات الحقيقية.', 'This preview does not show a late visit being reassigned, a disconnected device syncing, or recurring appointments reconciled without overwriting a newer assignment. Those are tested on the real services.'),
  proof: t('الاختبار العميق: إعادة إسناد زيارة متأخرة، ومزامنة جهاز غير متصل، ومطابقة المواعيد المتكررة دون الكتابة فوق إسناد أحدث، وأسرة ترى التحديثات المصرّح بها فقط.', 'Deep test: a late visit reassigned, a disconnected device synced, recurring appointments reconciled without overwriting a newer assignment, and the family seeing only authorised updates.'),
};

export const TASKS: Record<TaskId, Task> = { clinic, dental, nursing, pharmacy, lab, radiology };
export const TASK_IDS: TaskId[] = ['clinic', 'dental', 'nursing', 'pharmacy', 'lab', 'radiology'];

/** The whole state of a running task: the choices made so far, one per completed step. */
export interface State { task: TaskId; picks: string[] }

/** Drop picks that do not match the current sector's steps (sector switch must not leak another task's fixture). */
export function validPicks(task: TaskId, picks: string[]): string[] {
  const steps = TASKS[task].steps;
  const out: string[] = [];
  for (let i = 0; i < picks.length && i < steps.length; i++) {
    const pick = picks[i]!;
    if (!steps[i]!.options.some((o) => o.id === pick)) break;
    out.push(pick);
  }
  return out;
}

export const normalize = (s: State): State => {
  const picks = validPicks(s.task, s.picks);
  return picks.length === s.picks.length ? s : { task: s.task, picks };
};

export const start = (task: TaskId): State => ({ task, picks: [] });
/** Start another sector with an empty fixture (never carry picks across tasks). */
export const switchTask = (task: TaskId): State => start(task);
export const reset = (s: State): State => start(s.task);
export const isDone = (s: State): boolean => {
  const { task, picks } = normalize(s);
  return picks.length >= TASKS[task].steps.length;
};
/** Step still to do, or null when the task is finished. */
export const current = (s: State): Step | null => {
  const { task, picks } = normalize(s);
  return TASKS[task].steps[picks.length] ?? null;
};
/** A choice that is not one of the current step's options (or any choice once done) leaves the state unchanged. */
export function choose(s: State, optionId: string): State {
  const base = normalize(s);
  const step = TASKS[base.task].steps[base.picks.length] ?? null;
  if (!step || !step.options.some((o) => o.id === optionId)) return base;
  return { task: base.task, picks: [...base.picks, optionId] };
}
/** Step back one choice; at the start there is nothing to undo. */
export const undo = (s: State): State => {
  const norm = normalize(s);
  return norm.picks.length ? { task: norm.task, picks: norm.picks.slice(0, -1) } : norm;
};
/** What the last choice changed, or null before the first choice. */
export function lastConsequence(s: State): L10n | null {
  const { task, picks } = normalize(s);
  if (!picks.length) return null;
  const i = picks.length - 1;
  return TASKS[task].steps[i]!.consequence(picks[i]!);
}
export const view = (s: State): { rows: Row[]; money: Money | null; receipt: Receipt | null; done: boolean; progress: [number, number] } => {
  const norm = normalize(s);
  const task = TASKS[norm.task];
  const picks = norm.picks;
  const done = picks.length >= task.steps.length;
  return {
    rows: task.rows(picks),
    money: task.money?.(picks) ?? null,
    receipt: done ? (task.receipt?.(picks) ?? null) : null,
    done,
    progress: [picks.length, task.steps.length],
  };
};

/** Interface strings shared by the page (server) and the client script. */
export const GUIDED_UI = {
  title: t('جرّب يوما واحدا في دقيقة', 'Try one working day in a minute'),
  lead: t('اختر قطاعا واتبع الخطوات على منشأة وهمية. لا يُرسل شيء خارج متصفحك؛ يمكنك استئناف التقدّم محليا ليوم واحد أو البدء من جديد.', 'Pick a sector and follow the steps on a fictitious facility. Nothing leaves your browser; you can resume locally for one day or start again.'),
  preview: t('معاينة محاكاة تعمل في متصفحك. ليست اختبار تكامل على الخدمات الحقيقية، والبيانات والمبالغ وهمية.', 'A simulated preview that runs in your browser. It is not an integration test on the real services; people and amounts are fictitious.'),
  about: t('حوالي', 'About'), seconds: t('ثانية', 'seconds'),
  step: t('الخطوة', 'Step'), of: t('من', 'of'),
  undo: t('تراجع خطوة', 'Undo a step'), reset: t('ابدأ من جديد', 'Start again'),
  workspace: t('ما تغيّر الآن', 'What changed'), empty: t('لا شيء بعد. ابدأ بالخطوة الأولى.', 'Nothing yet. Start with the first step.'),
  billed: t('المفوتر', 'Billed'), collected: t('المحصّل', 'Collected'), outstanding: t('المستحق', 'Outstanding'), refunded: t('المردود', 'Refunded'), egp: t('ج.م', 'EGP'),
  doneTitle: t('انتهيت من تجربة يوم عمل داخل كيورلي', 'You finished a one-day Kiorly work trial'),
  next: CTA_COPY[DEFAULT_CTA_MODE].guidedNext,
  exploreOther: t('استكشف منتجًا آخر', 'Explore another product'),
  retry: t('أعد التجربة', 'Retry the trial'),
  receiptTitle: t('إيصال وهمي', 'Fictitious receipt'),
  receiptNote: t('كل الحقول أدناه وهمية لأغراض العرض فقط. لا تُنشأ دفعة حقيقية.', 'Every field below is fictitious for demonstration only. No real payment is created.'),
  receiptId: t('رقم الإيصال', 'Receipt ID'),
  receiptFacility: t('المنشأة', 'Facility'),
  receiptPatient: t('المريض', 'Patient'),
  receiptService: t('الخدمة', 'Service'),
  receiptCurrency: t('العملة', 'Currency'),
  receiptTotal: t('الإجمالي', 'Total'),
  receiptCollected: t('المحصّل', 'Collected'),
  receiptRemaining: t('المتبقي', 'Remaining'),
  receiptMethod: t('طريقة الدفع', 'Payment method'),
  receiptDate: t('التاريخ', 'Date'),
  receiptStatus: t('الحالة', 'Status'),
  limits: t('ما لا تُظهره المعاينة', 'What the preview does not show'), proof: t('ما نختبره على الخدمات الحقيقية', 'What we test on the real services'),
  noscript: t('الخطوات (تحتاج الصفحة إلى جافاسكربت لتفاعل المعاينة):', 'The steps (the preview needs JavaScript to be interactive):'),
};
