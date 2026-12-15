/** Shared parsers for on-page scenario calculators (integer minor units; no I/O). */

const AR = '٠١٢٣٤٥٦٧٨٩'; const FA = '۰۱۲۳۴۵۶۷۸۹';
export const digits = (s: string): string => s.replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٫]/g, '.').replace(/[٬,\s]/g, '');

/** Plain non-negative decimal with at most two places → minor units (×100). */
export function minorOf(raw: string): number | null {
  const t = digits(raw.trim()); if (!/^\d{1,12}(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.'); return Number(w) * 100 + Number(f.padEnd(2, '0'));
}

/** Percent with up to two decimals → basis points (×100). */
export function bpOf(raw: string): number | null { const m = minorOf(raw); return m === null || m > 10_000 ? null : m; }

export function intOf(raw: string, max: number): number | null { const t = digits(raw.trim()); return /^\d{1,6}$/.test(t) && Number(t) <= max ? Number(t) : null; }

/** Non-negative integer rounding half up. */
export const half = (n: number, d: number): number => Math.floor((n * 2 + d) / (2 * d));

/**
 * Clinic-style recovered visit count as a continuous average (units ×100, e.g. 960 = 9.6 visits).
 * Money lines still half-up per step; contribution per visit uses this average, rounded only in display.
 */
export function continuousRecoveredUnitsHundredths(appts: number, days: number, absenceBp: number, recoveryBp: number): number {
  return Math.round((appts * days * absenceBp * recoveryBp) / 10_000 / 10_000 * 100);
}

/**
 * Radiology continuous recovered hours as hundredths (e.g. 810 = 8.1 h).
 * deviceHours × idleBp × utilRecoveryBp / 1e6, preserving decimal hours until display.
 */
export function continuousRecoveredHoursHundredths(deviceHours: number, idleBp: number, utilRecoveryBp: number): number {
  return Math.round((deviceHours * idleBp * utilRecoveryBp) / 1_000_000);
}

export type ParseError = 'required' | 'invalid' | 'range';

export function optMinor(f: string, raw: string | undefined, errors: Record<string, ParseError>): number {
  if (!raw || !raw.trim()) return 0;
  const m = minorOf(raw);
  if (m === null) { errors[f] = 'invalid'; return 0; }
  return m;
}

export function needMinor(f: string, raw: string | undefined, errors: Record<string, ParseError>): number | null {
  if (!raw || !raw.trim()) { errors[f] = 'required'; return null; }
  const m = minorOf(raw); if (m === null) { errors[f] = 'invalid'; return null; } return m;
}

export function needBp(f: string, raw: string | undefined, errors: Record<string, ParseError>): number | null {
  if (!raw || !raw.trim()) { errors[f] = 'required'; return null; }
  const m = bpOf(raw); if (m === null) { errors[f] = 'invalid'; return null; } return m;
}

export function needInt(f: string, raw: string | undefined, max: number, errors: Record<string, ParseError>): number | null {
  if (!raw || !raw.trim()) { errors[f] = 'required'; return null; }
  const m = intOf(raw, max); if (m === null) { errors[f] = 'invalid'; return null; } return m;
}

/** Subscription figure in monthly minor units (annual amounts are spread over 12). */
export function monthlySubMinor(raw: string | undefined, annualEquivalent: boolean, errors: Record<string, ParseError>): { monthly: number; entered: boolean } {
  if (!raw || !raw.trim()) return { monthly: 0, entered: false };
  const m = minorOf(raw);
  if (m === null) { errors.subscription = 'invalid'; return { monthly: 0, entered: true }; }
  return { monthly: annualEquivalent ? Math.round(m / 12) : m, entered: true };
}