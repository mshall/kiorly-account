/** Browser side of the scenario calculators (the arithmetic is in roi.ts). Reads only what the visitor types and the plan they chose; sends nothing anywhere. */
import { CALC } from './content-calc';
import { computeRoi, estimatePlanCost, type PlanCost, type RoiField, type RoiInput } from './roi';
import { formatMoney, type Lang, type PlanPrice } from './plans';

const g = (k: keyof typeof CALC, l: Lang): string => (CALC[k] as unknown as Record<Lang, string>)[l];
const major = (minor: number, exponent: number): string => { const sign = minor < 0 ? '-' : ''; const a = Math.abs(minor); return `${sign}${Math.floor(a / 10 ** exponent)}${exponent ? `.${String(a % 10 ** exponent).padStart(exponent, '0')}` : ''}`; };
const expOf = (c: string): number => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2; } catch { return 2; } };

export interface ChosenPlan { product: string; plan: string; price: PlanPrice | null }

export function mountCalculators(root: HTMLElement, o: { lang: Lang; currency?: string | null }): void {
  const l = o.lang; let cur: string | null = o.currency ?? null; // the market's currency arrives with the catalogue; until then amounts are plain numbers
  document.addEventListener('kx-market', (e) => { cur = (e as CustomEvent<{ currency?: string }>).detail?.currency ?? cur; root.querySelector<HTMLFormElement>('[data-roi]')?.dispatchEvent(new Event('input')); });
  const roi = root.querySelector<HTMLFormElement>('[data-roi]'); const cost = root.querySelector<HTMLFormElement>('[data-cost]');
  const money = (minor: number, exp: number, currency: string | null = cur) => (currency ? formatMoney(major(minor, exp), currency, l) : new Intl.NumberFormat(l === 'ar' ? 'ar-EG' : 'en', { minimumFractionDigits: exp, maximumFractionDigits: exp }).format(minor / 10 ** exp));

  if (roi) {
    const out = roi.querySelector<HTMLElement>('[data-roi-out]')!; const field = (n: string) => roi.elements.namedItem(n) as HTMLInputElement;
    const touchedSub = { v: false }; field('subscription').addEventListener('input', () => { touchedSub.v = true; });
    const run = () => {
      const i: RoiInput = { dailyAppointments: field('dailyAppointments').value, operatingDays: field('operatingDays').value, fee: field('fee').value, absencePct: field('absencePct').value, recoveryPct: field('recoveryPct').value,
        adminHours: field('adminHours').value, hourlyCost: field('hourlyCost').value, subscription: field('subscription').value, extraCharges: field('extraCharges').value };
      const r = computeRoi(i);
      for (const el of roi.querySelectorAll<HTMLInputElement>('input')) { el.removeAttribute('aria-invalid'); roi.querySelector(`#roi-e-${el.name}`)?.remove(); }
      if (!r.ok) {
        for (const [k, code] of Object.entries(r.errors) as Array<[RoiField, string]>) {
          const el = field(k); el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', `roi-e-${k}`);
          el.insertAdjacentHTML('afterend', `<span class="err" id="roi-e-${k}">${code === 'required' ? g('required', l) : g('invalid', l)}</span>`);
        }
        out.dataset.state = 'invalid'; out.innerHTML = `<p class="err" role="alert">${g('fix', l)}</p>`; return;
      }
      const row = (k: keyof typeof CALC, v: number, key: string) => `<tr data-line="${key}"><th scope="row">${g(k, l)}</th><td><bdi>${money(v, 2)}</bdi></td></tr>`;
      out.dataset.state = 'ok'; out.dataset.net = String(r.net);
      out.innerHTML = `<table><tbody>${row('scheduled', r.scheduledValue, 'scheduled')}${row('atRisk', r.atRiskValue, 'atRisk')}${row('recovered', r.recoveredValue, 'recovered')}${r.laborSaving ? row('labor', r.laborSaving, 'labor') : ''}`
        + `${r.subscription ? row('subscriptionLine', -r.subscription, 'subscription') : ''}${r.extraCharges ? row('extraLine', -r.extraCharges, 'extra') : ''}`
        + `<tr class="total" data-line="net"><th scope="row">${g(r.subscriptionEntered ? 'net' : 'netNoSub', l)}</th><td><bdi>${money(r.net, 2)}</bdi></td></tr></tbody></table><p class="muted" data-scenario>${g('scenario', l)}</p>`;
    };
    roi.addEventListener('input', run); roi.addEventListener('submit', (e) => { e.preventDefault(); run(); }); run();
    // a plan chosen above fills the subscription (the visitor's own typing wins)
    document.addEventListener('kx-plan-chosen', (e) => {
      const d = (e as CustomEvent<ChosenPlan | null>).detail; if (touchedSub.v) return;
      const p = d?.price; field('subscription').value = p ? major(p.interval === 'ANNUAL' ? Math.round(Number(p.amount) * 100 / 12) : Math.round(Number(p.amount) * 100), 2).replace(/\.00$/, '') : ''; run();
    });
  }

  if (cost) {
    const out = cost.querySelector<HTMLElement>('[data-cost-out]')!; let chosen: ChosenPlan | null = null;
    const run = () => {
      const p = chosen?.price;
      if (!p) { out.dataset.state = 'needs-plan'; out.innerHTML = `<p class="muted">${g('costNeedPlan', l)}</p>`; return; }
      const r = estimatePlanCost({ amount: p.amount, currency: p.currency, interval: p.interval, unit: p.unit, includedClinicians: p.includedClinicians, extraClinicianAmount: p.extraClinicianAmount, clinicians: (cost.elements.namedItem('clinicians') as HTMLInputElement).value });
      if (!r.ok) { out.dataset.state = 'invalid'; out.innerHTML = `<p class="err" role="alert">${r.error === 'required' ? g('required', l) : g('invalid', l)}</p>`; return; }
      const e = expOf(r.currency);
      const msgs = (cost.elements.namedItem('messages') as HTMLInputElement).value.trim(); const msgN = /^\d{1,9}$/.test(msgs) ? Number(msgs) : null;
      const items = Object.entries(CALC.quoteItems[l]).map(([k, v]) => `<li data-quote="${k}">${v}${k === 'messages' && msgN ? ` <bdi>(${new Intl.NumberFormat(l === 'ar' ? 'ar-EG' : 'en').format(msgN)} / ${l === 'ar' ? 'شهر' : 'month'})</bdi>` : ''}</li>`).join('');
      out.dataset.state = 'ok';
      out.innerHTML = `<p class="muted">${g(p.interval === 'ANNUAL' ? 'perPeriodAnnual' : 'perPeriodMonthly', l)}</p><table><tbody><tr data-line="plan"><th scope="row">${g('planLine', l)}</th><td><bdi>${money(r.periodMinor, e, r.currency)}</bdi></td></tr>`
        + `${r.extraClinicians > 0 && r.extraMinor ? `<tr data-line="extra"><th scope="row">${g('extraClinicians', l)} (${r.extraClinicians})</th><td><bdi>${money(r.extraMinor, e, r.currency)}</bdi></td></tr>` : ''}`
        + `<tr class="total" data-line="total"><th scope="row">${g('totalLine', l)}</th><td><bdi>${money(r.totalPeriodMinor, e, r.currency)}</bdi></td></tr>`
        + `${p.interval === 'ANNUAL' ? `<tr data-line="effective"><th scope="row">${g('effectiveMonthly', l)}</th><td><bdi>${money(r.effectiveMonthlyMinor, e, r.currency)}</bdi></td></tr>` : ''}</tbody></table>`
        + `${r.notice ? `<p class="muted" data-unpriced>${g('extraUnpriced', l)}</p>` : ''}<p class="muted">${g('quoteLead', l)}</p><ul class="quote-items">${items}</ul>`;
    };
    cost.addEventListener('input', run); cost.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });
    document.addEventListener('kx-plan-chosen', (e) => { chosen = (e as CustomEvent<ChosenPlan | null>).detail; run(); });
    run();
  }
}
