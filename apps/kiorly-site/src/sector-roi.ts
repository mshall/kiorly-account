/**
 * Sector-specific ROI scenario calculators (Depth Master 12.2 / 03.3, test T26). Pure arithmetic; nothing is sent to the network.
 *
 * Recovered revenue, contribution (after variable cost on that recovery only) and cash net (after subscription) are separate lines.
 * Scheduled or baseline capacity value is never added into net cash. Admin or operating time saved is its own optional line.
 *
 * Clinic contribution per recovered visit: use the continuous average visit count (appointments × days × absence × recovery)
 * before multiplying by contribution per visit; e.g. 20×24×10%×20% = 9.6 visits × EGP 350 → EGP 3,360. Recovered-revenue
 * money lines still round half-up at each percentage step; only the per-visit contribution path uses the average.
 */
import type { ProductId } from './plans';
import { bpOf, continuousRecoveredHoursHundredths, continuousRecoveredUnitsHundredths, half, monthlySubMinor, needBp, needInt, needMinor, optMinor, type ParseError } from './calc-parse';
import { simulateSectorException } from './sector-exception';

export type SectorId = ProductId;
export type ScenarioTier = 'conservative' | 'expected' | 'optimistic';

export interface SectorRoiShared {
  subscription?: string;
  subscriptionAnnual?: string; /** when set to annual cadence from the plan chooser */
  extraCharges?: string;
  contributionPerUnit?: string;
  variableCostPct?: string;
  /** optional exception overlay; blank = skipped. Local simulation only. */
  exceptionPct?: string;
}

export interface ClinicRoiFields extends SectorRoiShared {
  dailyAppointments: string; operatingDays: string; fee: string; absencePct: string; recoveryPct: string;
  adminHours?: string; hourlyCost?: string;
}

export interface DentalRoiFields extends SectorRoiShared {
  unfinishedCases: string; avgStageDue: string; stageRecoveryPct: string;
  overdueBalance: string; collectionRecoveryPct: string;
}

export interface PharmacyRoiFields extends SectorRoiShared {
  expiringValue: string; expiryLossPct: string; expiryRecoveryPct: string;
  stockoutsMonth: string; avgStockoutSale: string; stockoutRecoveryPct: string; marginPct: string;
}

export interface LabRoiFields extends SectorRoiShared {
  ordersMonth: string; avgOrderValue: string; delayedSharePct: string; delayRecoveryPct: string;
  dailyOperatingCost: string; daysSaved: string;
}

export interface RadiologyRoiFields extends SectorRoiShared {
  deviceHoursMonth: string; idlePct: string; revenuePerHour: string; utilizationRecoveryPct: string;
}

export interface NurseRoiFields extends SectorRoiShared {
  visitsMonth: string; cancellationPct: string; avgVisitFee: string; cancellationRecoveryPct: string;
  travelCostPerCancel: string; cancellationsMonth: string; travelRecoveryPct: string;
}

export type SectorRoiFields =
  | ({ sector: 'clinic' } & ClinicRoiFields)
  | ({ sector: 'dental' } & DentalRoiFields)
  | ({ sector: 'pharmacy' } & PharmacyRoiFields)
  | ({ sector: 'lab' } & LabRoiFields)
  | ({ sector: 'radiology' } & RadiologyRoiFields)
  | ({ sector: 'nurse' } & NurseRoiFields);

export interface SectorRoiOk {
  ok: true;
  sector: SectorId;
  label: 'scenario';
  /** not collected cash — illustrative gross recovery only */
  recoveredRevenue: number;
  /** recovered revenue minus variable cost on that recovery */
  contribution: number;
  timeOrOpsSaving: number;
  subscriptionMonthly: number;
  extraCharges: number;
  netCash: number;
  subscriptionEntered: boolean;
  /** positive contribution per one recovered visit/order/hour (minor), for break-even */
  contributionPerRecoveredUnit: number;
  breakEvenRecoveredUnits: number | null;
  breakEvenReason: 'ok' | 'zero-contribution' | 'no-incremental-cost';
  /** extra breakdown rows keyed for the UI (`unit` defaults to money; hours use hundredths) */
  lines: Array<{ key: string; minor: number; unit?: 'money' | 'hours' }>;
}

export type SectorRoiOutcome = SectorRoiOk | { ok: false; errors: Partial<Record<string, ParseError>> };

const LIMITS = { appts: 1000, days: 31, count: 50_000 } as const;

function variableCostOn(
  recovered: number,
  variableCostBp: number | null,
  contributionPerUnit: number | null,
  units: number,
  unitsHundredths?: number,
): { contribution: number; perUnit: number } {
  if (contributionPerUnit !== null && contributionPerUnit > 0) {
    const u = unitsHundredths ?? units * 100;
    return { contribution: Math.round((u * contributionPerUnit) / 100), perUnit: contributionPerUnit };
  }
  const bp = variableCostBp ?? 0;
  const contribution = recovered - half(recovered * bp, 10_000);
  const perUnit = units > 0 ? Math.round(contribution / units) : 0;
  return { contribution, perUnit };
}

type RoiLine = { key: string; minor: number; unit?: 'money' | 'hours' };

function overlayException(sector: SectorId, pool: number, exceptionPct: string | undefined, errors: Record<string, ParseError>, lines: RoiLine[]): number {
  const sim = simulateSectorException(sector, pool, exceptionPct);
  if (!sim.ok) { errors.exceptionPct = 'invalid'; return 0; }
  if ('skipped' in sim) return 0;
  lines.push({ key: 'exceptionSim', minor: sim.extraMinor });
  return sim.extraMinor;
}

function finish(
  sector: SectorId,
  recovered: number,
  units: number,
  variableCostBp: number | null,
  contributionPerUnitRaw: string | undefined,
  timeOrOpsSaving: number,
  subscription: string | undefined,
  subscriptionAnnual: boolean,
  extraRaw: string | undefined,
  errors: Record<string, ParseError>,
  lines: RoiLine[],
  unitsHundredths?: number,
): SectorRoiOutcome {
  const contribPerParsed = contributionPerUnitRaw?.trim() ? needMinor('contributionPerUnit', contributionPerUnitRaw, errors) : null;
  if (Object.keys(errors).length) return { ok: false, errors };
  const { contribution, perUnit } = variableCostOn(recovered, variableCostBp, contribPerParsed, units, unitsHundredths);
  const { monthly: sub, entered } = monthlySubMinor(subscription, subscriptionAnnual, errors);
  const extra = optMinor('extraCharges', extraRaw, errors);
  if (Object.keys(errors).length) return { ok: false, errors };
  const incremental = sub + extra;
  const netCash = contribution + timeOrOpsSaving - sub - extra;
  let breakEvenRecoveredUnits: number | null = null;
  let breakEvenReason: SectorRoiOk['breakEvenReason'] = 'ok';
  if (incremental <= 0) breakEvenReason = 'no-incremental-cost';
  else if (perUnit <= 0) { breakEvenReason = 'zero-contribution'; breakEvenRecoveredUnits = null; }
  else breakEvenRecoveredUnits = Math.ceil(incremental / perUnit);
  return {
    ok: true, sector, label: 'scenario', recoveredRevenue: recovered, contribution, timeOrOpsSaving,
    subscriptionMonthly: sub, extraCharges: extra, netCash, subscriptionEntered: entered,
    contributionPerRecoveredUnit: perUnit, breakEvenRecoveredUnits, breakEvenReason, lines,
  };
}

export function computeSectorRoi(input: SectorRoiFields, opts: { subscriptionAnnual?: boolean } = {}): SectorRoiOutcome {
  const errors: Record<string, ParseError> = {};
  const annual = opts.subscriptionAnnual ?? input.subscriptionAnnual === '1';
  const shared = {
    subscription: input.subscription,
    subscriptionAnnual: annual,
    extra: input.extraCharges,
    variableCostBp: input.variableCostPct?.trim() ? needBp('variableCostPct', input.variableCostPct, errors) : null,
    contributionPerUnit: input.contributionPerUnit,
  };

  switch (input.sector) {
    case 'clinic': {
      const appts = needInt('dailyAppointments', input.dailyAppointments, LIMITS.appts, errors);
      const days = needInt('operatingDays', input.operatingDays, LIMITS.days, errors);
      const fee = needMinor('fee', input.fee, errors);
      const absence = needBp('absencePct', input.absencePct, errors);
      const recovery = needBp('recoveryPct', input.recoveryPct, errors);
      const hours = !input.adminHours?.trim() ? 0 : (() => {
        const m = needMinor('adminHours', input.adminHours, errors); if (m === null) return 0;
        if (m > 24 * 31 * 100) { errors.adminHours = 'range'; return 0; } return m;
      })();
      const hourly = optMinor('hourlyCost', input.hourlyCost, errors);
      if (Object.keys(errors).length) return { ok: false, errors };
      const scheduled = appts! * days! * fee!;
      const atRisk = half(scheduled * absence!, 10_000);
      const recovered = half(atRisk * recovery!, 10_000);
      const visitsAtRisk = half(appts! * days! * absence!, 10_000);
      const unitsHundredths = continuousRecoveredUnitsHundredths(appts!, days!, absence!, recovery!);
      const units = half(visitsAtRisk * recovery!, 10_000);
      const labor = half(hours * hourly, 100);
      const lines = [
        { key: 'scheduled', minor: scheduled },
        { key: 'atRisk', minor: atRisk },
        { key: 'recovered', minor: recovered },
      ];
      if (labor) lines.push({ key: 'labor', minor: labor });
      const extra = overlayException('clinic', atRisk, input.exceptionPct, errors, lines);
      return finish('clinic', recovered + extra, units, shared.variableCostBp, shared.contributionPerUnit, labor,
        shared.subscription, shared.subscriptionAnnual, shared.extra, errors, lines, unitsHundredths);
    }
    case 'dental': {
      const cases = needInt('unfinishedCases', input.unfinishedCases, LIMITS.count, errors);
      const due = needMinor('avgStageDue', input.avgStageDue, errors);
      const stageRec = needBp('stageRecoveryPct', input.stageRecoveryPct, errors);
      const overdue = needMinor('overdueBalance', input.overdueBalance, errors);
      const collRec = needBp('collectionRecoveryPct', input.collectionRecoveryPct, errors);
      if (Object.keys(errors).length) return { ok: false, errors };
      const stagePool = cases! * due!;
      const stageRecovered = half(stagePool * stageRec!, 10_000);
      const collRecovered = half(overdue! * collRec!, 10_000);
      const recovered = stageRecovered + collRecovered;
      const units = (stageRecovered > 0 && due! ? Math.round(stageRecovered / due!) : 0) + (collRecovered > 0 ? 1 : 0);
      const lines = [
        { key: 'unfinishedPool', minor: stagePool },
        { key: 'stageRecovered', minor: stageRecovered },
        { key: 'overduePool', minor: overdue! },
        { key: 'collectedRecovered', minor: collRecovered },
        { key: 'recovered', minor: recovered },
      ];
      const extra = overlayException('dental', stagePool, input.exceptionPct, errors, lines);
      return finish('dental', recovered + extra, Math.max(units, recovered > 0 ? 1 : 0), shared.variableCostBp, shared.contributionPerUnit, 0,
        shared.subscription, shared.subscriptionAnnual, shared.extra, errors, lines);
    }
    case 'pharmacy': {
      const expVal = needMinor('expiringValue', input.expiringValue, errors);
      const expLoss = needBp('expiryLossPct', input.expiryLossPct, errors);
      const expRec = needBp('expiryRecoveryPct', input.expiryRecoveryPct, errors);
      const stockouts = needInt('stockoutsMonth', input.stockoutsMonth, LIMITS.count, errors);
      const sale = needMinor('avgStockoutSale', input.avgStockoutSale, errors);
      const stRec = needBp('stockoutRecoveryPct', input.stockoutRecoveryPct, errors);
      const margin = needBp('marginPct', input.marginPct, errors);
      if (Object.keys(errors).length) return { ok: false, errors };
      const expiryAtRisk = half(expVal! * expLoss!, 10_000);
      const expiryRecovered = half(expiryAtRisk * expRec!, 10_000);
      const stockoutPool = stockouts! * sale!;
      const stockoutRecovered = half(stockoutPool * stRec!, 10_000);
      const recovered = expiryRecovered + stockoutRecovered;
      const lines = [
        { key: 'expiryAtRisk', minor: expiryAtRisk },
        { key: 'expiryRecovered', minor: expiryRecovered },
        { key: 'stockoutPool', minor: stockoutPool },
        { key: 'stockoutRecovered', minor: stockoutRecovered },
        { key: 'recovered', minor: recovered },
      ];
      const units = stockouts! + (expiryRecovered > 0 ? 1 : 0);
      const marginContribution = half(recovered * margin!, 10_000);
      lines.push({ key: 'marginContribution', minor: marginContribution });
      const perUnit = units > 0 ? Math.round(marginContribution / units) : 0;
      const extra = overlayException('pharmacy', expiryAtRisk, input.exceptionPct, errors, lines);
      const contribOverride = shared.contributionPerUnit?.trim() ? shared.contributionPerUnit : (perUnit > 0 ? String(perUnit / 100) : undefined);
      return finish('pharmacy', recovered + extra, units, null, contribOverride, 0,
        shared.subscription, shared.subscriptionAnnual, shared.extra, errors, lines);
    }
    case 'lab': {
      const orders = needInt('ordersMonth', input.ordersMonth, LIMITS.count, errors);
      const val = needMinor('avgOrderValue', input.avgOrderValue, errors);
      const delayed = needBp('delayedSharePct', input.delayedSharePct, errors);
      const delayRec = needBp('delayRecoveryPct', input.delayRecoveryPct, errors);
      const daily = needMinor('dailyOperatingCost', input.dailyOperatingCost, errors);
      const daysSaved = needInt('daysSaved', input.daysSaved, 31, errors);
      if (Object.keys(errors).length) return { ok: false, errors };
      const pool = orders! * val!;
      const delayedValue = half(pool * delayed!, 10_000);
      const recovered = half(delayedValue * delayRec!, 10_000);
      const opsSaving = daysSaved! * daily!;
      const units = recovered > 0 && val! ? Math.max(1, Math.round(recovered / val!)) : 0;
      const lines = [
        { key: 'orderPool', minor: pool },
        { key: 'delayedValue', minor: delayedValue },
        { key: 'recovered', minor: recovered },
      ];
      if (opsSaving) lines.push({ key: 'opsSaving', minor: opsSaving });
      const extra = overlayException('lab', delayedValue, input.exceptionPct, errors, lines);
      return finish('lab', recovered + extra, units, shared.variableCostBp, shared.contributionPerUnit, opsSaving,
        shared.subscription, shared.subscriptionAnnual, shared.extra, errors, lines);
    }
    case 'radiology': {
      const hours = needInt('deviceHoursMonth', input.deviceHoursMonth, 744, errors);
      const idle = needBp('idlePct', input.idlePct, errors);
      const rev = needMinor('revenuePerHour', input.revenuePerHour, errors);
      const utilRec = needBp('utilizationRecoveryPct', input.utilizationRecoveryPct, errors);
      if (Object.keys(errors).length) return { ok: false, errors };
      // Idle / recovered hours as hundredths (never as money). Continuous default: 180×30%×15% = 8.1 h.
      const idleHoursHundredths = Math.round((hours! * idle!) / 100);
      const recoveredHoursHundredths = continuousRecoveredHoursHundredths(hours!, idle!, utilRec!);
      const recovered = Math.round((recoveredHoursHundredths * rev!) / 100);
      const scheduledHours = Math.floor(recoveredHoursHundredths / 100);
      const scheduledRecovered = scheduledHours * rev!;
      const units = Math.max(1, Math.ceil(recoveredHoursHundredths / 100));
      const lines: RoiLine[] = [
        { key: 'idleHours', minor: idleHoursHundredths, unit: 'hours' },
        { key: 'recoveredHours', minor: recoveredHoursHundredths, unit: 'hours' },
        { key: 'recovered', minor: recovered },
      ];
      if (scheduledHours * 100 !== recoveredHoursHundredths) {
        lines.push(
          { key: 'recoveredHoursScheduled', minor: scheduledHours * 100, unit: 'hours' },
          { key: 'recoveredScheduled', minor: scheduledRecovered },
        );
      }
      const extra = overlayException('radiology', recovered, input.exceptionPct, errors, lines);
      return finish('radiology', recovered + extra, units || (recovered > 0 ? 1 : 0), shared.variableCostBp, shared.contributionPerUnit, 0,
        shared.subscription, shared.subscriptionAnnual, shared.extra, errors, lines, recoveredHoursHundredths);
    }
    case 'nurse': {
      const visits = needInt('visitsMonth', input.visitsMonth, LIMITS.count, errors);
      const cancel = needBp('cancellationPct', input.cancellationPct, errors);
      const fee = needMinor('avgVisitFee', input.avgVisitFee, errors);
      const cancelRec = needBp('cancellationRecoveryPct', input.cancellationRecoveryPct, errors);
      const cancels = needInt('cancellationsMonth', input.cancellationsMonth, LIMITS.count, errors);
      const travel = needMinor('travelCostPerCancel', input.travelCostPerCancel, errors);
      const travelRec = needBp('travelRecoveryPct', input.travelRecoveryPct, errors);
      if (Object.keys(errors).length) return { ok: false, errors };
      const scheduled = visits! * fee!;
      const atRisk = half(scheduled * cancel!, 10_000);
      const visitRecovered = half(atRisk * cancelRec!, 10_000);
      const travelPool = cancels! * travel!;
      const travelSaved = half(travelPool * travelRec!, 10_000);
      const recovered = visitRecovered;
      const units = visitRecovered > 0 && fee! ? Math.max(1, Math.round(visitRecovered / fee!)) : 0;
      const lines = [
        { key: 'scheduled', minor: scheduled },
        { key: 'atRisk', minor: atRisk },
        { key: 'visitRecovered', minor: visitRecovered },
        { key: 'travelPool', minor: travelPool },
      ];
      if (travelSaved) lines.push({ key: 'travelSaved', minor: travelSaved });
      const extraTravel = overlayException('nurse', travelPool, input.exceptionPct, errors, lines);
      return finish('nurse', recovered, units, shared.variableCostBp, shared.contributionPerUnit, travelSaved + extraTravel,
        shared.subscription, shared.subscriptionAnnual, shared.extra, errors, lines);
    }
    default:
      return { ok: false, errors: { sector: 'invalid' } };
  }
}

/** Preset field values per sector and tier (editable after apply). */
export const SECTOR_PRESETS: Record<SectorId, Record<ScenarioTier, Record<string, string>>> = {
  clinic: {
    conservative: { dailyAppointments: '18', operatingDays: '22', fee: '450', absencePct: '12', recoveryPct: '10', variableCostPct: '30', contributionPerUnit: '315' },
    expected: { dailyAppointments: '20', operatingDays: '24', fee: '500', absencePct: '10', recoveryPct: '20', variableCostPct: '30', contributionPerUnit: '350' },
    optimistic: { dailyAppointments: '22', operatingDays: '26', fee: '550', absencePct: '8', recoveryPct: '35', variableCostPct: '25', contributionPerUnit: '412' },
  },
  dental: {
    conservative: { unfinishedCases: '8', avgStageDue: '2500', stageRecoveryPct: '8', overdueBalance: '15000', collectionRecoveryPct: '10' },
    expected: { unfinishedCases: '12', avgStageDue: '3000', stageRecoveryPct: '15', overdueBalance: '25000', collectionRecoveryPct: '20' },
    optimistic: { unfinishedCases: '15', avgStageDue: '3500', stageRecoveryPct: '25', overdueBalance: '40000', collectionRecoveryPct: '35' },
  },
  pharmacy: {
    conservative: { expiringValue: '8000', expiryLossPct: '15', expiryRecoveryPct: '20', stockoutsMonth: '6', avgStockoutSale: '120', stockoutRecoveryPct: '15', marginPct: '18' },
    expected: { expiringValue: '12000', expiryLossPct: '12', expiryRecoveryPct: '30', stockoutsMonth: '10', avgStockoutSale: '150', stockoutRecoveryPct: '25', marginPct: '22' },
    optimistic: { expiringValue: '15000', expiryLossPct: '10', expiryRecoveryPct: '40', stockoutsMonth: '14', avgStockoutSale: '180', stockoutRecoveryPct: '40', marginPct: '26' },
  },
  lab: {
    conservative: { ordersMonth: '400', avgOrderValue: '250', delayedSharePct: '12', delayRecoveryPct: '10', dailyOperatingCost: '3500', daysSaved: '1' },
    expected: { ordersMonth: '500', avgOrderValue: '280', delayedSharePct: '10', delayRecoveryPct: '18', dailyOperatingCost: '4000', daysSaved: '2' },
    optimistic: { ordersMonth: '600', avgOrderValue: '320', delayedSharePct: '8', delayRecoveryPct: '28', dailyOperatingCost: '4500', daysSaved: '3' },
  },
  radiology: {
    conservative: { deviceHoursMonth: '160', idlePct: '35', revenuePerHour: '1200', utilizationRecoveryPct: '8' },
    expected: { deviceHoursMonth: '180', idlePct: '30', revenuePerHour: '1500', utilizationRecoveryPct: '15' },
    optimistic: { deviceHoursMonth: '200', idlePct: '25', revenuePerHour: '1800', utilizationRecoveryPct: '25' },
  },
  nurse: {
    conservative: { visitsMonth: '120', cancellationPct: '15', avgVisitFee: '350', cancellationRecoveryPct: '10', cancellationsMonth: '18', travelCostPerCancel: '80', travelRecoveryPct: '15' },
    expected: { visitsMonth: '150', cancellationPct: '12', avgVisitFee: '400', cancellationRecoveryPct: '20', cancellationsMonth: '18', travelCostPerCancel: '100', travelRecoveryPct: '25' },
    optimistic: { visitsMonth: '180', cancellationPct: '10', avgVisitFee: '450', cancellationRecoveryPct: '30', cancellationsMonth: '20', travelCostPerCancel: '120', travelRecoveryPct: '35' },
  },
};

/** Fields kept only for the clinic sector; cleared when the visitor picks another product. */
export const CLINIC_ONLY_FIELDS = ['dailyAppointments', 'operatingDays', 'fee', 'absencePct', 'recoveryPct', 'adminHours', 'hourlyCost'] as const;