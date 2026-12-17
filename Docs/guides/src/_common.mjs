// Shared defaults for account-side guides. The product source commit is injected by the build from the label lock.
export const PASSPORT = {
  area: 'account', product: 'kiorly-passport', surface: 'passport-ui', labelSurface: 'passport', coverSurface: 'passport', device: 'web', module: 'passport-account',
  contentOwner: 'KFB-ACCOUNT-MOBILE', lastVerifiedResult: 'LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN',
  persona: 'any signed-in Kiorly Passport account holder',
};
export const FEEDBACK = {
  en: 'Tell us if this page did not match your screen (page title and the step number are enough).',
  ar: 'لو الصفحة دي مش مطابقة لشاشتك، ابعتلنا عنوان الصفحة ورقم الخطوة.',
  fr: 'Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).',
  es: 'Avísenos si esta página no coincide con su pantalla (basta con el título y el número del paso).',
};
export const APPLY = {
  area: 'provider', product: 'kiorly-provider-application', surface: 'marketplace-web /apply', labelSurface: 'apply', coverSurface: 'apply', device: 'web', module: 'provider-application',
  contentOwner: 'KFB-ACCOUNT-MOBILE', lastVerifiedResult: 'LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN',
  persona: 'a provider applicant (independent professional or organisation owner)',
  gates: ['feature flag kiorly.provider_applicant_portal (page shows "Applications are paused right now" when off)', 'verified Kiorly account'],
};
export const CLINIC_WEB = {
  area: 'owner-finance', product: 'kiorly-clinic-web', surface: 'clinic-web', labelSurface: 'clinic', coverSurface: 'clinic-plan', device: 'web', module: 'plan-billing',
  contentOwner: 'KFB-ACCOUNT-MOBILE (shared with KFB-CLINIC)', lastVerifiedResult: 'LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN',
  persona: 'the organisation owner, group admin or clinic admin',
};
