/** Options for the licensed 3D Health Twin views (Sagitta full body, Sulcara brain). The figures are the engine's synthetic example patient; the note says so. */
import type { Lang } from '../config';
import { localize } from '../i18n/t';

type C3 = Record<'sagitta' | 'sulcara', { note: string; label: string; fallback: string }>;
const COPY: Record<Lang, C3> = localize<C3>({
  en: {
    sagitta: { note: 'Demo data: a fictional patient and made-up findings.', label: 'Example full-body anatomy view', fallback: 'A 3D body view with findings, scans over time and a summary. Shown here with a fictional patient.' },
    sulcara: { note: 'Demo data: a fictional patient and made-up findings.', label: 'Example brain MRI reading view', fallback: 'A 3D brain view with regional volumes and findings. Shown here with a fictional patient.' },
  },
  ar: {
    sagitta: { note: 'بيانات تجريبية: مريض افتراضي ونتائج مختلقة.', label: 'عرض توضيحي لتشريح الجسم كاملا', fallback: 'عرض ثلاثي الأبعاد للجسم مع النتائج والفحوص عبر الزمن وملخص. يظهر هنا بمريض افتراضي.' },
    sulcara: { note: 'بيانات تجريبية: مريض افتراضي ونتائج مختلقة.', label: 'عرض توضيحي لقراءة رنين الدماغ', fallback: 'عرض ثلاثي الأبعاد للدماغ مع الأحجام الإقليمية والنتائج. يظهر هنا بمريض افتراضي.' },
  },
});

export function twin3dOptions(l: Lang, family: 'sagitta' | 'sulcara'): Record<string, unknown> {
  const c = COPY[l][family];
  return { note: c.note, label: c.label, fallback: c.fallback, locale: l, theme: 'dark' };
}
