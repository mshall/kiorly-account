import { t } from './i18n/t';
/** Words for the sections that show the licensed visuals. Illustrations only: no claim, figure or patient data. */
export const PREMIUM = {
  orbit: {
    title: t('منصة واحدة مترابطة', 'One platform, connected'),
    label: t('رسم توضيحي لأربعة منتجات من كيورلي حول منصة مشتركة', 'Illustration of four Kiorly products around one shared platform'),
    bodies: t([{ name: 'العيادة', note: 'للعيادات الطبية' }, { name: 'الصيدلية', note: 'للصيدليات' }, { name: 'المعمل', note: 'للمعامل' }, { name: 'الأشعة', note: 'لمراكز الأشعة' }],
      [{ name: 'Clinic', note: 'For medical practices' }, { name: 'Pharmacy', note: 'For pharmacies' }, { name: 'Lab', note: 'For laboratories' }, { name: 'Radiology', note: 'For imaging centres' }]),
  },
  eye: { title: t('رؤية واضحة', 'Seen clearly'), note: t('رسم توضيحي. ليس صورة طبية ولا يوجد هنا أي فحص لعينيك.', 'Illustration. It is not a medical image and nothing here examines your eyes.') },
  body: { title: t('الإنسان بأكمله', 'The whole person'), note: t('رسم توضيحي. اضغط لإعادة العرض.', 'Illustration. Select it to play again.') },
} as const;
