/**
 * The scenario calculators of the pricing page (Depth Master 09 and 12.2, T24). Pure arithmetic in integer minor units; nothing is read from or sent to the network.
 *
 * ROI scenario: scheduled value = appointments a day x operating days x fee. Absence puts a share of it at risk; an assumed recovery rate wins back a share of THAT.
 * The result is an illustrative scenario from the visitor's own assumptions, never a promise. Time and money are kept apart so nothing is counted twice: the recovered
 * revenue is only the recovered share of the at-risk value; staff time saved is a separate, optional line; the subscription and extra charges are subtracted once.
 */
export interface RoiInput {
  dailyAppointments: string; operatingDays: string; fee: string; absencePct: string; recoveryPct: string;
  /** optional: hours of administration the visitor assumes are saved, and what an hour costs */
  adminHours?: string; hourlyCost?: string;
  /** what the visitor pays: blank means "not entered", and the result says it is before any subscription */
  subscription?: string; extraCharges?: string;
}
export type RoiField = keyof RoiInput;
export type RoiError = 'required' | 'invalid' | 'range';
export interface RoiResult {
  ok: true; currencyMinor: number;
  scheduledValue: number; atRiskValue: number; recoveredValue: number; laborSaving: number; subscription: number; extraCharges: number; net: number;
  subscriptionEntered: boolean; label: 'scenario';
}
export type RoiOutcome = RoiResult | { ok: false; errors: Partial<Record<RoiField, RoiError>> };

const AR = '٠١٢٣٤٥٦٧٨٩'; const FA = '۰۱۲۳۴۵۶۷۸۹';
const digits = (s: string): string => s.replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٫]/g, '.').replace(/[٬,\s]/g, '');
/** "1,234.5" or "١٢٣٤٫٥" -> minor units (x100) as an integer; null when it is not a plain non-negative decimal with at most two places */
export function minorOf(raw: string): number | null {
  const t = digits(raw.trim()); if (!/^\d{1,12}(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.'); return Number(w) * 100 + Number(f.padEnd(2, '0'));
}
/** percent with up to two decimals -> basis points (x100) */
const bpOf = (raw: string): number | null => { const m = minorOf(raw); return m === null || m > 10_000 ? null : m; };
const intOf = (raw: string, max: number): number | null => { const t = digits(raw.trim()); return /^\d{1,6}$/.test(t) && Number(t) <= max ? Number(t) : null; };
const half = (n: number, d: number): number => Math.floor((n * 2 + d) / (2 * d)); // round half up for non-negative integers

const LIMITS = { dailyAppointments: 1000, operatingDays: 31 } as const;

export function computeRoi(i: RoiInput): RoiOutcome {
  const errors: Partial<Record<RoiField, RoiError>> = {};
  const need = <T,>(f: RoiField, v: T | null, blank: boolean): T | null => { if (blank) { errors[f] = 'required'; return null; } if (v === null) { errors[f] = 'invalid'; return null; } return v; };
  const blank = (s: string | undefined) => !s || !s.trim();
  const appts = need('dailyAppointments', intOf(i.dailyAppointments, LIMITS.dailyAppointments), blank(i.dailyAppointments));
  const days = need('operatingDays', intOf(i.operatingDays, LIMITS.operatingDays), blank(i.operatingDays));
  const fee = need('fee', minorOf(i.fee), blank(i.fee));
  const absence = need('absencePct', bpOf(i.absencePct), blank(i.absencePct));
  const recovery = need('recoveryPct', bpOf(i.recoveryPct), blank(i.recoveryPct));
  const opt = (f: RoiField, v: string | undefined): number => { if (blank(v)) return 0; const m = minorOf(v!); if (m === null) { errors[f] = 'invalid'; return 0; } return m; };
  const hours = blank(i.adminHours) ? 0 : (() => { const m = minorOf(i.adminHours!); if (m === null || m > 24 * 31 * 100) { errors.adminHours = m === null ? 'invalid' : 'range'; return 0; } return m; })(); // hundredths of an hour
  const hourly = opt('hourlyCost', i.hourlyCost); const sub = opt('subscription', i.subscription); const extra = opt('extraCharges', i.extraCharges);
  if (hours > 0 && hourly === 0 && !blank(i.hourlyCost)) { /* an hourly cost of zero is allowed: the time line is then zero */ }
  if (appts === null || days === null || fee === null || absence === null || recovery === null || Object.keys(errors).length) return { ok: false, errors };

  const scheduledValue = appts * days * fee;
  const atRiskValue = half(scheduledValue * absence, 10_000);
  const recoveredValue = half(atRiskValue * recovery, 10_000);
  const laborSaving = half(hours * hourly, 100);
  const net = recoveredValue + laborSaving - sub - extra;
  return { ok: true, currencyMinor: 100, scheduledValue, atRiskValue, recoveredValue, laborSaving, subscription: sub, extraCharges: extra, net, subscriptionEntered: !blank(i.subscription), label: 'scenario' };
}

// ───────────── cost estimate from a published plan (editable volume assumptions) ─────────────
export interface PlanCostInput {
  /** from the live catalogue: never typed here */
  amount: string; currency: string; interval: 'MONTHLY' | 'ANNUAL'; unit: 'PER_TENANT' | 'PER_CLINICIAN'; includedClinicians: number; extraClinicianAmount: string | null;
  /** the visitor's assumptions */
  clinicians: string;
}
export interface PlanCost {
  ok: true; currency: string; periodMinor: number; extraMinor: number; extraClinicians: number; totalPeriodMinor: number; effectiveMonthlyMinor: number;
  /** charges the page cannot price: each says it is stated in the quote */
  quote: Array<'setup' | 'migration' | 'messages' | 'support' | 'training' | 'taxes' | 'payment' | 'commission'>; notice: 'extra-unpriced' | null;
}
const exp = (c: string): number => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2; } catch { return 2; } };
const toMinor = (a: string, c: string): number => { const e = exp(c); const [w = '0', f = ''] = a.split('.'); return Number(w) * 10 ** e + Number(f.padEnd(e, '0').slice(0, e) || '0'); };

export function estimatePlanCost(i: PlanCostInput): PlanCost | { ok: false; error: 'required' | 'invalid' } {
  if (!i.clinicians.trim()) return { ok: false, error: 'required' };
  const n = intOf(i.clinicians, 5000); if (n === null || n < 1) return { ok: false, error: 'invalid' };
  const base = toMinor(i.amount, i.currency);
  const periodMinor = i.unit === 'PER_CLINICIAN' ? base * n : base;
  const over = i.unit === 'PER_TENANT' ? Math.max(0, n - i.includedClinicians) : 0;
  // a clinician beyond the plan with no published extra price is NOT priced: the page says so instead of guessing
  const extraMinor = over > 0 && i.extraClinicianAmount ? toMinor(i.extraClinicianAmount, i.currency) * over : 0;
  const total = periodMinor + extraMinor;
  return { ok: true, currency: i.currency, periodMinor, extraMinor, extraClinicians: over, totalPeriodMinor: total, effectiveMonthlyMinor: i.interval === 'ANNUAL' ? Math.round(total / 12) : total,
    quote: ['setup', 'migration', 'messages', 'support', 'training', 'taxes', 'payment', 'commission'], notice: over > 0 && !i.extraClinicianAmount ? 'extra-unpriced' : null };
}
