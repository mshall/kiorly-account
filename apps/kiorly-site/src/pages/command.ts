/** The home command centre: synthetic figures per product, labelled on screen by the dashboard section. */
import type { L10n } from '../config';
import { localize } from '../i18n/t';
import type { DemoTab } from './types';

type Row = [name: string, revenue: number, collected: number, appointments: number, use: number, pending: number, staff: number, points: number[], actions: [string, string][]];
const build = (rows: Row[], k: string[], chart: string, axis: string[]): DemoTab[] => rows.map(([name, revenue, collected, appointments, use, pending, staff, points, actions]) => ({
  name,
  kpis: [revenue, collected, appointments, use, pending, staff].map((value, i) => ({ label: k[i]!, value })),
  chart: { title: chart, points, axis },
  items: actions.map(([title, state]) => ({ title, state })),
}));

export const COMMAND: L10n<DemoTab[]> = localize<DemoTab[]>({
  ar: build([
    ['العيادة', 480, 442, 38, 76, 5, 11, [61, 66, 70, 69, 74, 76], [['اقتراح: متابعة ٧ مرضى لم يحجزوا', 'ينتظر موافقتك'], ['استقبال', 'الفريق حاضر']]],
    ['الصيدلية', 920, 905, 64, 71, 3, 8, [64, 63, 67, 70, 69, 71], [['اقتراح: نقل أصناف قبل انتهائها', 'ينتظر موافقتك'], ['طلب شراء', 'قيد المراجعة']]],
    ['المعمل', 610, 574, 52, 82, 4, 9, [70, 74, 73, 79, 80, 82], [['اقتراح: مراجعة تحليل متأخر', 'ينتظر موافقتك'], ['ضبط الجودة', 'مكتمل']]],
  ], ['الإيراد', 'التحصيل', 'المواعيد', 'الإشغال', 'إجراءات معلقة', 'الفريق الحاضر'], 'الإشغال خلال ستة أشهر (أرقام تجريبية)', ['1', '2', '3', '4', '5', '6']),
  en: build([
    ['Clinic', 480, 442, 38, 76, 5, 11, [61, 66, 70, 69, 74, 76], [['Suggestion: follow up 7 patients not booked', 'Waiting for you'], ['Reception', 'Team in']]],
    ['Pharmacy', 920, 905, 64, 71, 3, 8, [64, 63, 67, 70, 69, 71], [['Suggestion: move stock before it expires', 'Waiting for you'], ['Purchase order', 'In review']]],
    ['Lab', 610, 574, 52, 82, 4, 9, [70, 74, 73, 79, 80, 82], [['Suggestion: check a delayed test', 'Waiting for you'], ['Quality control', 'Done']]],
  ], ['Revenue', 'Collections', 'Appointments', 'Utilisation', 'Pending actions', 'Staff in'], 'Utilisation over six months (demo figures)', ['1', '2', '3', '4', '5', '6']),
});
