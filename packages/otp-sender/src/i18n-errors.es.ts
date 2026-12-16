import type { OtpErrorCode } from './i18n-errors.js';

/**
 * Spanish user-facing OTP error copy (register: usted). Review status: MACHINE_DRAFT (TEST only, hidden behind platform.i18n_es).
 * Never includes the code.
 */
export const ES: Record<OtpErrorCode, string | ((n: number) => string)> = {
  invalid_phone: 'Introduzca un número de móvil válido en formato internacional.',
  phone_rate_limited: 'Se han solicitado demasiados códigos para este número. Inténtelo de nuevo dentro de una hora.',
  ip_rate_limited: 'Demasiadas solicitudes desde su red. Inténtelo de nuevo más tarde.',
  resend_cooldown: 'Espere antes de solicitar otro código.',
  locked: 'Demasiados intentos erróneos. Este número está bloqueado durante un breve periodo.',
  send_failed: 'No pudimos enviar el código. Inténtelo de nuevo.',
  expired: 'Este código ha caducado. Solicite uno nuevo.',
  wrong: (n: number) => (n === 1 ? 'Código incorrecto. Queda 1 intento.' : `Código incorrecto. Quedan ${n} intentos.`),
  invalid: 'Introduzca el código numérico.',
  no_challenge: 'Solicite primero un código.',
  session_invalid: 'Esta sesión de inicio de sesión ya no es válida. Comience de nuevo.',
  realm_not_allowed: 'El inicio de sesión por teléfono no está disponible para este tipo de cuenta.',
  delivery_gated: 'Los mensajes reales están desactivados. Use el canal de pruebas sintético.',
  already_used: 'Este código ya se ha usado. Solicite uno nuevo.',
};
