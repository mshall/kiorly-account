import { describe, it, expect } from 'vitest';
import { OTP_ERROR_CODES, otpErrorMessage, type OtpErrorLocale } from '../src/index.js';

const LOCALES: OtpErrorLocale[] = ['ar', 'en', 'fr', 'es'];

describe('OTP error codes in four languages', () => {
  it('has 14 stable semantic codes', () => { expect(OTP_ERROR_CODES.length).toBe(14); });
  it('every code has distinct non-empty text in every language, never the raw code name or a 6-digit code', () => {
    for (const c of OTP_ERROR_CODES) {
      const texts = LOCALES.map((l) => otpErrorMessage(l, c, 2));
      for (const t of texts) { expect(t.trim().length, c).toBeGreaterThan(5); expect(t, c).not.toMatch(/_/); expect(t).not.toMatch(/\b\d{6}\b/); }
      expect(new Set(texts).size, c).toBe(4);
    }
  });
  it('Arabic is Arabic script; French and Spanish contain none', () => {
    expect(otpErrorMessage('ar', 'expired')).toMatch(/[؀-ۿ]/);
    expect(otpErrorMessage('fr', 'expired')).toBe('Ce code a expiré. Demandez-en un nouveau.');
    expect(otpErrorMessage('es', 'expired')).toBe('Este código ha caducado. Solicite uno nuevo.');
    for (const l of ['fr', 'es'] as const) for (const c of OTP_ERROR_CODES) expect(otpErrorMessage(l, c, 1)).not.toMatch(/[؀-ۿ]/);
  });
  it('the wrong-code message pluralises and reports attempts left', () => {
    expect(otpErrorMessage('fr', 'wrong', 1)).toBe('Code incorrect. Il reste 1 tentative.');
    expect(otpErrorMessage('fr', 'wrong', 3)).toBe('Code incorrect. Il reste 3 tentatives.');
    expect(otpErrorMessage('es', 'wrong', 1)).toBe('Código incorrecto. Queda 1 intento.');
    expect(otpErrorMessage('es', 'wrong', 4)).toBe('Código incorrecto. Quedan 4 intentos.');
    expect(otpErrorMessage('en', 'wrong', 2)).toContain('2');
  });
  it('an unknown locale reads English and an unknown code reads the generic send failure; neither throws', () => {
    expect(otpErrorMessage('de' as never, 'expired')).toBe(otpErrorMessage('en', 'expired'));
    expect(otpErrorMessage('fr', 'no_such_code' as never)).toBe(otpErrorMessage('fr', 'send_failed'));
    expect(otpErrorMessage('__proto__' as never, 'expired')).toBe(otpErrorMessage('en', 'expired'));
  });
});
