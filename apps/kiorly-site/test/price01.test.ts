// @vitest-environment jsdom
// V5 PRICE-01: the billing period is one canonical quote-context field. A sector switch never resets it.
import { afterEach, describe, expect, it } from 'vitest';
import { formatMoney, mountPlans, toMinor, type PlansLabels } from '../src/plans';
import type { Lang } from '../src/i18n/locales';
import { bindTabs } from '../src/tabs';
import { PLANS } from '../src/content';
import type { CommercialPayload } from '../src/commercial';

const L = (l: Lang): PlansLabels => { const P = PLANS; return Object.fromEntries(Object.keys(P).map((k) => [k, (P as never)[k]?.[l] ?? (P as never)[k]])) as unknown as PlansLabels; };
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

async function run(lang: Lang, start: 'monthly' | 'annual', a: string, b: string) {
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

// FR/ES (W2-AC-SITE): the price is the same money in every language; only the formatting is localized, and EGP stays EGP.
const PRICES6 = { lite: { monthly: '699', annual: '6990' }, max: { monthly: '2999', annual: '29990' } } as const;
const body6 = () => ({
  contract: 'kiorly.public-plans.v1', generatedAt: 'x', market: { code: 'EG', currency: 'EGP' }, catalogRevision: 'abcdef0123456789', expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  modules: SECTORS.map((m) => ({ id: m, status: 'OK', plans: [plan('lite', [price('MONTHLY', PRICES6.lite.monthly), price('ANNUAL', PRICES6.lite.annual)]), plan('max', [price('MONTHLY', PRICES6.max.monthly), price('ANNUAL', PRICES6.max.annual)])] })),
});
const ASCII = (s: string) => s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
describe('FR/ES prices: 6 sectors x 2 terms x 4 languages = 48 combinations keep the same minor units and the Egyptian pound', () => {
  const seen = new Map<string, Set<string>>(); let combos = 0;
  for (const lang of ['ar', 'en', 'fr', 'es'] as const) for (const term of ['monthly', 'annual'] as const) for (const sector of SECTORS) {
    it(`${lang}/${term}/${sector}`, async () => {
      const h = document.createElement('div'); h.dataset.plans = ''; h.innerHTML = '<div data-plans-live aria-busy="true"></div>'; document.body.append(h);
      const s = { search: '', pathname: `/${lang}/pricing/`, hash: '' }; const hist = { replaceState: (_x: unknown, _y: string, url: string) => { const q = url.indexOf('?'); s.search = q < 0 ? '' : url.slice(q); } };
      const chosen: { price: { amount: string; currency: string } | null }[] = [];
      document.addEventListener('kx-plan-chosen', (e) => { chosen.push((e as CustomEvent).detail); });
      await mountPlans(h, { endpoint: 'https://x/p', lang, labels: L(lang), bind: bindTabs, fetchImpl: (async () => new Response(JSON.stringify(body6()), { status: 200 })) as never, timeoutMs: 200, location: s, history: hist, storage: null, onCommercial: () => {} } as never);
      h.querySelector<HTMLButtonElement>(`[data-set-cadence="${term}"]`)!.click(); h.querySelector<HTMLButtonElement>(`#ptab-${sector}`)!.click();
      for (const pid of ['lite', 'max'] as const) {
        const card = h.querySelector<HTMLElement>(`[data-plan="${sector}-${pid}"]`)!; expect(card, `${sector}-${pid}`).toBeTruthy();
        const shown = ASCII(card.textContent ?? '').replace(/[\s\u00a0\u202f.,\u066c\u066b]/g, '');
        expect(shown, `${lang} ${term} ${sector} ${pid}`).toContain(PRICES6[pid][term]); // the figure is on the card, in every language
        expect(card.textContent).not.toMatch(/€|EUR|\$|USD/); // no currency conversion
        card.querySelector<HTMLButtonElement>('[data-select-plan]')!.click();
        const c = chosen.at(-1)!.price!; expect(c.currency).toBe('EGP'); expect(c.amount).toBe(PRICES6[pid][term]);
        const k = `${sector}|${term}|${pid}`; (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(String(toMinor(c.amount, c.currency)));
      }
      combos++; document.body.innerHTML = '';
    });
  }
  it('every sector/term/plan has exactly one value in minor units across the four languages (69900, 699000, 299900, 2999000)', () => {
    expect(combos).toBe(48); expect(seen.size).toBe(24);
    for (const [k, v] of seen) expect([...v].length, k).toBe(1);
    expect([...seen.get('clinic|monthly|lite')!]).toEqual(['69900']); expect([...seen.get('clinic|annual|lite')!]).toEqual(['699000']);
    expect([...seen.get('radiology|annual|max')!]).toEqual(['2999000']); expect([...seen.get('nurse|monthly|max')!]).toEqual(['299900']);
  });
  it('formatMoney is only formatting: the same 699 / 6,990 / 29,990 EGP in the four languages, never converted', () => {
    for (const amount of ['699', '6990', '29990']) for (const lang of ['ar', 'en', 'fr', 'es'] as const) {
      const f = formatMoney(amount, 'EGP', lang); expect(ASCII(f).replace(/[^0-9]/g, ''), `${lang} ${amount}`).toBe(amount);
      expect(f).not.toMatch(/€|\$|EUR|USD/);
    }
    expect(formatMoney('29990', 'EGP', 'fr')).toMatch(/29[\u202f\u00a0 ]990/); expect(formatMoney('29990', 'EGP', 'es')).toMatch(/29[.\u00a0 ,]?990/);
  });
});
