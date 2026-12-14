/**
 * Phone normalization for Egyptian patient/provider Passport journeys (KA-02).
 * Always emits E.164 when valid; never invents a number from empty input.
 */

import { E164 } from './core.js';

/** Westernise Arabic-Indic / Eastern Arabic digits, then strip separators. */
export function westernDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
}

export function stripPhoneSeparators(raw: string): string {
  return westernDigits(raw).replace(/[\s\-().]/g, '');
}

export interface NormalizePhoneOptions {
  /** Digits only, no leading + (default Egypt `20`). */
  defaultCountryCallingCode?: string;
}

export type NormalizePhoneResult =
  | { ok: true; e164: string; countryCallingCode: string; nationalNumber: string }
  | { ok: false; reason: 'invalid_phone' };

/**
 * Normalise free-form mobile input to E.164.
 * Egypt examples: `01000000001`, `1000000001`, `+201000000001`, `00201000000001`.
 */
export function normalizePhone(raw: string, opts: NormalizePhoneOptions = {}): NormalizePhoneResult {
  const cc = (opts.defaultCountryCallingCode ?? '20').replace(/^\+/, '');
  if (!/^\d{1,3}$/.test(cc)) return { ok: false, reason: 'invalid_phone' };

  let s = stripPhoneSeparators(raw ?? '');
  if (!s) return { ok: false, reason: 'invalid_phone' };

  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (!s.startsWith('+') && s.startsWith('0') && cc === '20') {
    // Local Egyptian mobile: 01xxxxxxxxx → +201xxxxxxxxx
    s = `+${cc}${s.slice(1)}`;
  } else if (!s.startsWith('+')) {
    if (s.startsWith(cc)) s = `+${s}`;
    else s = `+${cc}${s}`;
  }

  if (!E164.test(s)) return { ok: false, reason: 'invalid_phone' };

  const digits = s.slice(1);
  // Prefer the configured default CC when the number starts with it; otherwise take 1–3 digit CC.
  let countryCallingCode = cc;
  let nationalNumber = digits;
  if (digits.startsWith(cc) && digits.length > cc.length) {
    countryCallingCode = cc;
    nationalNumber = digits.slice(cc.length);
  } else {
    const m = digits.match(/^(\d{1,3})(\d{6,14})$/);
    if (!m) return { ok: false, reason: 'invalid_phone' };
    countryCallingCode = m[1];
    nationalNumber = m[2];
  }

  if (!nationalNumber || nationalNumber.length < 6) return { ok: false, reason: 'invalid_phone' };
  return { ok: true, e164: s, countryCallingCode, nationalNumber };
}
