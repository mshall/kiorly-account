// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { mountPlans, type PlansLabels } from '../src/plans';
import { bindTabs } from '../src/tabs';
import { PLANS } from '../src/content';
import { forgetKey, fingerprint, keyFor, payloadFingerprint, IDEM_KEY, IDEM_TTL_MS } from '../src/idem';
import type { CommercialPayload } from '../src/commercial';

const L = (l: 'ar' | 'en'): PlansLabels => { const P = PLANS; return {
  tabs: P.tabs[l], modules: P.modules[l], tbd: P.tbd[l], quote: P.quote[l], noCadence: P.noCadence[l], ask: P.ask[l], choose: P.choose[l], chosen: P.chosen[l], includes: P.includes[l], free: P.free[l], unavailable: P.unavailable[l], marketNote: P.marketNote[l],
  loading: P.loading[l], emptyAll: P.emptyAll[l], failed: P.failed[l], timedOut: P.timedOut[l], retry: P.retry[l], stale: P.stale[l], contact: P.contact[l], cadenceLabel: P.cadenceLabel[l], monthly: P.monthly[l], annual: P.annual[l], effective: P.effective[l], saving: P.saving[l],
  perMonth: P.perMonth[l], perYear: P.perYear[l], perClinic: P.perClinic[l], perClinician: P.perClinician[l], perPharmacy: P.perPharmacy[l], perLab: P.perLab[l], perCentre: P.perCentre[l], perPractice: P.perPractice[l], perNursing: P.perNursing[l],
  included: P.included[l], extra: P.extra[l], noPlans: P.noPlans[l], more: P.more[l], compare: P.compare[l], feature: P.feature[l], yes: P.yes[l], no: P.no[l], chargesTitle: P.chargesTitle[l], chargesLead: P.chargesLead[l], chargesValue: P.chargesValue[l], charges: P.charges[l],
    selectedTitle: P.selectedTitle[l], continue: P.continue[l], clear: P.clear[l], gone: P.gone[l], countryNote: P.countryNote[l], offerNew: P.offerNew[l],
    enterCost: P.enterCost[l], maxViable: P.maxViable[l], quoteOnlyLead: P.quoteOnlyLead[l] }; };
const loc = (en: string) => ({ en, ar: `ع ${en}` });
const price = (interval: string, amount: string) => ({ interval, unit: 'PER_TENANT', amount, currency: 'EGP', includedClinicians: 1, extraClinicianAmount: null });
const plan = (id: string, prices: unknown[] = [], o: Record<string, unknown> = {}) => ({ id, name: loc(id.toUpperCase()), summary: null, limits: { en: [], ar: [] }, features: { en: ['F'], ar: ['ع F'] }, priceStatus: prices.length ? 'SET' : 'TO_BE_ANNOUNCED', prices, ...o });
const body = (o: Record<string, unknown> = {}) => ({
  contract: 'kiorly.public-plans.v1', generatedAt: 'x', market: { code: 'EG', currency: 'EGP' }, catalogRevision: 'abcdef0123456789', expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  modules: [
    { id: 'clinic', status: 'OK', plans: [plan('lite', [price('MONTHLY', '699'), price('ANNUAL', '6990')]), plan('pro', [price('MONTHLY', '1599'), price('ANNUAL', '15990')])] },
    { id: 'pharmacy', status: 'OK', plans: [plan('lite', [price('MONTHLY', '499')])] }, { id: 'lab', status: 'OK', plans: [] },
  ], ...o,
});
const host = () => { const h = document.createElement('div'); h.dataset.plans = ''; h.innerHTML = '<div data-plans-live aria-busy="true"></div>'; document.body.append(h); return h; };
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }; };
const page = (search = '') => { const s = { search, pathname: '/ar/pricing/', hash: '' }; return { loc: s, hist: { replaceState: (_a: unknown, _b: string, url: string) => { const q = url.indexOf('?'); s.search = q < 0 ? '' : url.slice(q); } } }; };
const ok = (b: unknown): typeof fetch => (async () => new Response(JSON.stringify(b), { status: 200 })) as unknown as typeof fetch;
const mount = (h: HTMLElement, f: typeof fetch, extra: Record<string, unknown> = {}, lang: 'ar' | 'en' = 'ar') => { const p = page((extra.search as string) ?? ''); return { p, done: mountPlans(h, { endpoint: 'https://x/plans', lang, labels: L(lang), bind: bindTabs, fetchImpl: f, timeoutMs: 200, location: p.loc, history: p.hist, storage: null, ...extra } as never) }; };
const tab = (h: HTMLElement, id: string) => h.querySelector<HTMLButtonElement>(`#ptab-${id}`)!.click();
afterEach(() => { document.body.innerHTML = ''; });

describe('the reported reproduction (03.1): annual clinic Solo, language round trip, then nursing', () => {
  it('after switching to nursing the old clinic plan, summary and address entry are gone and the quote is about nursing', async () => {
    const storage = mem(); let sent: CommercialPayload | null = null; const products: string[] = [];
    const h = host(); const r = mount(h, ok(body()), { storage, search: '?product=clinic&plan=lite&cadence=annual&country=EG', onCommercial: (c: CommercialPayload | null) => { sent = c; }, onProduct: (p: string) => products.push(p) }); await r.done;
    expect(h.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(false); expect(sent).toMatchObject({ product: 'clinic', plan: 'lite', cadence: 'annual', intent: 'subscription' });
    // language switch and back (the address carries the choice; a new mount reads it)
    document.body.innerHTML = ''; const en = host(); const r2 = mount(en, ok(body()), { storage, search: r.p.loc.search }, 'en'); await r2.done;
    document.body.innerHTML = ''; const h2 = host(); const r3 = mount(h2, ok(body()), { storage, search: r2.p.loc.search, onCommercial: (c: CommercialPayload | null) => { sent = c; }, onProduct: (p: string) => products.push(p) }); await r3.done;
    expect(h2.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(false);
    tab(h2, 'nurse');
    const strip = h2.querySelector<HTMLElement>('[data-plan-selection]')!;
    expect(strip.hidden).toBe(true); expect(h2.querySelector('[aria-pressed="true"][data-select-plan]')).toBeNull();
    expect(r3.p.loc.search).toContain('product=nurse'); expect(r3.p.loc.search).not.toContain('plan='); expect(r3.p.loc.search).toContain('cadence=annual'); // PRICE-01: the period is the visitor's, kept
    expect(sent).toMatchObject({ product: 'nurse', plan: null, cadence: null, intent: 'quote' });
    expect(products.at(-1)).toBe('nurse');
    // and back to a published sector: nothing chosen there, nothing sent
    tab(h2, 'clinic'); expect(h2.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true); expect(sent).toBeNull();
  });
  it('03.2: deep link product=nurse&country=EG keeps nurse (not clinic); clinic Solo survives EN↔AR when plan is in the address', async () => {
    const storage = mem();
    const h = host(); const rNurse = mount(h, ok(body()), { storage, search: '?product=nurse&country=EG' }); await rNurse.done;
    expect(rNurse.p.loc.search).toContain('product=nurse'); expect(h.querySelector('#ptab-nurse')!.getAttribute('aria-selected')).toBe('true');
    expect(h.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true);
    document.body.innerHTML = '';
    const en = host(); const r = mount(en, ok(body()), { storage, search: '?product=clinic&plan=lite&cadence=annual&country=EG' }, 'en'); await r.done;
    expect(en.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(false);
    document.body.innerHTML = '';
    const back = host(); const rBack = mount(back, ok(body()), { storage, search: r.p.loc.search }, 'ar'); await rBack.done;
    expect(back.querySelector('[data-plan="clinic-lite"] [data-select-plan]')!.getAttribute('aria-pressed')).toBe('true');
    const price = back.querySelector('[data-plan="clinic-lite"] .plan-price')!.textContent ?? '';
    expect(price.replace(/\s/g, '')).toMatch(/699|٦٩٩/);
  });

  it('a stale plan from another product never appears in the summary when the visible tab has moved on (founder repro guard)', async () => {
    let sent: CommercialPayload | null = null;
    const h = host(); const r = mount(h, ok(body()), { search: '?product=clinic&plan=lite&cadence=annual&country=EG', onCommercial: (c: CommercialPayload | null) => { sent = c; } }); await r.done;
    // simulate a desynced state: nursing tab selected while a clinic plan row is still in the address
    h.querySelector<HTMLButtonElement>('#ptab-nurse')!.click();
    expect(h.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true);
    expect(r.p.loc.search).toContain('product=nurse'); expect(r.p.loc.search).not.toContain('plan=lite');
    expect(sent).toMatchObject({ product: 'nurse', plan: null, cadence: null, intent: 'quote' });
  });

  it('a chosen plan is never shown under another product tab, whatever the order of switches', async () => {
    const h = host(); await mount(h, ok(body())).done;
    h.querySelector<HTMLButtonElement>('[data-plan="clinic-pro"] [data-select-plan]')!.click();
    for (const id of ['lab', 'radiology', 'dental', 'nurse', 'pharmacy', 'clinic'] as const) {
      tab(h, id);
      expect(h.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true); expect(h.querySelector('[aria-pressed="true"][data-select-plan]')).toBeNull();
    }
  });
  it('PRICE-01: the annual period survives a switch to a monthly-only product and back', async () => {
    const h = host(); const r = mount(h, ok(body())); await r.done;
    h.querySelector<HTMLButtonElement>('[data-set-cadence="annual"]')!.click(); expect(r.p.loc.search).toContain('cadence=annual');
    tab(h, 'pharmacy'); expect(r.p.loc.search).toContain('cadence=annual'); // pharmacy publishes monthly only: no plan can be chosen annually, the period stays
    tab(h, 'clinic'); expect(r.p.loc.search).toContain('cadence=annual');
  });
  it('T17 refresh and a shared URL: clinic annual then nursing, back, monthly/annual — incompatible prices clear atomically', async () => {
    const storage = mem(); let sent: CommercialPayload | null = null;
    const h = host(); const r = mount(h, ok(body()), { storage, search: '?product=clinic&plan=lite&cadence=annual&country=EG', onCommercial: (c: CommercialPayload | null) => { sent = c; } }); await r.done;
    expect(sent).toMatchObject({ product: 'clinic', plan: 'lite', cadence: 'annual', intent: 'subscription' });
    document.body.innerHTML = '';
    const refreshed = host(); const r2 = mount(refreshed, ok(body()), { storage, search: r.p.loc.search, onCommercial: (c: CommercialPayload | null) => { sent = c; } }); await r2.done;
    expect(sent).toMatchObject({ product: 'clinic', plan: 'lite', cadence: 'annual' });
    tab(refreshed, 'nurse');
    expect(sent).toMatchObject({ product: 'nurse', plan: null, cadence: null, intent: 'quote' });
    expect(r2.p.loc.search).toContain('product=nurse'); expect(r2.p.loc.search).not.toContain('plan=lite'); expect(r2.p.loc.search).toContain('cadence=annual');
    const shared = r2.p.loc.search;
    document.body.innerHTML = '';
    const other = host(); const r3 = mount(other, ok(body()), { storage: mem(), search: shared, onCommercial: (c: CommercialPayload | null) => { sent = c; } }); await r3.done;
    expect(sent).toMatchObject({ product: 'nurse', plan: null, cadence: null, intent: 'quote' });
    expect(other.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true);
    tab(other, 'clinic'); expect(sent).toBeNull(); expect(other.querySelector('[aria-pressed="true"][data-select-plan]')).toBeNull();
    other.querySelector<HTMLButtonElement>('[data-set-cadence="monthly"]')!.click();
    other.querySelector<HTMLButtonElement>('[data-plan="clinic-lite"] [data-select-plan]')!.click();
    expect(sent).toMatchObject({ product: 'clinic', plan: 'lite', cadence: 'monthly', intent: 'subscription' });
    other.querySelector<HTMLButtonElement>('[data-set-cadence="annual"]')!.click();
    expect(sent).toMatchObject({ cadence: 'annual', plan: 'lite' });
    tab(other, 'nurse'); expect(sent).toMatchObject({ product: 'nurse', plan: null, cadence: null, intent: 'quote' });
  });
  it('a quote request for a quote-only sector asks about that sector and carries no subscription', async () => {
    let sent: CommercialPayload | null = null; const h = host(); await mount(h, ok(body()), { onCommercial: (c: CommercialPayload | null) => { sent = c; } }).done;
    h.querySelector<HTMLButtonElement>('[data-plan="clinic-lite"] [data-select-plan]')!.click(); expect(sent).toMatchObject({ plan: 'lite' });
    tab(h, 'dental'); h.querySelector<HTMLElement>('#ppanel-dental [data-join-module="DENTAL"]')!.click();
    expect(sent).toMatchObject({ product: 'dental', plan: null, cadence: null, intent: 'quote' });
  });
});

describe('responses, expiry, tabs, refusals', () => {
  it('a slow older answer that arrives after a newer one is ignored', async () => {
    const h = host(); const stale = body({ catalogRevision: '1111111111111111' }); const fresh = body({ catalogRevision: '2222222222222222' });
    let calls = 0; let release!: (r: Response) => void;
    const f = (async (_u: unknown, i?: RequestInit) => { calls++; if (calls === 1) return new Promise<Response>((res, rej) => { release = res; i?.signal?.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))); }); return new Response(JSON.stringify(fresh), { status: 200 }); }) as unknown as typeof fetch;
    let sent: CommercialPayload | null = null; const r = mount(h, f, { search: '?product=clinic&plan=lite&cadence=monthly', onCommercial: (c: CommercialPayload | null) => { sent = c; } });
    await Promise.resolve(); document.dispatchEvent(new CustomEvent('kx-commercial-refused', { detail: { code: 'CATALOG_STALE' } })); // a refusal starts a newer load while the first is in flight
    await new Promise((x) => setTimeout(x, 10)); expect(sent).toMatchObject({ catalogRevision: '2222222222222222' });
    release(new Response(JSON.stringify(stale), { status: 200 })); await new Promise((x) => setTimeout(x, 10)); await r.done;
    expect(sent).toMatchObject({ catalogRevision: '2222222222222222' }); expect(h.dataset.state).toBe('live');
  });
  it('an expired catalogue reloads the prices itself; a plan that left is dropped with a message and nothing stale is sent', async () => {
    const h = host(); let n = 0; let sent: CommercialPayload | null = null;
    const f = (async () => { n++; return new Response(JSON.stringify(n === 1 ? body({ expiresAt: new Date(Date.now() + 1100).toISOString() }) : body({ catalogRevision: '3333333333333333', modules: [{ id: 'clinic', status: 'OK', plans: [plan('pro', [price('MONTHLY', '1599')])] }] })), { status: 200 }); }) as unknown as typeof fetch;
    await mount(h, f, { search: '?product=clinic&plan=lite&cadence=monthly', onCommercial: (c: CommercialPayload | null) => { sent = c; } }).done;
    expect(sent).toMatchObject({ plan: 'lite', catalogRevision: 'abcdef0123456789' });
    await new Promise((x) => setTimeout(x, 1500));
    expect(n).toBe(2); expect(h.querySelector<HTMLElement>('[data-plan-selection]')!.dataset.state).toBe('gone'); expect(sent).toBeNull();
  });
  it('a refusal from the platform reloads the prices and keeps the visitor choice only if it still fits', async () => {
    let n = 0; const h = host();
    const f = (async () => { n++; return new Response(JSON.stringify(body({ catalogRevision: n === 1 ? 'abcdef0123456789' : '4444444444444444' })), { status: 200 }); }) as unknown as typeof fetch;
    let sent: CommercialPayload | null = null; await mount(h, f, { search: '?product=clinic&plan=pro&cadence=annual', onCommercial: (c: CommercialPayload | null) => { sent = c; } }).done;
    document.dispatchEvent(new CustomEvent('kx-commercial-refused', { detail: { code: 'CATALOG_STALE' } })); await new Promise((x) => setTimeout(x, 20));
    expect(n).toBe(2); expect(sent).toMatchObject({ plan: 'pro', cadence: 'annual', catalogRevision: '4444444444444444' });
  });
  it('two tabs are two independent transactions: each keeps its own choice', async () => {
    const a = host(); const ra = mount(a, ok(body()), { storage: mem(), search: '?product=clinic&plan=lite&cadence=monthly' }); await ra.done;
    document.body.innerHTML = ''; const b = host(); const rb = mount(b, ok(body()), { storage: mem(), search: '?product=pharmacy&plan=lite&cadence=monthly' }); await rb.done;
    expect(ra.p.loc.search).toContain('product=clinic'); expect(rb.p.loc.search).toContain('product=pharmacy');
    b.querySelector<HTMLButtonElement>('#ptab-nurse')!.click(); expect(ra.p.loc.search).toContain('product=clinic');
  });
  it('a saved draft older than half an hour is not used; a fresh one is', async () => {
    const old = mem(); old.setItem('kiorly-plan-choice', JSON.stringify({ product: 'clinic', plan: 'pro', cadence: 'annual', at: new Date(Date.now() - 31 * 60_000).toISOString() }));
    const h1 = host(); await mount(h1, ok(body()), { storage: old }).done; expect(h1.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(true);
    document.body.innerHTML = ''; const fresh = mem(); fresh.setItem('kiorly-plan-choice', JSON.stringify({ product: 'clinic', plan: 'pro', cadence: 'annual', at: new Date().toISOString() }));
    const h2 = host(); await mount(h2, ok(body()), { storage: fresh }).done; expect(h2.querySelector<HTMLElement>('[data-plan-selection]')!.hidden).toBe(false);
  });
  it('a catalogue without a revision (an older platform) sends no selection at all', async () => {
    let sent: CommercialPayload | null | 'unset' = 'unset'; const h = host();
    await mount(h, ok(body({ catalogRevision: undefined, expiresAt: undefined })), { search: '?product=clinic&plan=lite&cadence=monthly', onCommercial: (c: CommercialPayload | null) => { sent = c; } }).done; expect(sent).toBeNull();
  });
});

describe('one key per logical submission, shared between tabs', () => {
  const payload = (o: Record<string, unknown> = {}) => ({ source: 'kiorly-site', submittedAt: '2026-12-12T10:00:00Z', phone: '+201001234567', providerType: 'CLINIC', commercial: { product: 'clinic', plan: 'lite', cadence: 'annual', expiresAt: '2026-12-12T10:15:00Z', catalogRevision: 'abcdef0123456789' }, ...o });
  const now = new Date('2026-12-12T10:00:00Z');
  it('the same choice in a second tab or after a reload reuses the key; a different choice does not', () => {
    const s = mem(); let i = 0; const make = () => `key-0000000${++i}`;
    const k1 = keyFor(s, payloadFingerprint(payload()), now, make);
    const k2 = keyFor(s, payloadFingerprint(payload({ submittedAt: '2026-12-12T10:00:09Z', commercial: { product: 'clinic', plan: 'lite', cadence: 'annual', expiresAt: '2026-12-12T10:14:00Z', catalogRevision: 'abcdef0123456789' } })), new Date(now.getTime() + 9000), make);
    expect(k2).toBe(k1);
    expect(keyFor(s, payloadFingerprint(payload({ commercial: { product: 'nurse', plan: null, cadence: null, catalogRevision: 'abcdef0123456789' } })), now, make)).not.toBe(k1);
  });
  it('the key expires, is forgotten after a send or a refusal, and a damaged store never breaks a send', () => {
    const s = mem(); const fp = payloadFingerprint(payload()); const k = keyFor(s, fp, now, () => 'key-aaaaaaaa');
    expect(keyFor(s, fp, new Date(now.getTime() + IDEM_TTL_MS + 1), () => 'key-bbbbbbbb')).toBe('key-bbbbbbbb');
    forgetKey(s); expect(s.m.has(IDEM_KEY)).toBe(false); expect(keyFor(s, fp, now, () => 'key-cccccccc')).toBe('key-cccccccc'); expect(k).toBe('key-aaaaaaaa');
    s.setItem(IDEM_KEY, '{'); expect(keyFor(s, fp, now, () => 'key-dddddddd')).toBe('key-dddddddd');
    expect(keyFor(null, fp, now, () => 'key-eeeeeeee')).toBe('key-eeeeeeee');
    expect(fingerprint({ a: 1 })).toBe(fingerprint({ a: 1 })); expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });
  it('the fingerprint never contains the phone number in the clear', () => { expect(fingerprint({ phone: '+201001234567' })).not.toContain('201001234567'); });
});

describe('offers on the page (09)', () => {
  const offer = (o: Record<string, unknown> = {}) => ({ id: 'ofr_abc123', kind: 'PERCENT_OFF', value: 1000, currency: null, label: { en: 'Launch offer', ar: 'عرض الإطلاق' }, scope: { countries: ['EG'], currencies: [], sectors: ['clinic'], channels: [], plans: ['lite'], periods: ['annual'] }, effectiveFrom: '2026-12-01T00:00:00Z', effectiveTo: null, appliesTo: 'NEW_SUBSCRIPTIONS', ...o });
  it('shows the offer on the plan and period it covers, computed from the published price, for new subscribers only; the plan price itself is unchanged', async () => {
    const h = host(); await mount(h, ok(body({ offers: [offer()] })), {}, 'en').done;
    const lite = h.querySelector('[data-plan="clinic-lite"] .cad-annual')!; expect(lite.querySelector('[data-offer]')!.textContent).toMatch(/Launch offer.*6,291.*for new subscribers only/); expect(lite.querySelector('.plan-price')!.textContent).toMatch(/6,990/);
    expect(h.querySelector('[data-plan="clinic-lite"] .cad-monthly [data-offer]')).toBeNull(); expect(h.querySelector('[data-plan="clinic-pro"] [data-offer]')).toBeNull();
  });
  it('a channel-limited offer shows only for that channel, and the channel travels with the selection', async () => {
    const o = offer({ scope: { countries: [], currencies: [], sectors: [], channels: ['partner-1'], plans: [], periods: [] } }); let sent: CommercialPayload | null = null;
    const a = host(); await mount(a, ok(body({ offers: [o] })), {}, 'en').done; expect(a.querySelector('[data-offer]')).toBeNull();
    document.body.innerHTML = ''; const b = host(); await mount(b, ok(body({ offers: [o] })), { search: '?channel=partner-1&product=clinic&plan=lite&cadence=monthly', onCommercial: (c: CommercialPayload | null) => { sent = c; } }, 'en').done;
    expect(b.querySelector('[data-offer]')).not.toBeNull(); expect(sent).toMatchObject({ plan: 'lite', channel: 'partner-1' });
  });
  it('a malformed offer is dropped, never shown', async () => {
    const h = host(); await mount(h, ok(body({ offers: [offer({ value: -5 }), offer({ kind: 'FREE' }), { nonsense: true }] })), {}, 'en').done; expect(h.querySelector('[data-offer]')).toBeNull();
  });
});
