import { describe, expect, it } from 'vitest';
import { computeRoi, estimatePlanCost, minorOf, type RoiInput } from '../src/roi';

const base: RoiInput = { dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20', subscription: '699' };
const ok = (i: RoiInput) => { const r = computeRoi(i); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r; };

describe('T24: ROI arithmetic (the founder example is a test fixture, not a default)', () => {
  it('20 x 24 x 500 = 240,000 scheduled; 10% absence and 20% recovery = 4,800; minus 699 = 4,101', () => {
    const r = ok(base);
    expect(r.scheduledValue).toBe(24_000_000); expect(r.atRiskValue).toBe(2_400_000); expect(r.recoveredValue).toBe(480_000); expect(r.subscription).toBe(69_900); expect(r.net).toBe(410_100);
    expect(r.label).toBe('scenario'); expect(r.subscriptionEntered).toBe(true);
  });
  it('zero inputs give zeros, never NaN; the subscription alone then shows as a loss', () => {
    const z = ok({ ...base, dailyAppointments: '0' }); expect([z.scheduledValue, z.atRiskValue, z.recoveredValue]).toEqual([0, 0, 0]); expect(z.net).toBe(-69_900);
    expect(ok({ ...base, absencePct: '0' }).recoveredValue).toBe(0); expect(ok({ ...base, recoveryPct: '0' }).recoveredValue).toBe(0); expect(ok({ ...base, fee: '0' }).net).toBe(-69_900);
    for (const v of Object.values(ok({ ...base, dailyAppointments: '0', subscription: '' }))) expect(Number.isNaN(v)).toBe(false);
  });
  it('invalid inputs are named and produce no result: negative, text, too many places, out of range, 101 percent, blanks', () => {
    const bad = (o: Partial<RoiInput>) => { const r = computeRoi({ ...base, ...o }); return r.ok ? null : r.errors; };
    expect(bad({ dailyAppointments: '-1' })).toEqual({ dailyAppointments: 'invalid' }); expect(bad({ dailyAppointments: 'abc' })).toEqual({ dailyAppointments: 'invalid' });
    expect(bad({ dailyAppointments: '1.5' })).toEqual({ dailyAppointments: 'invalid' }); expect(bad({ dailyAppointments: '1001' })).toEqual({ dailyAppointments: 'invalid' });
    expect(bad({ operatingDays: '32' })).toEqual({ operatingDays: 'invalid' }); expect(bad({ fee: '5.005' })).toEqual({ fee: 'invalid' }); expect(bad({ fee: '' })).toEqual({ fee: 'required' });
    expect(bad({ absencePct: '101' })).toEqual({ absencePct: 'invalid' }); expect(bad({ recoveryPct: '-5' })).toEqual({ recoveryPct: 'invalid' }); expect(bad({ subscription: 'free' })).toEqual({ subscription: 'invalid' });
    expect(bad({ fee: 'Infinity' })).toEqual({ fee: 'invalid' }); expect(bad({ fee: '1e6' })).toEqual({ fee: 'invalid' });
    expect(bad({ dailyAppointments: '', fee: 'x' })).toEqual({ dailyAppointments: 'required', fee: 'invalid' });
  });
  it('Arabic digits and separators are read; the same scenario gives the same number', () => {
    expect(minorOf('٦٩٩')).toBe(69_900); expect(minorOf('1,234.5')).toBe(123_450); expect(minorOf('١٢٣٫٥٠')).toBe(12_350);
    expect(ok({ dailyAppointments: '٢٠', operatingDays: '٢٤', fee: '٥٠٠', absencePct: '١٠', recoveryPct: '٢٠', subscription: '٦٩٩' }).net).toBe(410_100);
  });
  it('time and revenue are not counted twice: staff time is its own line and the subscription and extras are subtracted once', () => {
    const r = ok({ ...base, adminHours: '10', hourlyCost: '50', extraCharges: '100' });
    expect(r.recoveredValue).toBe(480_000); expect(r.laborSaving).toBe(50_000); expect(r.net).toBe(480_000 + 50_000 - 69_900 - 10_000);
    // adding hours without an hourly cost adds nothing; an hourly cost without hours adds nothing
    expect(ok({ ...base, adminHours: '10' }).laborSaving).toBe(0); expect(ok({ ...base, hourlyCost: '50' }).laborSaving).toBe(0);
    // the scheduled value itself never enters the net
    expect(ok({ ...base, fee: '1000' }).net).toBe(ok({ ...base }).net + 480_000);
  });
  it('a blank subscription is allowed and the result says it is before any subscription', () => { const r = ok({ ...base, subscription: '' }); expect(r.subscriptionEntered).toBe(false); expect(r.net).toBe(480_000); });
  it('rounding is half up in minor units and never drifts: 33 x 7 x 19.99 at 7.5% absence and 33.3% recovery', () => {
    const r = ok({ dailyAppointments: '33', operatingDays: '7', fee: '19.99', absencePct: '7.5', recoveryPct: '33.3', subscription: '' });
    expect(r.scheduledValue).toBe(33 * 7 * 1999); expect(r.atRiskValue).toBe(Math.round(33 * 7 * 1999 * 0.075)); expect(Number.isInteger(r.recoveredValue)).toBe(true);
  });
});

describe('cost estimate from a published plan', () => {
  const plan = { amount: '699', currency: 'EGP', interval: 'MONTHLY' as const, unit: 'PER_TENANT' as const, includedClinicians: 1, extraClinicianAmount: '150' };
  it('the plan price, the extra clinicians at the published extra price, and every other charge named as a quote', () => {
    const r = estimatePlanCost({ ...plan, clinicians: '3' }); if (!r.ok) throw new Error();
    expect(r.periodMinor).toBe(69_900); expect(r.extraClinicians).toBe(2); expect(r.extraMinor).toBe(30_000); expect(r.totalPeriodMinor).toBe(99_900); expect(r.effectiveMonthlyMinor).toBe(99_900);
    expect(r.quote).toEqual(['setup', 'migration', 'messages', 'support', 'training', 'taxes', 'payment', 'commission']);
  });
  it('annual: the effective monthly cost is a twelfth of the year', () => { const r = estimatePlanCost({ ...plan, interval: 'ANNUAL', amount: '6990', extraClinicianAmount: null, clinicians: '1' }); if (!r.ok) throw new Error(); expect(r.effectiveMonthlyMinor).toBe(58_250); });
  it('an extra clinician with no published extra price is not priced and says so', () => {
    const r = estimatePlanCost({ ...plan, extraClinicianAmount: null, clinicians: '4' }); if (!r.ok) throw new Error(); expect(r.extraMinor).toBe(0); expect(r.notice).toBe('extra-unpriced');
  });
  it('a per-clinician plan multiplies; zero, blank, text and absurd counts are refused', () => {
    const r = estimatePlanCost({ ...plan, unit: 'PER_CLINICIAN', clinicians: '4' }); if (!r.ok) throw new Error(); expect(r.periodMinor).toBe(279_600);
    expect(estimatePlanCost({ ...plan, clinicians: '' })).toEqual({ ok: false, error: 'required' });
    for (const v of ['0', '-1', 'x', '1.5', '999999']) expect(estimatePlanCost({ ...plan, clinicians: v })).toEqual({ ok: false, error: 'invalid' });
  });
});
