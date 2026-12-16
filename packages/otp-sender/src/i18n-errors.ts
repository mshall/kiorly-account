/**
 * AR/EN/FR/ES user-facing OTP error copy for Keycloak / Passport-mediated phone OTP (FINAL-GAP-08).
 * Never includes the OTP value.
 */

import { FR } from './i18n-errors.fr.js';
import { ES } from './i18n-errors.es.js';

/** The four languages of the contract. The code is the stable semantic key; the text is display only and never carries the OTP. */
export type OtpErrorLocale = 'ar' | 'en' | 'fr' | 'es';

export type OtpErrorCode =
  | 'invalid_phone'
  | 'phone_rate_limited'
  | 'ip_rate_limited'
  | 'resend_cooldown'
  | 'locked'
  | 'send_failed'
  | 'expired'
  | 'wrong'
  | 'invalid'
  | 'no_challenge'
  | 'session_invalid'
  | 'realm_not_allowed'
  | 'delivery_gated'
  | 'already_used';

const EN: Record<OtpErrorCode, string | ((n: number) => string)> = {
  invalid_phone: 'Enter a valid mobile number in international format.',
  phone_rate_limited: 'Too many codes requested for this number. Try again in an hour.',
  ip_rate_limited: 'Too many requests from your network. Try again later.',
  resend_cooldown: 'Please wait before requesting another code.',
  locked: 'Too many wrong attempts. This number is locked for a short while.',
  send_failed: 'We could not send the code. Please try again.',
  expired: 'This code has expired. Request a new one.',
  wrong: (n: number) => `Incorrect code. ${n} attempt(s) left.`,
  invalid: 'Enter the numeric code.',
  no_challenge: 'Request a code first.',
  session_invalid: 'This sign-in session is no longer valid. Start again.',
  realm_not_allowed: 'Phone sign-in is not available for this account type.',
  delivery_gated: 'Live messaging is disabled. Use the synthetic test channel.',
  already_used: 'This code has already been used. Request a new one.',
};

const AR: Record<OtpErrorCode, string | ((n: number) => string)> = {
  invalid_phone: 'أدخل رقم هاتف صحيحًا بالصيغة الدولية.',
  phone_rate_limited: 'تم طلب رموز كثيرة لهذا الرقم. حاول مرة أخرى بعد ساعة.',
  ip_rate_limited: 'طلبات كثيرة من شبكتك. حاول لاحقًا.',
  resend_cooldown: 'يرجى الانتظار قبل طلب رمز آخر.',
  locked: 'محاولات خاطئة كثيرة. تم قفل هذا الرقم لفترة قصيرة.',
  send_failed: 'تعذر إرسال الرمز. حاول مرة أخرى.',
  expired: 'انتهت صلاحية الرمز. اطلب رمزًا جديدًا.',
  wrong: (n: number) => `الرمز غير صحيح. تبقّت ${n} محاولة.`,
  invalid: 'أدخل الرمز الرقمي.',
  no_challenge: 'اطلب رمزًا أولًا.',
  session_invalid: 'جلسة تسجيل الدخول لم تعد صالحة. ابدأ من جديد.',
  realm_not_allowed: 'تسجيل الدخول بالهاتف غير متاح لهذا النوع من الحساب.',
  delivery_gated: 'الرسائل الحية معطّلة. استخدم قناة الاختبار الاصطناعية.',
  already_used: 'تم استخدام هذا الرمز بالفعل. اطلب رمزًا جديدًا.',
};

export const OTP_ERROR_CODES: readonly OtpErrorCode[] = Object.keys(EN) as OtpErrorCode[];
const TABLES: Record<OtpErrorLocale, Record<OtpErrorCode, string | ((n: number) => string)>> = { ar: AR, en: EN, fr: FR, es: ES };

/** Unknown locale or code never throws: an unknown locale reads English, an unknown code reads the generic send failure. */
export function otpErrorMessage(
  locale: OtpErrorLocale,
  code: OtpErrorCode,
  attemptsLeft?: number,
): string {
  const table = Object.hasOwn(TABLES, locale) ? TABLES[locale] : EN;
  const v = table[code] ?? table.send_failed;
  return typeof v === 'function' ? v(attemptsLeft ?? 0) : v;
}
