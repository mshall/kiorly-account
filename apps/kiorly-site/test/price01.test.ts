// @vitest-environment jsdom
// V5 PRICE-01: the billing period is one canonical quote-context field. A sector switch never resets it.
import { afterEach, describe, expect, it } from 'vitest';
import { mountPlans, type PlansLabels } from '../src/plans';
import { bindTabs } from '../src/tabs';
import { PLANS } from '../src/content';
import type { CommercialPayload } from '../src/commercial';

const L = (l: 'ar' | 'en'): PlansLabels => { const P = PLANS; return Object.fromEntries(Object.keys(P).map((k) => [k, (P as never)[k]?.[l] ?? (P as never)[k]])) as unknown as PlansLabels; };
const loc = (en: string) => ({ en, ar: `ع ${en}` });
const price = (interval: string, amount: string) => ({ interval, unit: 'PER_TENANT', amount, currency: 'EGP', includedClinicians: 1, extraClinicianAmount: null });
const plan = (id: string, prices: unknown[] = []) => ({ id, name: loc(id.toUpperCase()), summary: null, limits: { en: [], ar: [] }, features: { en: ['F'], ar: ['ع F'] }, priceStatus: prices.length ? 'SET' : 'TO_BE_ANNOUNCED', prices });
// pinned fixture only: logic never hard-codes a price
const FIXTURE = { solo: { monthly: '699', annual: '6990' }, team: { monthly: '1599', annual: '15990' } };
const body = () => ({
  contract: 'kiorly.public-plans.v1', generatedAt: 'x', market: { code: 'EG', currency: 'EGP' }, catalogRevision: 'abcdef0123456789', expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  modules: [
    { id: 'clinic', status: 'OK', plans: [plan('lite', [price('MONTHLY', FIXTURE.solo.monthly), price('ANNUAL', FIXTURE.solo.annual)]), plan('pro', [price('MONTHLY', FIXTURE.team.monthly), price('ANNUAL', FIXTURE.team.annual)])] },
    { id: 'pharmacy', status: 'OK', plans: [plan('lite', [price('MONTHLY', '499')])] }, { id: 'lab', status: 'OK', plans: [] },
  ],
});
const SECTORS = ['clinic', 'dental', 'pharmacy', 'lab', 'radiology', 'nurse'] as const;
const pairs = SECTORS.flatMap((a) => SECTORS.filter((b) => b !== a).map((b) => [a, b] as const));

afterEach(() => { document.body.innerHTML = ''; });

async function run(lang: 'ar' | 'en', start: 'monthly' | 'annual', a: string, b: string) {
  const h = document.createElement('div'); h.dataset.plans = ''; h.innerHTML = '<div data-plans-live aria-busy="true"></div>'; document.body.append(h);
  const s = { search: '', pathname: `/${lang}/pricing/`, hash: '' };
  const hist = { replaceState: (_x: unknown, _y: string, url: string) => { const q = url.indexOf('?'); s.search = q < 0 ? '' : url.slice(q); } };
  let sent: CommercialPayload | null = null; let chosen: { price: { amount: string } | null } | null = null;
  document.addEventListener('kx-plan-chosen', (e) => { chosen = (e as CustomEvent).detail; });
  await mountPlans(h, { endpoint: 'https://x/p', lang, labels: L(lang), bind: bindTabs, fetchImpl: (async () => new Response(JSON.stringify(body()), { status: 200 })) as never, timeoutMs: 200, location: s, history: hist, storage: null, onCommercial: (c: CommercialPayload | null) => { sent = c; } } as never);
  h.querySelector<HTMLButtonElement>(`[data-set-cadence="${start}"]`)!.click();
  for (const t of [a, b, 'clinic']) { h.querySelector<HTMLButtonElement>(`#ptab-${t}`)!.click(); expect(new URLSearchParams(s.search).get('cadence')).toBe(start); }
  return { h, s, get sent() { return sent; }, get chosen() { return chosen; } };
}

describe('PRICE-01 sector transitions keep the billing period', () => {
  for (const lang of ['ar', 'en'] as const) for (const start of ['annual', 'monthly'] as const) {
    it(`${lang}/${start}: all ${pairs.length} ordered sector transitions, then Solo and Team`, async () => {
      for (const [a, b] of pairs) {
        for (const [pid, key] of [['lite', 'solo'], ['pro', 'team']] as const) {
          const r = await run(lang, start, a, b);
          r.h.querySelector<HTMLButtonElement>(`[data-plan="clinic-${pid}"] [data-select-plan]`)!.click();
          const q = new URLSearchParams(r.s.search);
          expect(q.get('cadence'), `${a}>${b} ${pid}`).toBe(start); expect(q.get('plan')).toBe(pid);
          expect(r.sent).toMatchObject({ product: 'clinic', plan: pid, cadence: start });
          expect(r.chosen!.price!.amount).toBe(FIXTURE[key][start]);
          expect(r.h.querySelector('[data-selection-text]')!.textContent).toContain(start === 'annual' ? PLANS.annual[lang] : PLANS.monthly[lang]);
          document.body.innerHTML = '';
        }
      }
    });
  }
});
