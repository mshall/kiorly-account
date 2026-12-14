import { describe, expect, it } from 'vitest';
import { continuousRecoveredUnitsHundredths } from '../src/calc-parse';
import { computeRoi, minorOf } from '../src/roi';
import { computeSectorRoi, SECTOR_PRESETS } from '../src/sector-roi';

describe('T26: sector-specific calculator math', () => {
  it('break-even visits: monthly cost EGP 699 and contribution EGP 350 per recovered visit → 2', () => {
    const r = computeSectorRoi({
      sector: 'clinic',
      dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20',
      variableCostPct: '30', contributionPerUnit: '350', subscription: '699', extraCharges: '',
    });
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.contributionPerRecoveredUnit).toBe(35_000);
    expect(r.subscriptionMonthly).toBe(69_900);
    expect(r.breakEvenRecoveredUnits).toBe(2);
  });

  it('zero contribution per unit yields no break-even count', () => {
    const r = computeSectorRoi({
      sector: 'clinic',
      dailyAppointments: '0', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20',
      contributionPerUnit: '0', subscription: '699',
    });
    if (!r.ok) throw new Error();
    expect(r.breakEvenReason).toBe('zero-contribution');
    expect(r.breakEvenRecoveredUnits).toBeNull();
  });

  it('annual subscription is converted to a monthly equivalent for break-even', () => {
    const r = computeSectorRoi({
      sector: 'nurse',
      visitsMonth: '100', cancellationPct: '10', avgVisitFee: '400', cancellationRecoveryPct: '20',
      cancellationsMonth: '10', travelCostPerCancel: '50', travelRecoveryPct: '20',
      contributionPerUnit: '300', subscription: '8388', subscriptionAnnual: '1',
    });
    if (!r.ok) throw new Error();
    expect(r.subscriptionMonthly).toBe(69_900);
  });

  it('invalid percentages and Arabic digits are refused or normalised like T24', () => {
    const bad = computeSectorRoi({
      sector: 'pharmacy',
      expiringValue: 'x', expiryLossPct: '101', expiryRecoveryPct: '10', stockoutsMonth: '1',
      avgStockoutSale: '10', stockoutRecoveryPct: '10', marginPct: '20',
    });
    expect(bad.ok).toBe(false);
    const ar = computeSectorRoi({
      sector: 'clinic',
      dailyAppointments: '٢٠', operatingDays: '٢٤', fee: '٥٠٠', absencePct: '١٠', recoveryPct: '٢٠',
      contributionPerUnit: '٣٥٠', subscription: '٦٩٩',
    });
    if (!ar.ok) throw new Error();
    expect(minorOf('٣٥٠')).toBe(35_000);
    expect(ar.breakEvenRecoveredUnits).toBe(2);
  });

  it('clinic-only fields differ from nursing inputs in presets (sector switch contract)', () => {
    expect(SECTOR_PRESETS.clinic.expected.dailyAppointments).toBeDefined();
    expect(SECTOR_PRESETS.nurse.expected.dailyAppointments).toBeUndefined();
    expect(SECTOR_PRESETS.nurse.expected.visitsMonth).toBeDefined();
    const nurse = computeSectorRoi({
      sector: 'nurse',
      visitsMonth: '150', cancellationPct: '12', avgVisitFee: '400', cancellationRecoveryPct: '20',
      cancellationsMonth: '18', travelCostPerCancel: '100', travelRecoveryPct: '25', subscription: '',
    });
    if (!nurse.ok) throw new Error();
    expect(nurse.recoveredRevenue).toBeGreaterThan(0);
    expect(nurse.netCash).toBe(nurse.contribution + nurse.timeOrOpsSaving);
  });

  it('T24 clinic scenario still matches via computeRoi wrapper path', () => {
    const r = computeRoi({ dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20', subscription: '699' });
    if (!r.ok) throw new Error();
    expect(r.net).toBe(410_100);
  });

  it('recovered revenue, contribution and cash stay separate (no scheduled value in net)', () => {
    const r = computeSectorRoi({
      sector: 'clinic',
      dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20',
      contributionPerUnit: '350', subscription: '',
    });
    if (!r.ok) throw new Error();
    expect(r.recoveredRevenue).toBe(480_000);
    expect(continuousRecoveredUnitsHundredths(20, 24, 1000, 2000)).toBe(960);
    expect(r.contribution).toBe(336_000);
    expect(r.netCash).toBe(r.contribution);
    expect(r.netCash).toBeLessThan(r.recoveredRevenue);
  });

  it('nurse scenario keeps visit recovery and travel savings in separate summary lines (no duplicate recovered row)', () => {
    const r = computeSectorRoi({
      sector: 'nurse',
      visitsMonth: '150', cancellationPct: '12', avgVisitFee: '400', cancellationRecoveryPct: '20',
      cancellationsMonth: '18', travelCostPerCancel: '100', travelRecoveryPct: '25', subscription: '',
    });
    if (!r.ok) throw new Error();
    const keys = r.lines.map((x) => x.key);
    expect(keys).not.toContain('recovered');
    expect(keys).toContain('visitRecovered');
    expect(keys).toContain('travelSaved');
    expect(r.timeOrOpsSaving).toBeGreaterThan(0);
  });
});