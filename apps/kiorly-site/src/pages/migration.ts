/**
 * Migration center (Depth Master 12.2 and T23). States what the platform's import supports today, shows real mapping examples, explains how effort is
 * estimated from the actual file, what a rehearsal proves, who owns what, and how to correct and export. It claims no duration, price, system we have not
 * mapped, or customer result: where something is not confirmed the page says "ask us". The behaviour behind it is the Clinic import (spreadsheet templates,
 * preview, duplicate and error review, rollback) and the rehearsal rules in the Clinic `ops-depth/migration-rehearsal.core.ts`.
 */
import type { Lang, L10n } from '../config';
import { esc } from '../html';

const t = <T = string>(ar: T, en: T): L10n<T> => ({ ar, en });
type Row = [string, string];

export const MIGRATION_TITLE = t('نقل بياناتك إلى كيورلي', 'Moving your data to Kiorly');
export const MIGRATION_LEAD = t('ما نستورده اليوم، وكيف نجرّب النقل قبل أن يلمس بياناتك، وكيف تتراجع.', 'What we import today, how we rehearse the move before it touches your data, and how you go back.');

const SOURCES: L10n<Row[]> = t([
  ['ملفات إكسل وCSV بقوالبنا', 'مدعومة اليوم: المرضى، المواعيد، قائمة الأسعار، الموظفون. العناوين تُقبل بالعربية أو الإنجليزية.'],
  ['تصدير من نظامك الحالي', 'لا ندعي دعم منتج بعينه. يربط فريقنا أعمدة ملفك بقالبنا يدويا مرة واحدة، ثم تُنفذ الخطوات نفسها.'],
  ['صيغ أخرى', 'اسأل عن الصيغة قبل أن تلتزم. لا نعد بما لم نختبره.'],
], [
  ['Excel and CSV files in our templates', 'Supported today: patients, appointments, price list, staff. Headers are accepted in Arabic or English.'],
  ['An export from your current system', 'We do not claim support for a named product. Our team maps your file columns to our template by hand once, then the same steps run.'],
  ['Other formats', 'Ask about the format before you commit. We do not promise what we have not tested.'],
]);

const MAPPING: L10n<Row[]> = t([
  ['الموبايل ← رقم الهاتف', 'يُوحَّد الرقم المصري: الصيغ 010 و+20 و٠١٠ تعطي المريض نفسه.'],
  ['الاسم الأول (عربي) ← الاسم بالعربية', 'العناوين العربية والإنجليزية ومفاتيح القالب تُقرأ كلها.'],
  ['التاريخ والوقت ← موعد', 'التاريخ بصيغة يوم/شهر/سنة والوقت ساعة:دقيقة.'],
  ['عمود غير معروف', 'يظهر في المعاينة كعمود غير مربوط ولا يُستورد بصمت.'],
], [
  ['Mobile -> phone number', 'Egyptian numbers are normalised: 010, +20 and Arabic-digit forms give the same patient.'],
  ['First name (Arabic) -> Arabic name', 'Arabic labels, English labels and the template keys are all read.'],
  ['Date and time -> appointment', 'Dates as day/month/year and time as hour:minute.'],
  ['An unknown column', 'It shows in the preview as unmapped and is never imported silently.'],
]);

const EFFORT: L10n<string[]> = t([
  'الجهد يُحسب من حجم ملفك الفعلي بعد رفعه: عدد الصفوف، وعدد صفوف المراجعة والأخطاء.',
  'سرعة الاستيراد وزمن المراجعة يُقاسان في أول تجربة نقل. قبل ذلك يظهر التقدير مكتوبا عليه "مفترض" ولا يُقدَّم كقياس.',
  'إن كثرت الصفوف المطلوب مراجعتها أو كان في الملف مواعيد وأرصدة، نوصي بنقل بمساعدة فريق الدعم.',
], [
  'Effort is computed from your actual file once uploaded: the number of rows and the number of rows needing review or rejected.',
  'Import speed and review time are measured in your first rehearsal. Until then the estimate is labelled "assumed" and is never presented as a measurement.',
  'When many rows need review, or the file includes appointments and balances, we recommend an assisted move with the support team.',
]);

const REHEARSAL: L10n<string[]> = t([
  'قبل التجربة: نسجل عدد السجلات من كل نوع ومجاميع المبالغ ورقما مرجعيا للحالة.',
  'التجربة: استيراد كامل لنسخة معزولة أو بإمكانية تراجع. بعدها نقارن العدد والمبالغ بما كان قبلها زائد ما أنشأه الاستيراد، ويجب أن يغلق عدّ الصفوف: المقروءة تساوي المنشأة والمكررة والمرفوضة وقيد المراجعة.',
  'التراجع: نعيد البيانات إلى حالتها الأولى ونتأكد أن الأعداد والمبالغ والرقم المرجعي تطابق ما قبل التجربة تماما.',
  'لا يُسمح بالاستيراد الفعلي إلا بعد نجاح تجربة على الملف نفسه. إن تغير الملف تُعاد التجربة.',
], [
  'Before the rehearsal we record the number of records of each kind, the money totals and a reference checksum of the state.',
  'The rehearsal is a full import into an isolated copy or one that can be rolled back. We then compare counts and totals with the starting state plus what the import created, and the row count must close: rows read equal created, duplicate, rejected and in review.',
  'Rollback returns the data to its first state and we check that counts, totals and the checksum match the state before the rehearsal exactly.',
  'A real import is allowed only after a rehearsal of the same file passes. If the file changes, the rehearsal is run again.',
]);

const SUPPORT: L10n<Row[]> = t([
  ['بنفسك', 'تناسب الملفات المطابقة للقالب مع قلة المراجعات. المسؤول: مدير المنشأة.'],
  ['بمساعدة في الربط', 'تختلف الأعمدة عن القالب: يربطها الدعم مرة ثم تنفذ أنت الاستيراد. المسؤول: الدعم مع مدير المنشأة.'],
  ['بتنفيذ الدعم', 'عند وجود مواعيد أو أرصدة: ينفذ الدعم التجربة بحضور المسؤول المالي عندك الذي يوقّع على المجاميع.'],
], [
  ['Self-service', 'Fits files that match the template with few reviews. Owner: the facility manager.'],
  ['Assisted mapping', 'Columns differ from the template: support maps them once and you run the import. Owner: support with the facility manager.'],
  ['Support-run', 'When appointments or balances are included: support runs the rehearsal with your finance owner present, who signs off the totals.'],
]);

const OWN: L10n<string[]> = t([
  'بيانات منشأتك ملك لك. أنت صاحب القرار في الاستيراد والتصحيح والتصدير.',
  'التصحيح: تصحح السجل داخل التطبيق ويبقى سجل بمن غيّر ومتى. استيراد لاحق لا يكتب فوق تعديل أحدث.',
  'التصدير: تستطيع تصدير بياناتك في أي وقت بالصيغة المتاحة للمنتج. اسأل عن الصيغة التي تحتاجها قبل أن تلتزم.',
], [
  'Your facility\'s data is yours. You decide on import, correction and export.',
  'Correction: you fix a record in the app and a history of who changed what and when is kept. A later import never overwrites a newer edit.',
  'Export: you can export your data at any time in the format available for the product. Ask for the format you need before you commit.',
]);

export const MIGRATION_L = {
  sources: t('الأنظمة والملفات المدعومة', 'Supported sources'), mapping: t('أمثلة على ربط الأعمدة', 'Mapping examples'), effort: t('كيف نقدّر الجهد', 'How effort is estimated'),
  rehearsal: t('تجربة النقل القابلة للتراجع', 'The reversible rehearsal'), support: t('خيارات الدعم', 'Support options'), own: t('الملكية والتصحيح والتصدير', 'Ownership, correction and export'),
  ask: t('اطلب خطة نقل', 'Ask for a migration plan'),
};

export function migrationBody(l: Lang): string {
  const rows = (r: Row[]) => `<dl class="facts">${r.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  const list = (r: string[]) => `<ul class="ticks">${r.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const sec = (id: string, h: string, inner: string) => `<h2 id="mig-${id}">${esc(h)}</h2>${inner}`;
  return `<section class="sec" aria-labelledby="mig-sources" data-migration-center><div class="wrap narrow">`
    + sec('sources', MIGRATION_L.sources[l], rows(SOURCES[l])) + sec('mapping', MIGRATION_L.mapping[l], rows(MAPPING[l])) + sec('effort', MIGRATION_L.effort[l], list(EFFORT[l]))
    + sec('rehearsal', MIGRATION_L.rehearsal[l], `<ol class="steps">${REHEARSAL[l].map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`)
    + sec('support', MIGRATION_L.support[l], rows(SUPPORT[l])) + sec('own', MIGRATION_L.own[l], list(OWN[l]))
    + `<p class="legal-cta"><a class="btn big" href="/${l}/request-demo/">${esc(MIGRATION_L.ask[l])}</a></p></div></section>`;
}

export const MIGRATION_TEXT: L10n<string[]> = t(
  [...SOURCES.ar, ...MAPPING.ar, ...SUPPORT.ar].flat().concat(EFFORT.ar, REHEARSAL.ar, OWN.ar),
  [...SOURCES.en, ...MAPPING.en, ...SUPPORT.en].flat().concat(EFFORT.en, REHEARSAL.en, OWN.en),
);
