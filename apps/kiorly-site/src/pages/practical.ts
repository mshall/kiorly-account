/**
 * What a buyer asks before signing, stated only as far as it is true today (Depth Master 07). Shared by the six product pages.
 * Nothing here promises a duration, a price, a training course or a customer result: where the programme has not confirmed something the line says so.
 * Migration describes the platform's assisted import (Excel/CSV and documented dump formats: preview, duplicate and error review, two-person approval, rollback).
 */
import type { L10n } from '../config';
import type { Lang } from '../i18n/locales';
import type { Pair } from './types';

import { t } from '../i18n/t';
export type PracticalState = 'included' | 'setup' | 'notLive' | 'ask';
export type PracticalRow = { id: 'setup' | 'migration' | 'training' | 'support' | 'pricing' | 'portability' | 'evidence'; title: string; text: string; state: PracticalState };

export const PRACTICAL_TITLE = t('قبل أن تبدأ: الإعداد والنقل والدعم', 'Before you start: setup, migration and support');
export const PRACTICAL_LEAD = t('ما نؤكده اليوم وما لم نؤكده بعد، دون وعود بمدة أو نتيجة.', 'What we can confirm today and what we cannot yet, with no promise of a duration or a result.');

export const PRACTICAL: L10n<PracticalRow[]> = t([
  { id: 'setup', title: 'الإعداد', text: 'نتحقق من بياناتك وترخيصك أولا، ثم تفتح مساحة عملك. مدة الإعداد تختلف حسب حجم منشأتك، ونحددها معك قبل أن تلتزم.', state: 'setup' },
  { id: 'migration', title: 'نقل بياناتك', text: 'نستورد ملفات إكسل وCSV وبعض صيغ الأنظمة القديمة الموثقة بمساعدة فريقنا: معاينة، ومراجعة المكرر والأخطاء، وموافقة شخصين، وإمكانية التراجع. لا يُنشر شيء قبل موافقتك.', state: 'setup' },
  { id: 'training', title: 'التدريب', text: 'اسأل عن مواد التدريب العربية المتاحة لكل دور قبل الاعتماد عليها.', state: 'notLive' },
  { id: 'support', title: 'الدعم', text: 'قنوات الدعم وساعاته وأوقات الاستجابة لم تُعتمد بعد. اسأل عنها.', state: 'ask' },
  { id: 'pricing', title: 'الأسعار', text: 'أسعار الباقات تأتي من المنصة وتظهر في صفحة الباقات. اشتراك البرنامج منفصل عن أي رسوم على مرضى جدد يصلون عبر السوق، وتُعرض لك بوضوح.', state: 'included' },
  { id: 'portability', title: 'تصدير بياناتك', text: 'بيانات منشأتك ملك لك. صيغ التصدير تختلف حسب المنتج: اسأل عن الصيغة التي تحتاجها قبل أن تلتزم. إيقاف الربط بالسوق لا يحذف سجلاتك ولا يلغي التزامات قائمة.', state: 'ask' },
  { id: 'evidence', title: 'تجارب العملاء', text: 'لم ننشر بعد قصة عميل معتمدة. لن نعرض نتيجة أو رقما دون موافقة صاحبه.', state: 'notLive' },
], [
  { id: 'setup', title: 'Setup', text: 'We verify your details and licence first, then your workspace opens. Setup time depends on the size of your facility; we agree it with you before you commit.', state: 'setup' },
  { id: 'migration', title: 'Moving your data', text: 'With our team we import Excel and CSV files and some documented legacy formats: a preview, review of duplicates and errors, approval by two people and a rollback. Nothing is published before you approve.', state: 'setup' },
  { id: 'training', title: 'Training', text: 'Arabic training material for each role is not available yet. Ask about the current offer before you rely on it.', state: 'notLive' },
  { id: 'support', title: 'Support', text: 'Support channels, hours and response times are not confirmed yet. Ask us.', state: 'ask' },
  { id: 'pricing', title: 'Pricing', text: 'Plan prices come from the platform and appear with the plans. The software subscription is separate from any charge for new patients who arrive through the marketplace, and both are shown to you clearly.', state: 'included' },
  { id: 'portability', title: 'Exporting your data', text: 'Your facility\'s data is yours. Export formats differ by product: ask for the format you need before you commit. Disconnecting from the marketplace does not delete your records or cancel existing obligations.', state: 'ask' },
  { id: 'evidence', title: 'Customer evidence', text: 'We have not published an approved customer story yet. We will not show a result or a figure without its owner\'s approval.', state: 'notLive' },
]);

export const asPairs = (l: Lang): Pair[] => PRACTICAL[l].map((r) => [r.title, r.text]);
