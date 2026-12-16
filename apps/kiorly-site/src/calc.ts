/** Browser side of the scenario calculators (the arithmetic is in sector-roi.ts). Reads only what the visitor types; sends nothing anywhere. */
import { CALC } from './content-calc';
import { intlOf, toLang, type Lang as L4 } from './i18n/locales';
const MONTH_WORD: Record<L4, string> = { ar: 'شهر', en: 'month', fr: 'mois', es: 'mes' };
import { estimatePlanCost } from './roi';
import { formatMoney, type Lang, type PlanPrice, type ProductId } from './plans';
import { computeMaxViable } from './quote-viable';
import { CLINIC_ONLY_FIELDS, computeSectorRoi, SECTOR_PRESETS, type ScenarioTier, type SectorRoiFields } from './sector-roi';

const g = (k: keyof typeof CALC, l: Lang): string => (CALC[k] as unknown as Record<Lang, string>)[l];
const lineLabel = (k: string, l: Lang): string => {
  const row = (CALC as unknown as Record<string, Record<Lang, string> | undefined>)[k];
  return row?.[l] ?? k;
};
const major = (minor: number, exponent: number): string => { const sign = minor < 0 ? '-' : ''; const a = Math.abs(minor); return `${sign}${Math.floor(a / 10 ** exponent)}${exponent ? `.${String(a % 10 ** exponent).padStart(exponent, '0')}` : ''}`; };
const expOf = (c: string): number => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2; } catch { return 2; } };

const SEAT_LABEL: Record<ProductId, keyof typeof CALC> = {
  clinic: 'seatsClinic', dental: 'seatsDental', pharmacy: 'seatsPharmacy', lab: 'seatsLab', radiology: 'seatsRadiology', nurse: 'seatsNurse',
};

export interface ChosenPlan { product: string; plan: string; price: PlanPrice | null }

function readForm(roi: HTMLFormElement, sector: ProductId): SectorRoiFields {
  const panel = roi.querySelector(`[data-sector-panel="${sector}"]`);
  const val = (n: string) => {
    const inPanel = panel?.querySelector<HTMLInputElement>(`[name="${n}"]`);
    if (inPanel && !inPanel.disabled) return inPanel.value;
    return (roi.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '';
  };
  const base = { subscription: val('subscription'), extraCharges: val('extraCharges'), exceptionPct: val('exceptionPct'), subscriptionAnnual: (roi.querySelector<HTMLInputElement>('[data-sub-annual]')?.value === '1' ? '1' : undefined) as '1' | undefined };
  switch (sector) {
    case 'clinic':
      return { sector, ...base, dailyAppointments: val('dailyAppointments'), operatingDays: val('operatingDays'), fee: val('fee'), absencePct: val('absencePct'), recoveryPct: val('recoveryPct'), variableCostPct: val('variableCostPct'), contributionPerUnit: val('contributionPerUnit'), adminHours: val('adminHours'), hourlyCost: val('hourlyCost') };
    case 'dental':
      return { sector, ...base, unfinishedCases: val('unfinishedCases'), avgStageDue: val('avgStageDue'), stageRecoveryPct: val('stageRecoveryPct'), overdueBalance: val('overdueBalance'), collectionRecoveryPct: val('collectionRecoveryPct'), contributionPerUnit: val('contributionPerUnit') };
    case 'pharmacy':
      return { sector, ...base, expiringValue: val('expiringValue'), expiryLossPct: val('expiryLossPct'), expiryRecoveryPct: val('expiryRecoveryPct'), stockoutsMonth: val('stockoutsMonth'), avgStockoutSale: val('avgStockoutSale'), stockoutRecoveryPct: val('stockoutRecoveryPct'), marginPct: val('marginPct') };
    case 'lab':
      return { sector, ...base, ordersMonth: val('ordersMonth'), avgOrderValue: val('avgOrderValue'), delayedSharePct: val('delayedSharePct'), delayRecoveryPct: val('delayRecoveryPct'), dailyOperatingCost: val('dailyOperatingCost'), daysSaved: val('daysSaved'), contributionPerUnit: val('contributionPerUnit') };
    case 'radiology':
      return { sector, ...base, deviceHoursMonth: val('deviceHoursMonth'), idlePct: val('idlePct'), revenuePerHour: val('revenuePerHour'), utilizationRecoveryPct: val('utilizationRecoveryPct'), contributionPerUnit: val('contributionPerUnit') };
    case 'nurse':
      return { sector, ...base, visitsMonth: val('visitsMonth'), cancellationPct: val('cancellationPct'), avgVisitFee: val('avgVisitFee'), cancellationRecoveryPct: val('cancellationRecoveryPct'), cancellationsMonth: val('cancellationsMonth'), travelCostPerCancel: val('travelCostPerCancel'), travelRecoveryPct: val('travelRecoveryPct'), contributionPerUnit: val('contributionPerUnit') };
  }
}

function clearClinicOnly(roi: HTMLFormElement) {
  for (const n of CLINIC_ONLY_FIELDS) {
    const el = roi.elements.namedItem(n) as HTMLInputElement | null;
    if (el) el.value = '';
  }
}

function setQuoteMode(root: HTMLElement, quoteOnly: boolean) {
  root.dataset.quoteOnly = quoteOnly ? '1' : '0';
  const planHint = root.querySelector<HTMLElement>('[data-plan-hint]');
  const quoteHint = root.querySelector<HTMLElement>('[data-quote-hint]');
  if (planHint) planHint.hidden = quoteOnly;
  if (quoteHint) quoteHint.hidden = !quoteOnly;
  const sub = root.querySelector<HTMLInputElement>('#c-subscription');
  if (sub && quoteHint) sub.setAttribute('aria-describedby', quoteOnly ? quoteHint.id : (planHint?.id ?? ''));
  const published = root.querySelector<HTMLElement>('[data-cost-published]');
  const quote = root.querySelector<HTMLElement>('[data-cost-quote]');
  if (published) published.hidden = quoteOnly;
  if (quote) quote.hidden = !quoteOnly;
  const title = root.querySelector('#cost-h');
  const lang = toLang(root.dataset.lang);
  if (title) title.textContent = g(quoteOnly ? 'costQuoteTitle' : 'costTitle', lang);
}

function setSector(root: HTMLElement, roi: HTMLFormElement, cost: HTMLFormElement | null, sector: ProductId, prev: ProductId | null, quoteOnly = false) {
  root.dataset.sector = sector; roi.dataset.sector = sector; if (cost) cost.dataset.sector = sector;
  for (const p of root.querySelectorAll<HTMLElement>('[data-sector-panel]')) {
    const on = p.dataset.sectorPanel === sector;
    p.hidden = !on;
    for (const inp of p.querySelectorAll<HTMLInputElement>('input')) inp.disabled = !on;
  }
  if (prev === 'clinic' && sector !== 'clinic') clearClinicOnly(roi);
  if (cost) {
    const lab = cost.querySelector('label[for="c-clinicians"]');
    if (lab) lab.textContent = g(SEAT_LABEL[sector], toLang(root.dataset.lang));
  }
  setQuoteMode(root, quoteOnly);
}

export function mountCalculators(root: HTMLElement, o: { lang: Lang; currency?: string | null }): void {
  const l = o.lang; let cur: string | null = o.currency ?? null;
  document.addEventListener('kx-market', (e) => { cur = (e as CustomEvent<{ currency?: string }>).detail?.currency ?? cur; root.querySelector<HTMLFormElement>('[data-roi]')?.dispatchEvent(new Event('input')); });
  const roi = root.querySelector<HTMLFormElement>('[data-roi]'); const cost = root.querySelector<HTMLFormElement>('[data-cost]');
  const money = (minor: number, exp: number, currency: string | null = cur) => (currency ? formatMoney(major(minor, exp), currency, l) : new Intl.NumberFormat(intlOf(l), { minimumFractionDigits: exp, maximumFractionDigits: exp }).format(minor / 10 ** exp));

  let sector: ProductId = (root.dataset.sector as ProductId) || 'clinic';
  if (roi) setSector(root, roi, cost, sector, null);

  if (roi) {
    const out = roi.querySelector<HTMLElement>('[data-roi-out]')!; const field = (n: string) => roi.elements.namedItem(n) as HTMLInputElement;
    const touchedSub = { v: false }; field('subscription').addEventListener('input', () => { touchedSub.v = true; });
    let roiValidate = false;
    const enableRoiValidate = () => { roiValidate = true; };
    roi.addEventListener('blur', (e) => { if ((e.target as HTMLElement).closest('[data-roi]') === roi && e.target instanceof HTMLInputElement) enableRoiValidate(); }, true);
    const run = () => {
      const input = readForm(roi, sector);
      const r = computeSectorRoi(input);
      for (const el of roi.querySelectorAll<HTMLInputElement>('input:not([type=hidden])')) { el.removeAttribute('aria-invalid'); roi.querySelector(`#roi-e-${el.name}`)?.remove(); }
      if (!r.ok) {
        if (!roiValidate) { out.dataset.state = 'idle'; out.innerHTML = `<p class="muted">${escHtml(g('roiIdle', l))}</p>`; return; }
        for (const [k, code] of Object.entries(r.errors)) {
          const panel = roi.querySelector(`[data-sector-panel="${sector}"]`);
          const el = (panel?.querySelector<HTMLInputElement>(`[name="${k}"]`) ?? roi.elements.namedItem(k)) as HTMLInputElement | null;
          if (!el) continue;
          el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', `roi-e-${k}`);
          el.insertAdjacentHTML('afterend', `<span class="err" id="roi-e-${k}">${code === 'required' ? g('required', l) : g('invalid', l)}</span>`);
        }
        out.dataset.state = 'invalid'; out.innerHTML = `<p class="err" role="alert">${g('fix', l)}</p>`; return;
      }
      const hoursLabel = (hundredths: number) => {
        const whole = Math.trunc(hundredths / 100);
        const frac = Math.abs(hundredths % 100);
        const body = frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
        return l === 'ar' ? `${body} س` : `${body} h`; // the hour symbol is h in en, fr and es
      };
      const row = (label: string, v: number, key: string, neg = false, unit: 'money' | 'hours' = 'money') =>
        `<tr data-line="${key}" data-unit="${unit}"><th scope="row">${escHtml(label)}</th><td><bdi>${unit === 'hours' ? hoursLabel(v) : money(neg ? -v : v, 2)}</bdi></td></tr>`;
      const detail = r.lines.filter((x) => sector !== 'nurse' || !NURSE_DETAIL_SKIP.has(x.key)).map((x) => row(lineLabel(x.key, l), x.minor, x.key, false, x.unit ?? 'money')).join('');
      const breakEven = r.breakEvenReason === 'zero-contribution' ? `<p class="muted" data-break-even>${g('breakEvenZero', l)}</p>`
        : r.breakEvenReason === 'no-incremental-cost' ? `<p class="muted" data-break-even>${g('breakEvenNoCost', l)}</p>`
          : r.breakEvenRecoveredUnits !== null ? `<tr data-line="breakEven"><th scope="row">${g('breakEven', l)}</th><td><bdi>${r.breakEvenRecoveredUnits}</bdi></td></tr>` : '';
      out.dataset.state = 'ok'; out.dataset.net = String(r.netCash);
      out.innerHTML = `<p class="muted">${g('periodMonthly', l)}</p><table><tbody>${detail}`
        + row(g('recoveredLine', l), r.recoveredRevenue, 'recoveredTotal')
        + row(g('contributionLine', l), r.contribution, 'contribution')
        + (r.timeOrOpsSaving ? row(lineLabel(r.sector === 'nurse' ? 'travelSaved' : r.sector === 'lab' ? 'opsSaving' : 'labor', l), r.timeOrOpsSaving, 'saving') : '')
        + (r.subscriptionMonthly ? row(g('subscriptionLine', l), r.subscriptionMonthly, 'subscription', true) : '')
        + (r.extraCharges ? row(g('extraLine', l), r.extraCharges, 'extra', true) : '')
        + `<tr class="total" data-line="net"><th scope="row">${g(r.subscriptionEntered ? 'cashNet' : 'cashNetNoSub', l)}</th><td><bdi>${money(r.netCash, 2)}</bdi></td></tr>`
        + breakEven + `</tbody></table><p class="muted" data-scenario>${g('scenario', l)}</p>`;
    };
    for (const b of roi.querySelectorAll<HTMLButtonElement>('[data-scenario]')) {
      b.addEventListener('click', () => {
        enableRoiValidate();
        const tier = b.dataset.scenario as ScenarioTier; const preset = SECTOR_PRESETS[sector][tier];
        for (const [k, v] of Object.entries(preset)) { const el = roi.elements.namedItem(k) as HTMLInputElement | null; if (el) el.value = v; }
        run();
      });
    }
    roi.addEventListener('input', run);
    roi.addEventListener('submit', (e) => { e.preventDefault(); enableRoiValidate(); run(); });
    run();
    document.addEventListener('kx-plan-chosen', (e) => {
      const d = (e as CustomEvent<ChosenPlan | null>).detail; if (touchedSub.v) return;
      const p = d?.price; const ann = p?.interval === 'ANNUAL';
      roi.querySelector<HTMLInputElement>('[data-sub-annual]')!.value = ann ? '1' : '0';
      field('subscription').value = p ? major(ann ? Math.round(Number(p.amount) * 100 / 12) : Math.round(Number(p.amount) * 100), 2).replace(/\.00$/, '') : '';
      run();
    });
    document.addEventListener('kx-sector-roi', (e) => {
      const d = (e as CustomEvent<{ product: ProductId; published?: boolean }>).detail;
      const next = d?.product; if (!next) return;
      const quoteOnly = d.published === false;
      if (next === sector) { setQuoteMode(root, quoteOnly); if (cost) cost.dispatchEvent(new Event('input')); return; }
      const prev = sector; sector = next; setSector(root, roi, cost, sector, prev, quoteOnly); run();
      if (cost) cost.dispatchEvent(new Event('input'));
    });
  }

  if (cost) {
    const out = cost.querySelector<HTMLElement>('[data-cost-out]')!; let chosen: ChosenPlan | null = null;
    const quoteOnly = () => root.dataset.quoteOnly === '1';
    let quoteValidate = false;
    const enableQuoteValidate = () => { quoteValidate = true; };
    cost.addEventListener('blur', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.closest('[data-cost-quote]')) enableQuoteValidate();
    }, true);
    const runQuote = () => {
      const val = (n: string) => (cost.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '';
      const r = computeMaxViable({ monthlyBenefit: val('monthlyBenefit'), monthlyAddOns: val('monthlyAddOns'), monthlyFee: val('monthlyFee'), setup: val('setup') });
      for (const el of cost.querySelectorAll<HTMLInputElement>('[data-cost-quote] input')) { el.removeAttribute('aria-invalid'); cost.querySelector(`#cost-e-${el.name}`)?.remove(); }
      if (!r.ok) {
        if (!quoteValidate) { out.dataset.state = 'idle'; out.innerHTML = `<p class="muted">${escHtml(g('quoteIdle', l))}</p>`; return; }
        for (const [k, code] of Object.entries(r.errors)) {
          const el = cost.elements.namedItem(k) as HTMLInputElement | null; if (!el) continue;
          el.setAttribute('aria-invalid', 'true');
          el.insertAdjacentHTML('afterend', `<span class="err" id="cost-e-${k}">${code === 'required' ? g('required', l) : g('invalid', l)}</span>`);
        }
        out.dataset.state = 'invalid'; out.innerHTML = `<p class="err" role="alert">${g('fix', l)}</p>`; return;
      }
      const row = (label: string, v: number, key: string) => `<tr data-line="${key}"><th scope="row">${escHtml(label)}</th><td><bdi>${money(v, 2)}</bdi></td></tr>`;
      const notes = [
        r.remainderUnknown ? `<p class="muted" data-unknown="fee">${g('feeUnknown', l)}</p>` : '',
        r.setupUnknown ? `<p class="muted" data-unknown="setup">${g('setupUnknown', l)}</p>` : '',
        r.remainderReason === 'fee-exceeds-base' ? `<p class="muted" data-unknown="fee-exceeds">${g('feeExceeds', l)}</p>` : '',
      ].join('');
      out.dataset.state = 'ok'; out.dataset.maxBase = String(r.maxBase);
      out.innerHTML = `<p class="muted">${escHtml(g('costQuoteLead', l))}</p><table><tbody>${row(g('maxBaseLine', l), r.maxBase, 'maxBase')}`
        + (r.remainder !== null ? row(g('remainderLine', l), r.remainder, 'remainder') : '')
        + (r.setupBreakEvenMonths !== null ? `<tr data-line="setupBreakEven"><th scope="row">${g('setupBreakEvenLine', l)}</th><td><bdi>${r.setupBreakEvenMonths}</bdi></td></tr>` : '')
        + `</tbody></table>${notes}<p class="muted" data-scenario>${g('scenario', l)}</p>`;
    };
    const run = () => {
      if (quoteOnly()) { runQuote(); return; }
      const p = chosen?.price;
      if (!p) { out.dataset.state = 'needs-plan'; out.innerHTML = `<p class="muted">${g('costNeedPlan', l)}</p>`; return; }
      const r = estimatePlanCost({ amount: p.amount, currency: p.currency, interval: p.interval, unit: p.unit, includedClinicians: p.includedClinicians, extraClinicianAmount: p.extraClinicianAmount, clinicians: (cost.elements.namedItem('clinicians') as HTMLInputElement).value });
      if (!r.ok) { out.dataset.state = 'invalid'; out.innerHTML = `<p class="err" role="alert">${r.error === 'required' ? g('required', l) : g('invalid', l)}</p>`; return; }
      const e = expOf(r.currency);
      const msgs = (cost.elements.namedItem('messages') as HTMLInputElement).value.trim(); const msgN = /^\d{1,9}$/.test(msgs) ? Number(msgs) : null;
      const items = Object.entries(CALC.quoteItems[l]).map(([k, v]) => `<li data-quote="${k}">${v}${k === 'messages' && msgN ? ` <bdi>(${new Intl.NumberFormat(intlOf(l)).format(msgN)} / ${MONTH_WORD[l]})</bdi>` : ''}</li>`).join('');
      out.dataset.state = 'ok';
      out.innerHTML = `<p class="muted">${g(p.interval === 'ANNUAL' ? 'perPeriodAnnual' : 'perPeriodMonthly', l)}</p><table><tbody><tr data-line="plan"><th scope="row">${g('planLine', l)}</th><td><bdi>${money(r.periodMinor, e, r.currency)}</bdi></td></tr>`
        + `${r.extraClinicians > 0 && r.extraMinor ? `<tr data-line="extra"><th scope="row">${g('extraClinicians', l)} (${r.extraClinicians})</th><td><bdi>${money(r.extraMinor, e, r.currency)}</bdi></td></tr>` : ''}`
        + `<tr class="total" data-line="total"><th scope="row">${g('totalLine', l)}</th><td><bdi>${money(r.totalPeriodMinor, e, r.currency)}</bdi></td></tr>`
        + `${p.interval === 'ANNUAL' ? `<tr data-line="effective"><th scope="row">${g('effectiveMonthly', l)}</th><td><bdi>${money(r.effectiveMonthlyMinor, e, r.currency)}</bdi></td></tr>` : ''}</tbody></table>`
        + `${r.notice ? `<p class="muted" data-unpriced>${g('extraUnpriced', l)}</p>` : ''}<p class="muted">${g('quoteLead', l)}</p><ul class="quote-items">${items}</ul>`;
    };
    cost.addEventListener('input', run);
    cost.addEventListener('submit', (ev) => { ev.preventDefault(); enableQuoteValidate(); run(); });
    cost.querySelector('[data-run-max-viable]')?.addEventListener('click', () => { setQuoteMode(root, true); enableQuoteValidate(); runQuote(); cost.querySelector<HTMLInputElement>('[name="monthlyBenefit"]')?.focus(); });
    document.addEventListener('kx-plan-chosen', (e) => { chosen = (e as CustomEvent<ChosenPlan | null>).detail; run(); });
    document.addEventListener('click', (e) => {
      const a = (e.target as Element | null)?.closest<HTMLElement>('[data-enter-cost],[data-max-viable]'); if (!a) return;
      setQuoteMode(root, true);
      if (a.hasAttribute('data-max-viable')) { enableQuoteValidate(); runQuote(); cost.querySelector<HTMLInputElement>('[name="monthlyBenefit"]')?.focus(); }
      else roi?.querySelector<HTMLInputElement>('[name="subscription"]')?.focus();
    });
    run();
  }
}

const escHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Nurse ROI: summary rows already show recovered revenue and travel savings. */
const NURSE_DETAIL_SKIP = new Set(['visitRecovered', 'recovered', 'travelSaved']);