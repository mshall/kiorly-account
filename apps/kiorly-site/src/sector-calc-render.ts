/** Static HTML for sector-specific ROI fields on the pricing page (build time). */
import { CALC } from './content-calc';
import { esc } from './html';
import type { Lang } from './plans';
import { PRODUCT_IDS, type ProductId } from './plans';
import type { ScenarioTier } from './sector-roi';

type FieldDef = { name: string; labelKey: keyof typeof CALC; value?: string; mode?: string; hintKey?: keyof typeof CALC; sectorOnly?: ProductId };

const g = (k: keyof typeof CALC, l: Lang): string => (CALC[k] as unknown as Record<Lang, string>)[l];

const EXCEPTION_LABEL: Record<ProductId, keyof typeof CALC> = {
  clinic: 'exceptionClinic', dental: 'exceptionDental', pharmacy: 'exceptionPharmacy', lab: 'exceptionLab', radiology: 'exceptionRadiology', nurse: 'exceptionNurse',
};

const FIELDS: Record<ProductId, FieldDef[]> = {
  clinic: [
    { name: 'dailyAppointments', labelKey: 'dailyAppointments', value: '20', mode: 'numeric', sectorOnly: 'clinic' },
    { name: 'operatingDays', labelKey: 'operatingDays', value: '24', mode: 'numeric', sectorOnly: 'clinic' },
    { name: 'fee', labelKey: 'fee', value: '500', sectorOnly: 'clinic' },
    { name: 'absencePct', labelKey: 'absencePct', value: '10', sectorOnly: 'clinic' },
    { name: 'recoveryPct', labelKey: 'recoveryPct', value: '20', sectorOnly: 'clinic' },
    { name: 'variableCostPct', labelKey: 'variableCostPct', value: '30', sectorOnly: 'clinic' },
    { name: 'contributionPerUnit', labelKey: 'contributionPerVisit', value: '350', sectorOnly: 'clinic' },
    { name: 'adminHours', labelKey: 'adminHours', value: '', sectorOnly: 'clinic' },
    { name: 'hourlyCost', labelKey: 'hourlyCost', value: '', sectorOnly: 'clinic' },
  ],
  dental: [
    { name: 'unfinishedCases', labelKey: 'unfinishedCases', value: '12' },
    { name: 'avgStageDue', labelKey: 'avgStageDue', value: '3000' },
    { name: 'stageRecoveryPct', labelKey: 'stageRecoveryPct', value: '15' },
    { name: 'overdueBalance', labelKey: 'overdueBalance', value: '25000' },
    { name: 'collectionRecoveryPct', labelKey: 'collectionRecoveryPct', value: '20' },
    { name: 'contributionPerUnit', labelKey: 'contributionPerCase', value: '' },
  ],
  pharmacy: [
    { name: 'expiringValue', labelKey: 'expiringValue', value: '12000' },
    { name: 'expiryLossPct', labelKey: 'expiryLossPct', value: '12' },
    { name: 'expiryRecoveryPct', labelKey: 'expiryRecoveryPct', value: '30' },
    { name: 'stockoutsMonth', labelKey: 'stockoutsMonth', value: '10', mode: 'numeric' },
    { name: 'avgStockoutSale', labelKey: 'avgStockoutSale', value: '150' },
    { name: 'stockoutRecoveryPct', labelKey: 'stockoutRecoveryPct', value: '25' },
    { name: 'marginPct', labelKey: 'marginPct', value: '22' },
  ],
  lab: [
    { name: 'ordersMonth', labelKey: 'ordersMonth', value: '500', mode: 'numeric' },
    { name: 'avgOrderValue', labelKey: 'avgOrderValue', value: '280' },
    { name: 'delayedSharePct', labelKey: 'delayedSharePct', value: '10' },
    { name: 'delayRecoveryPct', labelKey: 'delayRecoveryPct', value: '18' },
    { name: 'dailyOperatingCost', labelKey: 'dailyOperatingCost', value: '4000' },
    { name: 'daysSaved', labelKey: 'daysSaved', value: '2', mode: 'numeric' },
    { name: 'contributionPerUnit', labelKey: 'contributionPerOrder', value: '' },
  ],
  radiology: [
    { name: 'deviceHoursMonth', labelKey: 'deviceHoursMonth', value: '180', mode: 'numeric' },
    { name: 'idlePct', labelKey: 'idlePct', value: '30' },
    { name: 'revenuePerHour', labelKey: 'revenuePerHour', value: '1500' },
    { name: 'utilizationRecoveryPct', labelKey: 'utilizationRecoveryPct', value: '15' },
    { name: 'contributionPerUnit', labelKey: 'contributionPerHour', value: '' },
  ],
  nurse: [
    { name: 'visitsMonth', labelKey: 'visitsMonth', value: '150', mode: 'numeric' },
    { name: 'cancellationPct', labelKey: 'cancellationPct', value: '12' },
    { name: 'avgVisitFee', labelKey: 'avgVisitFee', value: '400' },
    { name: 'cancellationRecoveryPct', labelKey: 'cancellationRecoveryPct', value: '20' },
    { name: 'cancellationsMonth', labelKey: 'cancellationsMonth', value: '18', mode: 'numeric' },
    { name: 'travelCostPerCancel', labelKey: 'travelCostPerCancel', value: '100' },
    { name: 'travelRecoveryPct', labelKey: 'travelRecoveryPct', value: '25' },
    { name: 'contributionPerUnit', labelKey: 'contributionPerVisit', value: '' },
  ],
};

const fieldHtml = (name: string, label: string, value: string, o: { hint?: string; mode?: string } = {}): string =>
  `<div class="field" data-field-wrap="${esc(name)}"><label for="c-${esc(name)}">${esc(label)}</label><input id="c-${esc(name)}" name="${esc(name)}" inputmode="${o.mode ?? 'decimal'}" autocomplete="off" dir="ltr" value="${esc(value)}"${o.hint ? ` aria-describedby="c-${esc(name)}-h"` : ''}>${o.hint ? `<small class="muted" id="c-${esc(name)}-h">${esc(o.hint)}</small>` : ''}</div>`;

const tiers: ScenarioTier[] = ['conservative', 'expected', 'optimistic'];

export function renderSectorRoiForm(l: Lang): string {
  const scenarioBtns = tiers.map((tier) => `<button type="button" class="btn small ghost" data-scenario="${tier}">${g((({ conservative: 'scenarioConservative', expected: 'scenarioExpected', optimistic: 'scenarioOptimistic' } as const)[tier]), l)}</button>`).join('');
  const panels = PRODUCT_IDS.map((id) => {
    const fields = FIELDS[id].map((f) => fieldHtml(f.name, g(f.labelKey, l), f.value ?? '', { mode: f.mode, hint: f.hintKey ? g(f.hintKey, l) : undefined })).join('');
    const formula = g((({ clinic: 'formulaClinic', dental: 'formulaDental', pharmacy: 'formulaPharmacy', lab: 'formulaLab', radiology: 'formulaRadiology', nurse: 'formulaNurse' } as const)[id]), l);
    const hidden = id === 'clinic' ? '' : ' hidden';
    const exception = `<details class="calc-exception" data-exception="${id}"><summary>${esc(g('exceptionToggle', l))}</summary><div class="field" data-field-wrap="exceptionPct"><label for="c-${id}-exceptionPct">${esc(g(EXCEPTION_LABEL[id], l))}</label><input id="c-${id}-exceptionPct" name="exceptionPct" inputmode="decimal" autocomplete="off" dir="ltr" value=""></div></details>`;
    return `<div class="calc-sector" data-sector-panel="${id}"${hidden}><p class="muted calc-formula" data-formula>${esc(formula)}</p>${fields}${exception}</div>`;
  }).join('');
  const shared = fieldHtml('subscription', g('subscription', l), '', { hint: g('subscriptionHint', l) }).replace('id="c-subscription-h"', 'id="c-subscription-h" data-plan-hint')
    + `<small class="muted" id="c-subscription-quote-h" data-quote-hint hidden>${esc(g('subscriptionHintQuote', l))}</small>`
    + fieldHtml('extraCharges', g('extraCharges', l), '')
    + `<input type="hidden" name="subscriptionAnnual" value="0" data-sub-annual>`;
  return `<div class="calc-scenario" role="group" aria-label="${esc(g('scenarioGroup', l))}"><span class="muted">${esc(g('scenarioLead', l))}</span> <span class="calc-scenario-btns">${scenarioBtns}</span></div>`
    + panels + shared
    + `<div class="calc-out" data-roi-out aria-live="polite"></div>`;
}