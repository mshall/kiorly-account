/** Synthetic, labelled data for the licensed Twinlit dashboard on the digital-twin page. Every number is an example, none is a result. */
import type { Lang } from '../config';
import { localize } from '../i18n/t';

const walk = (n: number, a: number, b: number, k: number) => Array.from({ length: n }, (_, i) => Math.round(a + (b - a) * (i / (n - 1)) + Math.sin(i * k) * Math.abs(b - a) * 0.09));

type W = { ui: Record<string, string>; note: string; label: string; days: string[]; t: Record<string, string> };
const DAY: Record<Lang, string> = { ar: 'يوم', en: 'Day', fr: 'Jour', es: 'Día' };
const COPY: Record<Lang, W> = localize<W>({
  en: {
    note: 'Demo data: example figures for a made-up clinic, not results.', label: 'Illustrative clinic dashboard',
    ui: { work: 'Operations', life: 'Patients', side: 'Dashboard side', edit: 'Edit', done: 'Done', widget: 'Widget', remove: 'Remove widget', range: 'Range', live: 'Live', new: 'New', now: 'now', score: 'Score', hour: 'h', minute: 'm', chart: 'chart', asleep: 'in service', stages: 'Day shape' },
    days: Array.from({ length: 30 }, (_, i) => `Day ${i + 1}`),
    t: { g1: 'Clinic operations', g2: 'Patient journey', s1: 'Example figures', rev: 'Revenue', last: 'Last month', vs: 'vs last month', bud: 'Booked visits', last2: 'Capacity', cap: 'of capacity', desk: 'Front desk', health: 'Operations health', hl: 'Steady', run: 'Run check', care: 'Care flow', cl: 'Mostly on time', open: 'Review', a: 'Rooms', b: 'Staff', c: 'Stock', goals: 'Quarter goals', days: '23 days left', ret: 'Follow-ups', tele: 'Telemedicine', res: 'Results', pay: 'Collections', noshow: 'No-shows', rate: 'Rate', att: 'Attention', att1: 'Open items', att1l: 'Example only', alt: 'Approvals', alt1: 'Waiting', alt1l: 'Example only', day: 'A clinic day', ev: 'Events', nt: 'Updates', ins: 'Insight', act: 'Draft plan', dis: 'Dismiss', ask: 'Ask about the day…', e1: 'New booking', e1s: 'Example · follow-up', e2: 'Result ready', e2s: 'Example · for review', e3: 'Payment received', e3s: 'Example · card', e4: 'Reminder sent', e4s: 'Example · tomorrow', p1: 'Appointment booked', p1s: 'Example · Tuesday', p2: 'Result available', p2s: 'Example · lab', p3: 'Prescription ready', p3s: 'Example · pharmacy', p4: 'Visit summary', p4s: 'Example · shared with you', st: 'Rest', n1: 'Follow-up visits fell by ', n2: ' at the second branch. Booking a reminder for ', n3: ' patients would recover about ', n4: ' visits.', n5: 'Patients who get a reminder miss ', n6: ' fewer visits. Evening slots fill ', n7: ' faster.' },
  },
  ar: {
    note: 'بيانات تجريبية: أرقام توضيحية لعيادة مفترضة وليست نتائج.', label: 'لوحة عيادة توضيحية',
    ui: { work: 'التشغيل', life: 'المرضى', side: 'جانب اللوحة', edit: 'تعديل', done: 'تم', widget: 'عنصر', remove: 'إزالة العنصر', range: 'المدى', live: 'مباشر', new: 'جديد', now: 'الآن', score: 'الدرجة', hour: 'س', minute: 'د', chart: 'رسم', asleep: 'في الخدمة', stages: 'شكل اليوم' },
    days: Array.from({ length: 30 }, (_, i) => `يوم ${i + 1}`),
    t: { g1: 'تشغيل العيادة', g2: 'رحلة المريض', s1: 'أرقام توضيحية', rev: 'الإيراد', last: 'الشهر الماضي', vs: 'مقارنة بالشهر الماضي', bud: 'الزيارات المحجوزة', last2: 'الطاقة', cap: 'من الطاقة', desk: 'الاستقبال', health: 'سلامة التشغيل', hl: 'مستقر', run: 'افحص', care: 'مسار الرعاية', cl: 'في الموعد غالبا', open: 'مراجعة', a: 'الغرف', b: 'الفريق', c: 'المخزون', goals: 'أهداف الربع', days: 'تبقى ٢٣ يوما', ret: 'المتابعات', tele: 'الطب عن بعد', res: 'النتائج', pay: 'التحصيل', noshow: 'الغياب', rate: 'المعدل', att: 'يحتاج انتباها', att1: 'بنود مفتوحة', att1l: 'مثال فقط', alt: 'الموافقات', alt1: 'بالانتظار', alt1l: 'مثال فقط', day: 'يوم في العيادة', ev: 'الأحداث', nt: 'التحديثات', ins: 'ملاحظة', act: 'صياغة خطة', dis: 'تجاهل', ask: 'اسأل عن اليوم…', e1: 'حجز جديد', e1s: 'مثال · متابعة', e2: 'نتيجة جاهزة', e2s: 'مثال · للمراجعة', e3: 'دفعة مستلمة', e3s: 'مثال · بطاقة', e4: 'تذكير أرسل', e4s: 'مثال · غدا', p1: 'تم حجز موعد', p1s: 'مثال · الثلاثاء', p2: 'نتيجة متاحة', p2s: 'مثال · مختبر', p3: 'وصفة جاهزة', p3s: 'مثال · صيدلية', p4: 'ملخص الزيارة', p4s: 'مثال · مشارك معك', st: 'راحة', n1: 'انخفضت زيارات المتابعة بنسبة ', n2: ' في الفرع الثاني. تذكير ', n3: ' مريضا قد يعيد نحو ', n4: ' زيارة.', n5: 'من يصله تذكير يغيب أقل بنسبة ', n6: '. تمتلئ مواعيد المساء أسرع بنسبة ', n7: '.' },
  },
});

export function twinlitOptions(l: Lang): Record<string, unknown> {
  const c = COPY[l], t = c.t, nf = l === 'ar' ? 'ar-EG' : l === 'en' ? 'en-US' : l === 'fr' ? 'fr-FR' : 'es-ES';
  const side = (s: 'work' | 'life') => {
    const w = s === 'work';
    return {
      greeting: { title: w ? t.g1 : t.g2, sub: t.s1 },
      kpi: { title: w ? t.rev : t.bud, value: w ? 84210 : 412, prefix: '', suffix: w ? (l === 'ar' ? ' ج.م' : ' EGP') : '', decimals: 0, locale: nf, delta: w ? '+4' : '82 %', good: true, note: w ? t.vs : t.cap, series: walk(30, w ? 72000 : 300, w ? 84210 : 412, 1.3), compare: walk(30, w ? 70000 : 380, w ? 76000 : 380, 0.9), compareLabel: w ? t.last : t.last2, labels: Array.from({ length: 30 }, (_, i) => `${DAY[l]} ${i + 1}`), breakdown: [[t.a, '', 't1'], [t.b, '', 'blue'], [t.c, '', 'cyan']].map(([a, , x]) => [a, '·', x]) },
      gauge: { title: w ? t.health : t.care, value: w ? 76 : 82, label: w ? t.hl : t.cl, action: t.run, stats: [[t.a, 65, '%'], [t.b, 72, '%'], [t.c, 45, '%']], status: [[t.desk, '✓'], [t.pay, '✓']] },
      rings: { title: t.goals, badge: t.days, items: [{ label: t.ret, value: 0.78, text: '78%', color: 'violet', icon: 'CalendarCheck' }, { label: t.tele, value: 0.6, text: '12/20', color: 'blue', icon: 'Stethoscope' }, { label: t.res, value: 1.07, text: '107%', color: 'cyan', icon: 'FileText' }, { label: t.pay, value: 0.4, text: '2/5', color: 't3', icon: 'Receipt' }] },
      range: { title: w ? t.noshow : t.rate, value: 3.8, unit: '%', min: 2.1, max: 5.6, decimals: 1, note: t.s1 },
      alert: w ? { title: t.att, big: '2', unit: t.att1, line: t.att1l, action: t.open } : { title: t.alt, big: '1', unit: t.alt1, line: t.alt1l, action: t.open },
      feed: { title: w ? t.ev : t.nt, items: w
        ? [{ icon: 'CalendarCheck', color: 't1', title: t.e1, sub: t.e1s }, { icon: 'FileText', color: 'blue', title: t.e2, sub: t.e2s }, { icon: 'Receipt', color: 'cyan', title: t.e3, sub: t.e3s }, { icon: 'Bell', color: 't1', title: t.e4, sub: t.e4s }]
        : [{ icon: 'CalendarCheck', color: 't1', title: t.p1, sub: t.p1s }, { icon: 'FileText', color: 'blue', title: t.p2, sub: t.p2s }, { icon: 'Pill', color: 'cyan', title: t.p3, sub: t.p3s }, { icon: 'ClipboardList', color: 't1', title: t.p4, sub: t.p4s }] },
      insight: { title: t.ins, parts: w ? [t.n1, ['6%', 'red'], t.n2, ['40', 'blue'], t.n3, ['12', 'violet'], t.n4] : [t.n5, ['30%', 'cyan'], t.n6, ['15%', 'blue'], t.n7], actions: [t.act, t.dis], ask: t.ask },
    };
  };
  const [w, v] = [side('work'), side('life')];
  const pick = (k: keyof typeof w) => ({ work: w[k], life: v[k] });
  return {
    note: c.note, label: c.label, ui: c.ui, accent: { life: '#3730A3', work: '#1E1B4B' },
    data: {
      greeting: pick('greeting'), kpi: pick('kpi'), gauge: pick('gauge'), rings: pick('rings'), range: pick('range'), alert: pick('alert'), feed: pick('feed'), insight: pick('insight'),
      sleep: { title: t.day, bed: 480, score: 80, stages: [{ k: t.st, tone: 't4' }, { k: t.tele, tone: 't2' }, { k: t.desk, tone: 't1' }, { k: t.res, tone: 't3' }], segs: [[0, 0, 30], [2, 30, 120], [3, 120, 200], [2, 200, 260], [1, 260, 330], [0, 330, 380], [2, 380, 470], [3, 470, 540], [1, 540, 600]] },
    },
  };
}
