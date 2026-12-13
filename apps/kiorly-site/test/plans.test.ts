// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { catalog, computeSavings, formatMoney, mountPlans, parsePlans, readSelection, renderPlans, renderSkeleton, toMinor, writeSelection, type PlansLabels } from '../src/plans';
import { plural } from '../src/plural';
import { bindTabs } from '../src/tabs';
import { PLANS } from '../src/content';

const L = (lang: 'ar' | 'en'): PlansLabels => {
  const P = PLANS; const l = lang;
  return {
    tabs: P.tabs[l], modules: P.modules[l], tbd: P.tbd[l], quote: P.quote[l], noCadence: P.noCadence[l], ask: P.ask[l], choose: P.choose[l], chosen: P.chosen[l], includes: P.includes[l], free: P.free[l], unavailable: P.unavailable[l], marketNote: P.marketNote[l],
    loading: P.loading[l], emptyAll: P.emptyAll[l], failed: P.failed[l], timedOut: P.timedOut[l], retry: P.retry[l], stale: P.stale[l], contact: P.contact[l],
    cadenceLabel: P.cadenceLabel[l], monthly: P.monthly[l], annual: P.annual[l], effective: P.effective[l], saving: P.saving[l],
    perMonth: P.perMonth[l], perYear: P.perYear[l], perClinic: P.perClinic[l], perClinician: P.perClinician[l], perPharmacy: P.perPharmacy[l], perLab: P.perLab[l], perCentre: P.perCentre[l], perPractice: P.perPractice[l], perNursing: P.perNursing[l],
    included: P.included[l], extra: P.extra[l], noPlans: P.noPlans[l], more: P.more[l], compare: P.compare[l], feature: P.feature[l], yes: P.yes[l], no: P.no[l],
    chargesTitle: P.chargesTitle[l], chargesLead: P.chargesLead[l], chargesValue: P.chargesValue[l], charges: P.charges[l],
    selectedTitle: P.selectedTitle[l], continue: P.continue[l], clear: P.clear[l], gone: P.gone[l], countryNote: P.countryNote[l],
    enterCost: P.enterCost[l], maxViable: P.maxViable[l], quoteOnlyLead: P.quoteOnlyLead[l],
  };
};
const loc = (en: string, ar = `ع ${en}`) => ({ en, ar });
const lines = (en: string[]) => ({ en, ar: en.map((x) => `ع ${x}`) });
const plan = (id: string, o: Record<string, unknown> = {}) => ({ id, name: loc(id.toUpperCase()), summary: null, limits: lines([]), features: lines(['Video visits']), priceStatus: 'TO_BE_ANNOUNCED', prices: [], ...o });
const price = (o: Record<string, unknown> = {}) => ({ interval: 'MONTHLY', unit: 'PER_TENANT', amount: '499', currency: 'EGP', includedClinicians: 1, extraClinicianAmount: null, ...o });
/** the three historical Egypt checkpoints (699 / 1,599 / 2,999 monthly; annual = ten months): fixtures only, the page never types them */
const tiers = [['lite', '699', '6990'], ['pro', '1599', '15990'], ['clinic', '2999', '29990']] as const;
const clinicPlans = () => [...tiers.map(([id, m, a]) => plan(id, { priceStatus: 'SET', prices: [price({ amount: m }), price({ interval: 'ANNUAL', amount: a })] })), plan('enterprise', { priceStatus: 'QUOTE', quoteOnly: true })];
const body = (o: Record<string, unknown> = {}) => ({
  contract: 'kiorly.public-plans.v1', generatedAt: 'x', market: { code: 'EG', currency: 'EGP' },
  modules: [{ id: 'clinic', status: 'OK', plans: clinicPlans() }, { id: 'pharmacy', status: 'OK', plans: [plan('lite', { summary: loc('For one pharmacy') })] }, { id: 'lab', status: 'OK', plans: [] }],
  ...o,
});

describe('plans contract reader', () => {
  it('accepts exactly the v1 contract, picks the language, reads quote and highlight flags', () => {
    const m = parsePlans(body(), 'ar')!;
    expect(m.market).toEqual({ code: 'EG', currency: 'EGP' });
    expect(m.modules.map((x) => x.id)).toEqual(['clinic', 'pharmacy', 'lab']);
    expect(m.modules[0]!.plans[1]!.name).toBe('ع PRO'); expect(m.modules[0]!.plans[1]!.prices).toHaveLength(2); expect(m.modules[0]!.plans[3]!.quoteOnly).toBe(true);
  });
  it('knows the six products and refuses an unknown one', () => {
    for (const id of ['radiology', 'dental', 'nurse']) expect(parsePlans(body({ modules: [{ id, status: 'OK', plans: [] }] }), 'en')).not.toBeNull();
    expect(parsePlans(body({ modules: [{ id: 'hospital', status: 'OK', plans: [] }] }), 'en')).toBeNull();
  });
  it('refuses anything else', () => {
    for (const bad of [null, 'x', [], {}, { ...body(), contract: 'v2' }, { ...body(), modules: 'no' },
      { ...body(), modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { prices: [price({ amount: 'free' })] })] }] },
      { ...body(), modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { prices: [price({ amount: '-1' })] })] }] },
      { ...body(), modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { prices: [price({ currency: 'egp' })] })] }] },
      { ...body(), modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { name: { en: 'only english' } })] }] },
      { ...body(), modules: [{ id: 'clinic', status: 'OK', plans: [plan('<b>', {})] }] },
      { ...body(), modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { features: { en: ['a'] } })] }] }]) expect(parsePlans(bad, 'en') === null || parsePlans(bad, 'ar') === null).toBe(true);
  });
});

describe('computed savings (integer minor units)', () => {
  const p = (interval: 'MONTHLY' | 'ANNUAL', amount: string, currency = 'EGP', unit: 'PER_TENANT' | 'PER_CLINICIAN' = 'PER_TENANT') => ({ interval, unit, amount, currency, includedClinicians: 1, extraClinicianAmount: null });
  it('the three checkpoints each save two months, about 16.7 percent', () => {
    for (const [, m, a] of tiers) {
      const s = computeSavings(p('MONTHLY', m), p('ANNUAL', a))!;
      expect(s.percent).toBe('16.7'); expect(toMinor(s.saving, 'EGP')).toBe(toMinor(m, 'EGP') * 2); expect(s.currency).toBe('EGP');
    }
    expect(computeSavings(p('MONTHLY', '699'), p('ANNUAL', '6990'))).toMatchObject({ effectiveMonthly: '582.50', saving: '1398.00' });
  });
  it('claims nothing when a price is missing, the year is not cheaper, or currency or unit differ', () => {
    expect(computeSavings(p('MONTHLY', '100'), undefined)).toBeNull(); expect(computeSavings(undefined, p('ANNUAL', '1000'))).toBeNull();
    expect(computeSavings(p('MONTHLY', '100'), p('ANNUAL', '1200'))).toBeNull(); expect(computeSavings(p('MONTHLY', '100'), p('ANNUAL', '1300'))).toBeNull();
    expect(computeSavings(p('MONTHLY', '100'), p('ANNUAL', '900', 'USD'))).toBeNull(); expect(computeSavings(p('MONTHLY', '100'), p('ANNUAL', '900', 'EGP', 'PER_CLINICIAN'))).toBeNull();
    expect(computeSavings(p('MONTHLY', '0'), p('ANNUAL', '0'))).toBeNull();
  });
  it('money is exact: no float drift on decimals', () => { expect(toMinor('6990.50', 'EGP')).toBe(699050); expect(toMinor('0.1', 'EGP')).toBe(10); expect(toMinor('7', 'JPY')).toBe(7); });
});

describe('plans rendering', () => {
  it('shows a price only when the contract carries one; unpriced says so and never shows a number', () => {
    const html = renderPlans(parsePlans(body(), 'en')!, 'en', L('en'));
    const pharmacy = html.slice(html.indexOf('id="ppanel-pharmacy"'), html.indexOf('id="ppanel-lab"'));
    expect(pharmacy).toContain('data-price-status="tbd"'); expect(pharmacy).not.toMatch(/\d{2,}|EGP|E£/);
    const ent = html.slice(html.indexOf('data-plan="clinic-enterprise"'), html.indexOf('id="ppanel-pharmacy"'));
    expect(ent).toContain('data-price-status="quote"'); expect(ent).not.toMatch(/\d{3,}/); expect(ent).toContain('Request a quote'); expect(ent).not.toContain('data-select-plan');
  });
  it('every one of the six products has a tab; products absent from the contract offer a quote, never a plan', () => {
    const html = renderPlans(parsePlans(body(), 'en')!, 'en', L('en'));
    expect([...html.matchAll(/role="tab" id="ptab-(\w+)"/g)].map((m) => m[1])).toEqual(['clinic', 'pharmacy', 'lab', 'radiology', 'dental', 'nurse']);
    for (const id of ['lab', 'radiology', 'dental', 'nurse']) expect(html).toContain(`data-product-quote="${id}"`);
    expect(html).toContain('data-join-module="RADIOLOGY"'); expect(html).toContain('data-join-module="DENTAL"'); expect(html).toContain('data-join-module="NURSE"');
    expect(html).toContain('id="ptab-clinic" aria-controls="ppanel-clinic" aria-selected="true"');
  });
  it('quote-only sectors hide package-selection copy and offer the three CTAs in both languages', () => {
    const en = renderPlans(parsePlans(body(), 'en')!, 'en', L('en'));
    const nurse = en.slice(en.indexOf('id="ppanel-nurse"'));
    expect(nurse).toContain('data-quote-only'); expect(nurse).toContain('data-enter-cost'); expect(nurse).toContain('data-max-viable');
    expect(nurse).toContain('Enter an estimated monthly cost'); expect(nurse).toContain('Work out the maximum worthwhile subscription'); expect(nurse).toContain('Request a quote');
    expect(nurse.toLowerCase()).not.toContain('select a package'); expect(nurse.toLowerCase()).not.toContain('choose this plan');
    expect(en.slice(en.indexOf('id="ppanel-clinic"'), en.indexOf('id="ppanel-pharmacy"'))).not.toContain('data-quote-only');
    const ar = renderPlans(parsePlans(body(), 'ar')!, 'ar', L('ar'));
    const arNurse = ar.slice(ar.indexOf('id="ppanel-nurse"'));
    expect(arNurse).toContain('أدخل تكلفة شهرية تقديرية'); expect(arNurse).toContain('احسب أقصى اشتراك مجدٍ'); expect(arNurse).toContain('اطلب عرض سعر');
    expect(arNurse).not.toContain('اختر هذه الباقة');
  });
  it('shows both billing periods with the monthly view first, effective monthly cost and the computed saving', () => {
    const html = renderPlans(parsePlans(body(), 'en')!, 'en', L('en'));
    const lite = html.slice(html.indexOf('data-plan="clinic-lite"'), html.indexOf('data-plan="clinic-pro"'));
    expect(lite).toMatch(/699/); expect(lite).toMatch(/6,990/); expect(lite).toContain('per clinic / month'); expect(lite).toContain('per clinic / year');
    expect(lite).toMatch(/about EGP\s582\.50 a month/); expect(lite).toMatch(/Save EGP\s1,398(\.00)? \(16\.7%\)/);
    expect(html).toContain('data-set-cadence="monthly" aria-pressed="true"'); expect(html).toContain('data-set-cadence="annual" aria-pressed="false"');
  });
  it('a plan with one billing period only says the other has no published price', () => {
    const m = parsePlans(body({ modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { priceStatus: 'SET', prices: [price({ amount: '300' })] })] }] }), 'en')!;
    const html = renderPlans(m, 'en', L('en')); expect(html).toContain('No published price for this billing period'); expect(html).not.toContain('data-saving');
  });
  it('Arabic: wording table forms, Arabic digits for money, no unfinished-state phrases', () => {
    const html = renderPlans(parsePlans(body(), 'ar')!, 'ar', L('ar'));
    expect(html).toContain('لكل عيادة شهريًا'); expect(html).toContain('لكل عيادة سنويًا'); expect(html).toMatch(/[٠-٩]/);
    expect(html).not.toContain('قيد الإعداد'); expect(html).not.toContain('لكل عيادة / شهريا'); expect(html).toContain('أي'); expect(html).toContain('توفير');
  });
  it('a long feature list folds the rest into a disclosure with a correct count form (Arabic: 3 few, 11 many, 1 one, 2 two)', () => {
    const mk = (n: number) => parsePlans(body({ modules: [{ id: 'clinic', status: 'OK', plans: [plan('big', { features: lines(Array.from({ length: 6 + n }, (_, i) => `F${i}`)) })] }] }), 'ar')!;
    const sum = (n: number) => /<summary>(.*?)<\/summary>/.exec(renderPlans(mk(n), 'ar', L('ar')))![1];
    expect(sum(1)).toBe('عرض ميزة إضافية واحدة'); expect(sum(2)).toBe('عرض ميزتين إضافيتين'); expect(sum(5)).toBe('عرض 5 مزايا إضافية'); expect(sum(11)).toBe('عرض 11 ميزة إضافية');
    const en = /<summary>(.*?)<\/summary>/.exec(renderPlans(parsePlans(body({ modules: [{ id: 'clinic', status: 'OK', plans: [plan('big', { features: lines(Array.from({ length: 7 }, (_, i) => `F${i}`)) })] }] }), 'en')!, 'en', L('en')))![1];
    expect(en).toBe('Show 1 more feature');
  });
  it('lists the costs the plan price excludes and puts no figure on any of them', () => {
    const html = renderPlans(parsePlans(body(), 'ar')!, 'ar', L('ar')); const sec = html.slice(html.indexOf('plan-charges'));
    for (const w of ['العمولة', 'رسوم الدفع', 'فترة التجربة', 'الضرائب المطبقة', 'الإلغاء', 'التجديد', 'تصدير بياناتك']) expect(sec).toContain(w);
    expect(sec.replace(/<[^>]*>/g, ' ')).not.toMatch(/[0-9٠-٩]/);
  });
  it('escapes every value', () => {
    const evil = parsePlans(body({ modules: [{ id: 'clinic', status: 'OK', plans: [plan('x', { name: loc('<img src=x onerror=alert(1)>'), features: lines(['<script>1</script>']) })] }] }), 'en')!;
    const html = renderPlans(evil, 'en', L('en')); expect(html).not.toContain('<img src=x'); expect(html).not.toContain('<script>'); expect(html).toContain('&lt;img');
  });
  it('money formatting: whole numbers without decimals, decimals with two', () => {
    expect(formatMoney('499', 'EGP', 'en')).not.toMatch(/\./); expect(formatMoney('12.5', 'USD', 'en')).toMatch(/12\.50/);
  });
  it('catalog always has six entries in order', () => { expect(catalog({ market: null, modules: [] }).map((x) => x.id)).toEqual(['clinic', 'pharmacy', 'lab', 'radiology', 'dental', 'nurse']); });
});

describe('Arabic plural forms (CLDR) for 0, 1, 2, 3, 5, 10, 11, 100', () => {
  const forms = { zero: 'Z', one: 'O', two: 'T', few: 'F{n}', many: 'M{n}', other: 'X{n}' };
  it('selects the right category', () => { expect([0, 1, 2, 3, 5, 10, 11, 100].map((n) => plural(n, forms, 'ar'))).toEqual(['Z', 'O', 'T', 'F3', 'F5', 'F10', 'M11', 'X100']); });
  it('English has one and other', () => { expect([0, 1, 2, 5].map((n) => plural(n, { one: '{n} item', other: '{n} items' }, 'en'))).toEqual(['0 items', '1 item', '2 items', '5 items']); });
  it('falls back to other when a category has no form', () => { expect(plural(5, { other: 'k{n}' }, 'ar')).toBe('k5'); });
});

describe('the visitor choice in the address', () => {
  it('reads only known values and drops the rest', () => {
    expect(readSelection('?product=dental&plan=Pro&cadence=annual&country=eg&channel=Partner-1&ref=x')).toEqual({ product: 'dental', plan: 'pro', cadence: 'annual', country: 'EG', channel: 'partner-1' });
    expect(readSelection('?product=hospital&plan=<x>&cadence=weekly&country=EGY&channel=a b')).toEqual({});
    expect(readSelection('?plan=pro')).toEqual({});
  });
  it('writes it back and keeps every other parameter', () => {
    expect(writeSelection('?ref=a&utm_source=b', { product: 'clinic', plan: 'pro', cadence: 'annual', country: 'EG' })).toBe('?ref=a&utm_source=b&product=clinic&plan=pro&cadence=annual&country=EG');
    expect(writeSelection('?product=clinic&plan=pro&ref=a', {})).toBe('?ref=a'); expect(writeSelection('?product=clinic', {})).toBe('');
  });
});

describe('skeleton', () => {
  it('has a fixed footprint, no unfinished-state text and one screen-reader announcement', () => {
    const h = renderSkeleton(L('ar')); expect(h).toContain('data-plans-skeleton'); expect(h).not.toContain('قيد الإعداد'); expect(h.replace(/<[^>]*>/g, ' ')).not.toMatch(/\d/); expect((h.match(/role="status"/g) ?? []).length).toBe(1); expect(h).toContain('جارٍ تحميل الباقات');
  });
});

describe('mounting: the five states', () => {
  afterEach(() => { document.body.innerHTML = ''; });
  const host = () => { const h = document.createElement('div'); h.dataset.plans = ''; h.innerHTML = '<div data-plans-live aria-busy="true"></div>'; document.body.append(h); return h; };
  const mem = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };
  const page = (search = '') => { const s = { search, pathname: '/en/pricing/', hash: '' }; return { loc: s, hist: { replaceState: (_a: unknown, _b: string, url: string) => { const q = url.indexOf('?'); s.search = q < 0 ? '' : url.slice(q); } } }; };
  const ok = (b: unknown, delay = 0): typeof fetch => (async () => { if (delay) await new Promise((r) => setTimeout(r, delay)); return new Response(JSON.stringify(b), { status: 200 }); }) as unknown as typeof fetch;
  const run = (h: HTMLElement, f: typeof fetch, extra: Record<string, unknown> = {}, lang: 'ar' | 'en' = 'en') => { const p = page((extra.search as string) ?? ''); return { p, done: mountPlans(h, { endpoint: 'https://x/plans', lang, labels: L(lang), bind: bindTabs, fetchImpl: f, timeoutMs: 40, location: p.loc, history: p.hist, storage: mem(), ...extra }) }; };

  it('slow success: the skeleton is there first, nothing says "unfinished" or empty, then the plans replace it', async () => {
    const h = host(); const { done } = run(h, ok(body(), 25));
    await Promise.resolve();
    expect(h.dataset.state).toBe('loading'); expect(h.querySelector('[data-plans-skeleton]')).not.toBeNull(); expect(h.querySelector('[data-plans-empty]')).toBeNull(); expect(h.textContent).not.toContain('No plans');
    expect(await done).toBe('live'); expect(h.dataset.state).toBe('live'); expect(h.querySelector('[data-plans-skeleton]')).toBeNull(); expect(h.querySelectorAll('.plan').length).toBeGreaterThan(3);
    expect(h.querySelector('[data-plans-live]')!.hasAttribute('aria-busy')).toBe(false);
  });
  it('empty success: an honest empty state with the six products still offering a quote', async () => {
    const h = host(); const { done } = run(h, ok(body({ modules: [{ id: 'clinic', status: 'OK', plans: [] }, { id: 'pharmacy', status: 'OK', plans: [] }, { id: 'lab', status: 'OK', plans: [] }] })));
    expect(await done).toBe('empty'); expect(h.dataset.state).toBe('empty'); expect(h.querySelector('[data-plans-empty]')).not.toBeNull(); expect(h.querySelectorAll('[data-product-quote]').length).toBe(6); expect(h.textContent).not.toMatch(/\d{3,}/);
  });
  it('timeout and failure (error, bad status, bad body): a failed state with a retry button and a contact link, no price, sends no credentials or referrer', async () => {
    let init: RequestInit | undefined;
    const hang = ((_u: unknown, i?: RequestInit) => new Promise((_r, rej) => { init = i; i?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))); })) as unknown as typeof fetch;
    const cases: Array<[typeof fetch, string]> = [[(async () => { throw new TypeError('network'); }) as unknown as typeof fetch, 'error'], [(async () => new Response('x', { status: 503 })) as unknown as typeof fetch, 'error'], [ok({ contract: 'v2' }), 'error'], [hang, 'timeout']];
    for (const [f, reason] of cases) {
      const h = host(); const { done } = run(h, f);
      expect(await done).toBe('failed'); expect(h.dataset.state).toBe('failed'); expect(h.dataset.reason).toBe(reason);
      expect(h.querySelector('[data-plans-retry]')).not.toBeNull(); expect(h.querySelector('[data-plans-failed]')!.getAttribute('role')).toBe('alert'); expect(h.textContent).not.toMatch(/\d{2,}|EGP/);
    }
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' });
  });
  it('retry after a failure loads the plans (skeleton again in between)', async () => {
    let n = 0; const flaky = (async () => { n += 1; if (n === 1) throw new TypeError('network'); return new Response(JSON.stringify(body()), { status: 200 }); }) as unknown as typeof fetch;
    const h = host(); const { done } = run(h, flaky); expect(await done).toBe('failed');
    h.querySelector<HTMLButtonElement>('[data-plans-retry]')!.click(); expect(h.dataset.state).toBe('loading');
    await new Promise((r) => setTimeout(r, 10)); expect(h.dataset.state).toBe('live'); expect(h.querySelector('[data-plans-failed]')).toBeNull();
  });
  it('stale: a failure after an earlier good answer shows that answer with its time and a retry', async () => {
    const storage = mem(); const h1 = host(); await run(h1, ok(body()), { storage, now: () => new Date('2026-12-12T10:00:00Z') }).done; document.body.innerHTML = '';
    const h2 = host(); const { done } = run(h2, (async () => { throw new TypeError('down'); }) as unknown as typeof fetch, { storage });
    expect(await done).toBe('stale'); expect(h2.dataset.state).toBe('stale'); expect(h2.querySelector('[data-plans-stale]')!.textContent).toContain('may have changed'); expect(h2.querySelector('[data-plans-stale] [data-plans-retry]')).not.toBeNull(); expect(h2.querySelectorAll('.plan').length).toBeGreaterThan(3);
  });
  it('the billing-period switch changes the address and the pressed state; the period survives a reload', async () => {
    const storage = mem(); const h = host(); const { p, done } = run(h, ok(body()), { storage }); await done;
    h.querySelector<HTMLButtonElement>('[data-set-cadence="annual"]')!.click();
    expect(h.dataset.cadence).toBe('annual'); expect(p.loc.search).toBe('?cadence=annual'); expect(h.querySelector('[data-set-cadence="annual"]')!.getAttribute('aria-pressed')).toBe('true');
    document.body.innerHTML = ''; const h2 = host(); const r = run(h2, ok(body()), { search: p.loc.search, storage }); await r.done; expect(h2.dataset.cadence).toBe('annual');
  });
  it('choosing a plan is shown, written to the address and kept through a reload and a language change', async () => {
    const storage = mem(); const h = host(); let chosen: unknown = 'unset'; const { p, done } = run(h, ok(body(), 0), { storage, search: '?ref=ad1&channel=partner', onSelect: (c: unknown) => { chosen = c; } }); await done;
    h.querySelector<HTMLButtonElement>('[data-plan="clinic-pro"] [data-select-plan]')!.click();
    const strip = h.querySelector<HTMLElement>('[data-plan-selection]')!;
    expect(strip.hidden).toBe(false); expect(strip.textContent).toContain('Clinic'); expect(strip.textContent).toContain('PRO'); expect(strip.textContent).toContain('Monthly'); expect(strip.textContent).toContain('Egypt');
    expect(p.loc.search).toBe('?ref=ad1&channel=partner&product=clinic&plan=pro&cadence=monthly&country=EG'); expect(chosen).toMatchObject({ product: 'clinic', plan: 'pro' });
    expect(h.querySelector('[data-plan="clinic-pro"] [data-select-plan]')!.getAttribute('aria-pressed')).toBe('true');
    // language change: the address is carried to the other page; that page restores the same choice (Arabic names)
    document.body.innerHTML = ''; const ar = host(); const r = run(ar, ok(body()), { search: p.loc.search, storage: mem() }, 'ar'); await r.done;
    expect(ar.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(false); expect(ar.querySelector('[data-plan="clinic-pro"] [data-select-plan]')!.getAttribute('aria-pressed')).toBe('true');
    expect(ar.querySelector('[data-plan-selection]')!.textContent).toContain('ع PRO');
    // clearing
    ar.querySelector<HTMLButtonElement>('[data-selection-clear]')!.click(); expect(r.p.loc.search).toBe('?ref=ad1&channel=partner&cadence=monthly&country=EG'); expect(ar.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true);
  });
  it('return after signing in: a choice kept in the tab survives an address without it', async () => {
    const storage = mem(); const h = host(); const r = run(h, ok(body()), { storage }); await r.done; h.querySelector<HTMLButtonElement>('[data-plan="clinic-lite"] [data-select-plan]')!.click();
    document.body.innerHTML = ''; const h2 = host(); await run(h2, ok(body()), { storage, search: '' }).done;
    expect(h2.querySelector('[data-plan="clinic-lite"] [data-select-plan]')!.getAttribute('aria-pressed')).toBe('true');
  });
  it('a plan that is gone, a quote-only plan and a made-up plan are never selected; the visitor is told', async () => {
    for (const search of ['?product=clinic&plan=gold', '?product=clinic&plan=enterprise', '?product=dental&plan=pro']) {
      const h = host(); const r = run(h, ok(body()), { search }); await r.done;
      const strip = h.querySelector<HTMLElement>('[data-plan-selection]')!; expect(strip.dataset.state).toBe('gone'); expect(strip.textContent).toContain('no longer available'); expect(r.p.loc.search).not.toContain('plan=');
      expect(h.querySelector('[aria-pressed="true"][data-select-plan]')).toBeNull(); document.body.innerHTML = '';
    }
  });
  it('a deep link names the product tab, and a country other than the answer\'s market is noted', async () => {
    const h = host(); await run(h, ok(body()), { search: '?product=pharmacy&country=SA' }).done;
    expect(h.querySelector('#ptab-pharmacy')!.getAttribute('aria-selected')).toBe('true'); expect(h.querySelector('[data-country-note]')).not.toBeNull();
  });
  it('bindTabs switches panels and wraps with the arrow keys', async () => {
    const h = host(); await run(h, ok(body())).done;
    const tabs = [...h.querySelectorAll<HTMLButtonElement>('[role=tab]')]; expect(tabs).toHaveLength(6);
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true'); expect(h.querySelector<HTMLElement>('#ppanel-pharmacy')!.hidden).toBe(false); expect(h.querySelector<HTMLElement>('#ppanel-clinic')!.hidden).toBe(true);
  });
});
