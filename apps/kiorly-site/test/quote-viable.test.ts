import { describe, expect, it } from 'vitest';
import { computeMaxViable, QUOTE_VIABLE_EXAMPLE } from '../src/quote-viable';
import { SECTOR_EXCEPTION_KIND, simulateSectorException } from '../src/sector-exception';
import { computeSectorRoi } from '../src/sector-roi';
import { CALC } from '../src/content-calc';
import { PLANS } from '../src/content';

describe('quote-only max worthwhile subscription', () => {
  it('benefit 1000 minus add-ons 200 = max base 800; fee 600 leaves 200; setup 1200 breaks even in 6 months', () => {
    const r = computeMaxViable(QUOTE_VIABLE_EXAMPLE);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.maxBase).toBe(80_000);
    expect(r.remainder).toBe(20_000);
    expect(r.setupBreakEvenMonths).toBe(6);
    expect(r.label).toBe('scenario');
  });

  it('a blank add-on or benefit is unknown, never treated as free', () => {
    expect(computeMaxViable({ monthlyBenefit: '', monthlyAddOns: '200' })).toEqual({ ok: false, errors: { monthlyBenefit: 'required' } });
    expect(computeMaxViable({ monthlyBenefit: '1000', monthlyAddOns: '' })).toEqual({ ok: false, errors: { monthlyAddOns: 'required' } });
    const r = computeMaxViable({ monthlyBenefit: '1000', monthlyAddOns: '200' });
    if (!r.ok) throw new Error();
    expect(r.remainderUnknown).toBe(true);
    expect(r.remainder).toBeNull();
    expect(r.setupUnknown).toBe(true);
    expect(r.setupBreakEvenMonths).toBeNull();
  });

  it('Arabic digits match the founder example', () => {
    const r = computeMaxViable({ monthlyBenefit: '١٠٠٠', monthlyAddOns: '٢٠٠', monthlyFee: '٦٠٠', setup: '١٢٠٠' });
    if (!r.ok) throw new Error();
    expect(r.maxBase).toBe(80_000);
    expect(r.remainder).toBe(20_000);
    expect(r.setupBreakEvenMonths).toBe(6);
  });

  it('an explicit zero add-on is zero, not a blank unknown', () => {
    const r = computeMaxViable({ monthlyBenefit: '1000', monthlyAddOns: '0', monthlyFee: '600', setup: '1200' });
    if (!r.ok) throw new Error();
    expect(r.maxBase).toBe(100_000);
    expect(r.remainder).toBe(40_000);
    expect(r.setupBreakEvenMonths).toBe(3);
  });
});

describe('optional sector exception (simulation only)', () => {
  it('blank rate skips; a rate adds a labelled overlay without claiming a transaction', () => {
    expect(simulateSectorException('clinic', 100_000, '')).toEqual({ ok: true, skipped: true });
    const r = simulateSectorException('clinic', 100_000, '10');
    if (!r.ok || 'skipped' in r) throw new Error();
    expect(r.extraMinor).toBe(10_000);
    expect(r.label).toBe('simulation');
    expect(r.kind).toBe('no-show');
  });

  it('each sector has its own exception kind', () => {
    expect(SECTOR_EXCEPTION_KIND).toEqual({
      clinic: 'no-show', dental: 'stages', pharmacy: 'expiry', lab: 'recollection', radiology: 'device-time', nurse: 'travel',
    });
  });

  it('clinic extra no-show raises recovered revenue in the scenario calculator', () => {
    const base = computeSectorRoi({
      sector: 'clinic', dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20', contributionPerUnit: '350',
    });
    const extra = computeSectorRoi({
      sector: 'clinic', dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20', contributionPerUnit: '350', exceptionPct: '10',
    });
    if (!base.ok || !extra.ok) throw new Error();
    expect(extra.recoveredRevenue).toBeGreaterThan(base.recoveredRevenue);
    expect(extra.lines.some((x) => x.key === 'exceptionSim')).toBe(true);
  });
});

describe('quote-only copy: EN+AR, no retired name, no AI claim', () => {
  it('the Arabic CTAs are present and English twins exist', () => {
    expect(PLANS.enterCost.ar).toBe('أدخل تكلفة شهرية تقديرية');
    expect(PLANS.maxViable.ar).toBe('احسب أقصى اشتراك مجدٍ');
    expect(PLANS.ask.ar).toBe('اطلب عرض سعر');
    expect(PLANS.enterCost.en).toMatch(/estimated monthly cost/i);
    expect(PLANS.maxViable.en).toMatch(/worthwhile subscription/i);
    expect(PLANS.ask.en).toMatch(/quote/i);
    expect(CALC.enterCostCta.ar).toBe(PLANS.enterCost.ar);
    expect(CALC.runMaxViable.ar).toBe(PLANS.maxViable.ar);
  });
  it('visible strings never say Kiorly or claim AI', () => {
    const blob = JSON.stringify({ PLANS: { enterCost: PLANS.enterCost, maxViable: PLANS.maxViable, ask: PLANS.ask, quoteOnlyLead: PLANS.quoteOnlyLead, noPlans: PLANS.noPlans }, CALC });
    expect(blob.toLowerCase()).not.toContain('kiorex');
    expect(blob).not.toMatch(/\bAI\b|ذكاء اصطناعي/);
    expect(PLANS.quoteOnlyLead.en.toLowerCase()).toContain('never free');
    expect(PLANS.quoteOnlyLead.ar).toContain('ليست مجانية');
    expect(PLANS.noPlans.en.toLowerCase()).not.toContain('select a package');
    expect(PLANS.noPlans.en.toLowerCase()).not.toContain('choose a plan');
  });
});
