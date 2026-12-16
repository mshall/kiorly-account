import { createContext, useContext } from 'react';
import { SUPPORT_OFF, supportFromFlags, readLocaleHint, resolveUi, safeStore, type Lang, type Support } from '@kiorly/locale';
import { fr } from './i18n-fr';
import { es } from './i18n-es';

export type { Lang };
const en = {
  appName: 'Kiorly', skip: 'Skip to content', language: 'العربية', theme: 'Theme', themeLight: 'Light', themeDark: 'Dark', themeAuto: 'System',
  tagline: 'One sign-in for every Kiorly workplace', langToggle: 'Language',
  signInTitle: 'Sign in', signInLede: 'Select the product your team works in', productChooser: 'Workplace', switchNote: 'Switching workspace: choose the product you want to open.',
  nurseHint: 'Nurses, aides and dispatchers sign in with their Kiorly Clinic account; you land on today\'s home visits.',
  method: 'Sign-in method', methodPassport: 'Kiorly Passport', methodPassword: 'Password',
  signInBtn: 'Sign in with Kiorly Passport', passportHint: 'Uses your verified phone number. Your owner links it to your staff account.',
  email: 'Email', password: 'Password', org: 'Lab organisation (optional)', orgHint: 'only if your e-mail is used in several labs', submit: 'Sign in', submitting: 'Signing in...',
  invalid: 'Wrong email or password', invalidLab: 'Wrong email or password', rateLimited: 'Too many attempts. Wait a minute and try again.', network: 'Cannot reach the server. Check your connection.',
  notAllowed: 'This sign-in is not available from here. Use the product\'s own login.', passwordDisabled: (p: string) => `${p} signs in with Kiorly Passport only. Use the Passport button.`, serverError: 'Something went wrong. Try again.',
  patientNote: 'Looking for patient booking? That stays on Kiorly.', patientLink: 'Go to Kiorly', newHere: 'New to this product?', createWorkspace: (p: string) => `Create a ${p} workspace`,
  callbackWorking: 'Signing you in...', callbackFailed: 'We could not complete the sign-in.', tryAgain: 'Try again',
  hintTitle: (p: string) => `Your account has a ${p} workspace`, hintLede: (chosen: string, p: string) => `You chose ${chosen}, but this account belongs to ${p}. You can open either.`, hintOpen: (p: string) => `Open ${p}`, hintContinue: (p: string) => `Continue to ${p}`,
  editionOf: 'Edition of Kiorly Clinic',
  opening: (p: string) => `Opening ${p}...`, openingFallback: 'Nothing happened?', openNow: 'Open now',
  signedInAs: (n: string) => `Signed in as ${n}`, signOut: 'Sign out', signingOut: 'Signing you out...',
  product: { clinic: 'Kiorly Clinic', nurse: 'Kiorly Nurse', pharmacy: 'Kiorly Pharmacy', lab: 'Kiorly Lab', radiology: 'Kiorly Radiology', dental: 'Kiorly Dental' },
  short: { clinic: 'Kiorly Clinic', nurse: 'Kiorly Nurse', pharmacy: 'Kiorly Pharmacy', lab: 'Kiorly Lab', radiology: 'Kiorly Radiology', dental: 'Kiorly Dental' },
  tile: { clinic: 'Clinic', nurse: 'Nurse', pharmacy: 'Pharmacy', lab: 'Lab', radiology: 'Radiology', dental: 'Dental' },
  passportOnlyHint: 'This product signs you in with Kiorly Passport.',
  paneHeadline: 'One sign-in for your whole workplace', paneSub: 'Open the product your team works in, with a single secure account.',
  hl: { clinic: 'Appointments, records and billing', nurse: 'Home visits and field care', pharmacy: 'Dispensing, stock and sales', lab: 'Orders, results and reports', radiology: 'Bookings, imaging and reports', dental: 'Charts, treatment plans and billing' },
  paneTrust: 'Secure sign-in with Kiorly Passport', byKiorly: 'by Kiorly',
};
const ar: typeof en = {
  appName: 'كيورلي', skip: 'تخطي إلى المحتوى', language: 'English', theme: 'المظهر', themeLight: 'فاتح', themeDark: 'داكن', themeAuto: 'النظام',
  tagline: 'تسجيل دخول واحد لكل أماكن العمل على كيورلي', langToggle: 'اللغة',
  signInTitle: 'تسجيل الدخول', signInLede: 'اختر المنتج الذي يعمل به فريقك', productChooser: 'مكان العمل', switchNote: 'تبديل مساحة العمل: اختر المنتج الذي تريد فتحه.',
  nurseHint: 'يسجّل الممرضون والمساعدون والمنسّقون الدخول بحساب كيورلي كلينك، وتصل مباشرةً إلى زيارات اليوم المنزلية.',
  method: 'طريقة الدخول', methodPassport: 'كيورلي باسبورت', methodPassword: 'كلمة المرور',
  signInBtn: 'الدخول عبر كيورلي باسبورت', passportHint: 'يستخدم رقم هاتفك الموثّق. يربطه المالك بحساب الموظف الخاص بك.',
  email: 'البريد الإلكتروني', password: 'كلمة المرور', org: 'مؤسسة المعمل (اختياري)', orgHint: 'فقط إذا كان بريدك مستخدماً في عدة معامل', submit: 'دخول', submitting: 'جارٍ الدخول...',
  invalid: 'البريد أو كلمة المرور غير صحيحة', invalidLab: 'البريد أو كلمة المرور غير صحيحة', rateLimited: 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', network: 'تعذّر الوصول إلى الخادم. تحقق من الاتصال.',
  notAllowed: 'هذا الدخول غير متاح من هنا. استخدم صفحة دخول المنتج نفسه.', passwordDisabled: (p: string) => `${p} يعمل بالدخول عبر كيورلي باسبورت فقط. استخدم زر باسبورت.`, serverError: 'حدث خطأ ما. حاول مرة أخرى.',
  patientNote: 'تبحث عن حجز المرضى؟ هذا يبقى على كيورلي.', patientLink: 'الذهاب إلى كيورلي', newHere: 'جديد على هذا المنتج؟', createWorkspace: (p: string) => `إنشاء مساحة عمل ${p}`,
  callbackWorking: 'جارٍ تسجيل دخولك...', callbackFailed: 'تعذّر إكمال تسجيل الدخول.', tryAgain: 'حاول مرة أخرى',
  hintTitle: (p: string) => `حسابك لديه مساحة عمل ${p}`, hintLede: (chosen: string, p: string) => `اخترت ${chosen}، لكن هذا الحساب ينتمي إلى ${p}. يمكنك فتح أيٍّ منهما.`, hintOpen: (p: string) => `فتح ${p}`, hintContinue: (p: string) => `المتابعة إلى ${p}`,
  editionOf: 'نسخة من كيورلي للعيادات',
  opening: (p: string) => `جارٍ فتح ${p}...`, openingFallback: 'لم يحدث شيء؟', openNow: 'افتح الآن',
  signedInAs: (n: string) => `مسجّل الدخول باسم ${n}`, signOut: 'تسجيل الخروج', signingOut: 'جارٍ تسجيل خروجك...',
  product: { clinic: 'كيورلي للعيادات', nurse: 'كيورلي للتمريض', pharmacy: 'كيورلي للصيدليات', lab: 'كيورلي لاب', radiology: 'كيورلي للأشعة', dental: 'كيورلي لطب الأسنان' },
  short: { clinic: 'كيورلي للعيادات', nurse: 'كيورلي للتمريض', pharmacy: 'كيورلي للصيدليات', lab: 'كيورلي لاب', radiology: 'كيورلي للأشعة', dental: 'كيورلي لطب الأسنان' },
  tile: { clinic: 'العيادة', nurse: 'التمريض', pharmacy: 'الصيدلية', lab: 'المعمل', radiology: 'الأشعة', dental: 'الأسنان' },
  passportOnlyHint: 'يسجّل هذا المنتج دخولك عبر كيورلي باسبورت.',
  paneHeadline: 'تسجيل دخول واحد لكل مكان عملك', paneSub: 'افتح المنتج الذي يعمل به فريقك بحساب واحد آمن.',
  hl: { clinic: 'المواعيد والملفات والفواتير', nurse: 'الزيارات المنزلية والرعاية الميدانية', pharmacy: 'الصرف والمخزون والمبيعات', lab: 'الطلبات والنتائج والتقارير', radiology: 'الحجوزات والتصوير والتقارير', dental: 'المخططات وخطط العلاج والفواتير' },
  paneTrust: 'تسجيل دخول آمن عبر كيورلي باسبورت', byKiorly: 'من كيورلي',
};
export const DICT: Record<Lang, Dict> = { en, ar, fr, es };
export type Dict = typeof en;
export const LangCtx = createContext<{ lang: Lang; t: Dict }>({ lang: 'en', t: en });
export const useT = () => useContext(LangCtx);

/**
 * French and Spanish follow the flags platform.i18n_fr and platform.i18n_es (default OFF). This app is a static bundle, so the switch is a build value:
 * VITE_KX_FLAG_PLATFORM_I18N_FR=true (or _ES). Anything else keeps Arabic and English only.
 */
const env = (typeof import.meta !== 'undefined' ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env : undefined) ?? {};
export const homeSupport = (e: Record<string, string | undefined> = env): Support =>
  e.VITE_KX_FLAG_PLATFORM_I18N_FR === 'true' || e.VITE_KX_FLAG_PLATFORM_I18N_ES === 'true'
    ? supportFromFlags((k) => (k === 'platform.i18n_fr' && e.VITE_KX_FLAG_PLATFORM_I18N_FR === 'true') || (k === 'platform.i18n_es' && e.VITE_KX_FLAG_PLATFORM_I18N_ES === 'true'))
    : SUPPORT_OFF;

/** The shared preference model (kiorly.lang + the legacy kh.lang, nothing saved is lost). A link such as /signin?lang=fr is this view only and is not saved. Home's own fallback stays English. */
export const initialLang = (support: Support = homeSupport()): Lang => {
  const store = safeStore(typeof localStorage === 'undefined' ? undefined : localStorage);
  const url = typeof location === 'undefined' ? null : readLocaleHint(location.href, support);
  return resolveUi(store, 'home', { url, system: typeof navigator === 'undefined' ? null : navigator.languages, market: 'en' }, support).lang;
};
