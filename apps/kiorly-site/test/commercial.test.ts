import { describe, expect, it } from 'vitest';
import { askQuote, choosePlan, clearSelection, DRAFT_TTL_MS, emptySelection, fromQuery, isExpired, latestOnly, parseDraft, reconcile, resolveInitial, serializeDraft, setPeriod, switchProduct, toPayload, toQuery, type Catalog, type Selection } from '../src/commercial';
import { parsePlans, PRODUCT_IDS, type ProductId } from '../src/plans';

const loc = (en: string) => ({ en, ar: `ع ${en}` });
const price = (interval: 'MONTHLY' | 'ANNUAL', amount: string) => ({ interval, unit: 'PER_TENANT', amount, currency: 'EGP', includedClinicians: 1, extraClinicianAmount: null });
const plan = (id: string, prices: unknown[] = [], o: Record<string, unknown> = {}) => ({ id, name: loc(id), summary: null, limits: { en: [], ar: [] }, features: { en: ['f'], ar: ['ع f'] }, priceStatus: prices.length ? 'SET' : 'TO_BE_ANNOUNCED', prices, ...o });
const NOW = new Date('2026-12-12T10:00:00Z');
const body = (o: Record<string, unknown> = {}) => ({
  contract: 'kiorly.public-plans.v1', generatedAt: NOW.toISOString(), market: { code: 'EG', currency: 'EGP' }, catalogRevision: 'abcdef0123456789', expiresAt: new Date(NOW.getTime() + 15 * 60_000).toISOString(),
  modules: [
    { id: 'clinic', status: 'OK', plans: [plan('lite', [price('MONTHLY', '699'), price('ANNUAL', '6990')]), plan('pro', [price('MONTHLY', '1599'), price('ANNUAL', '15990')]), plan('enterprise', [], { quoteOnly: true, priceStatus: 'QUOTE' })] },
    { id: 'pharmacy', status: 'OK', plans: [plan('lite', [price('MONTHLY', '499')])] }, // monthly only
    { id: 'lab', status: 'OK', plans: [] },
  ],
  ...o,
});
const cat = (o: Record<string, unknown> = {}): Catalog => { const m = parsePlans(body(o), 'en')!; return { model: m, revision: m.revision ?? null, expiresAt: m.expiresAt ?? null }; };

describe('one commercial selection', () => {
  it('the catalogue answer carries its revision and expiry; an older platform without them still parses', () => {
    expect(cat().revision).toBe('abcdef0123456789'); expect(cat().expiresAt).toBeTruthy();
    const old = parsePlans({ ...body(), catalogRevision: undefined, expiresAt: undefined }, 'en')!; expect(old.revision).toBeNull(); expect(old.expiresAt).toBeNull();
    expect(parsePlans(body({ catalogRevision: 'not-hex' }), 'en')!.revision).toBeNull();
  });

  it('all 30 ordered switches between the six sectors: plan, summary price and intent never follow the product', () => {
    const c = cat(); let n = 0;
    for (const from of PRODUCT_IDS) for (const to of PRODUCT_IDS) {
      if (from === to) continue; n++;
      // a published selection in the old sector (where one exists), a quote request elsewhere
      const start: Selection = from === 'clinic' ? choosePlan(emptySelection(c, 'clinic'), 'clinic', 'pro', c, 'annual') : from === 'pharmacy' ? choosePlan(emptySelection(c, 'pharmacy'), 'pharmacy', 'lite', c, 'monthly') : askQuote(emptySelection(c, from), from, c);
      const next = switchProduct(start, to, c);
      expect(next.product).toBe(to); expect(next.plan).toBeNull();
      const published = to === 'clinic' || to === 'pharmacy';
      expect(next.intent).toBe(published ? 'subscription' : 'quote'); // a quote-only sector never inherits a subscription; a published one starts at "nothing chosen"
      // billing period kept only when the new sector publishes it
      if (start.cadence === 'annual') expect(next.cadence).toBe(to === 'clinic' ? 'annual' : null);
      if (start.cadence === 'monthly') expect(next.cadence).toBe(published ? 'monthly' : null);
      // nothing to send until a plan is chosen in a published sector; a quote sector sends a quote with no plan
      const sent = toPayload(next, c, NOW);
      if (published) expect(sent).toBeNull(); else expect(sent).toMatchObject({ product: to, plan: null, cadence: null, intent: 'quote' });
    }
    expect(n).toBe(30);
  });
  it('published to quote and quote to published, in both billing periods', () => {
    const c = cat();
    for (const period of ['monthly', 'annual'] as const) {
      const pub = choosePlan(emptySelection(c, 'clinic'), 'clinic', 'lite', c, period);
      expect(toPayload(pub, c, NOW)).toMatchObject({ product: 'clinic', plan: 'lite', cadence: period, intent: 'subscription', catalogRevision: 'abcdef0123456789' });
      const quote = switchProduct(pub, 'dental', c);
      expect(toPayload(quote, c, NOW)).toMatchObject({ product: 'dental', plan: null, cadence: null, intent: 'quote' });
      const back = switchProduct(quote, 'clinic', c);
      expect(back.plan).toBeNull(); expect(toPayload(back, c, NOW)).toBeNull();
    }
  });
  it('a plan that is not subscribable, belongs to another product or lacks the period is refused: the selection does not change', () => {
    const c = cat(); const s = emptySelection(c, 'clinic');
    expect(choosePlan(s, 'clinic', 'enterprise', c)).toBe(s); expect(choosePlan(s, 'clinic', 'gold', c)).toBe(s); expect(choosePlan(s, 'dental', 'lite', c)).toBe(s);
    expect(choosePlan(s, 'pharmacy', 'lite', c, 'annual')).toBe(s);
    const paused = cat({ modules: [{ id: 'clinic', status: 'UNAVAILABLE', plans: [plan('lite', [price('MONTHLY', '699')])] }] });
    expect(choosePlan(emptySelection(paused, 'clinic'), 'clinic', 'lite', paused)).toMatchObject({ plan: null });
    expect(emptySelection(paused, 'clinic').intent).toBe('quote'); // a paused product is asked about, not subscribed to
  });
  it('switching the billing period drops a plan that does not offer it instead of repricing it', () => {
    const c = cat(); const s = choosePlan(emptySelection(c, 'pharmacy'), 'pharmacy', 'lite', c, 'monthly');
    expect(setPeriod(s, 'annual', c)).toMatchObject({ plan: null, cadence: 'annual', intent: 'subscription' });
    const k = choosePlan(emptySelection(c, 'clinic'), 'clinic', 'lite', c, 'monthly'); expect(setPeriod(k, 'annual', c)).toMatchObject({ plan: 'lite', cadence: 'annual' });
  });
  it('clearing keeps the product and drops everything else', () => {
    const c = cat(); const s = choosePlan(emptySelection(c, 'clinic'), 'clinic', 'pro', c, 'annual');
    expect(clearSelection(s, c)).toMatchObject({ product: 'clinic', plan: null, cadence: null });
  });
});

describe('precedence: deep link, saved draft, defaults', () => {
  const draft = (o: Partial<Selection> = {}): Selection => ({ ...choosePlan(emptySelection(cat(), 'pharmacy'), 'pharmacy', 'lite', cat(), 'monthly'), ...o });
  const at = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
  it('a valid deep link wins over a draft; the draft wins over the defaults', () => {
    const c = cat();
    expect(resolveInitial({ deepLink: { product: 'clinic', plan: 'pro', cadence: 'annual' }, draft: draft(), draftSavedAt: at(1000) }, c, NOW)).toMatchObject({ from: 'deeplink', selection: { product: 'clinic', plan: 'pro', cadence: 'annual' } });
    expect(resolveInitial({ deepLink: {}, draft: draft(), draftSavedAt: at(1000) }, c, NOW)).toMatchObject({ from: 'draft', selection: { product: 'pharmacy', plan: 'lite' } });
    expect(resolveInitial({ deepLink: {}, draft: null }, c, NOW)).toMatchObject({ from: 'default', selection: { product: 'clinic', plan: null } });
  });
  it('a stale link: unknown plan or unsupported period is dropped while the product stays; an unknown product or another country voids it', () => {
    const c = cat();
    expect(resolveInitial({ deepLink: { product: 'clinic', plan: 'gold' }, draft: null }, c, NOW)).toMatchObject({ selection: { product: 'clinic', plan: null }, notes: ['plan'] });
    expect(resolveInitial({ deepLink: { product: 'pharmacy', plan: 'lite', cadence: 'annual' }, draft: null }, c, NOW)).toMatchObject({ selection: { product: 'pharmacy', plan: 'lite', cadence: 'monthly' }, notes: ['cadence'] });
    expect(resolveInitial({ deepLink: { product: 'dental', plan: 'pro' }, draft: null }, c, NOW).selection).toMatchObject({ product: 'dental', plan: null, intent: 'quote' });
    expect(resolveInitial({ deepLink: { product: 'hospital' }, draft: draft(), draftSavedAt: at(1000) }, c, NOW).from).toBe('draft');
    const sa = resolveInitial({ deepLink: { product: 'clinic', plan: 'pro', country: 'SA' }, draft: null }, c, NOW); expect(sa.notes).toContain('country'); expect(sa.selection.plan).toBeNull();
  });
  it('conflicting drafts: expired, other country, a plan that left the catalogue, a product now paused', () => {
    const c = cat();
    expect(resolveInitial({ deepLink: {}, draft: draft(), draftSavedAt: at(DRAFT_TTL_MS + 1) }, c, NOW)).toMatchObject({ from: 'default', notes: ['draft-stale'] });
    expect(resolveInitial({ deepLink: {}, draft: draft({ country: 'SA' }), draftSavedAt: at(1000) }, c, NOW).from).toBe('default');
    const gone = cat({ modules: [{ id: 'pharmacy', status: 'OK', plans: [plan('basic', [price('MONTHLY', '300')])] }] });
    expect(resolveInitial({ deepLink: {}, draft: draft(), draftSavedAt: at(1000) }, gone, NOW)).toMatchObject({ from: 'draft', notes: ['draft-plan'], selection: { product: 'pharmacy', plan: null } });
    const paused = cat({ modules: [{ id: 'pharmacy', status: 'UNAVAILABLE', plans: [plan('lite', [price('MONTHLY', '499')])] }] });
    expect(resolveInitial({ deepLink: {}, draft: draft(), draftSavedAt: at(1000) }, paused, NOW).selection).toMatchObject({ plan: null, intent: 'quote', cadence: null });
  });
  it('a changed revision is adopted by reconcile; a price change does not silently keep an old revision', () => {
    const c = cat({ catalogRevision: '1111111111111111' }); const old = { ...draft(), catalogRevision: 'abcdef0123456789' };
    expect(reconcile(old, c).selection.catalogRevision).toBe('1111111111111111');
  });
  it('the address round-trips and the draft survives storage, locale changes and damage', () => {
    const c = cat(); const s = choosePlan(emptySelection(c, 'clinic'), 'clinic', 'pro', c, 'annual');
    expect(fromQuery(`?${new URLSearchParams(Object.entries(toQuery(s)).filter(([, v]) => v) as [string, string][])}`)).toMatchObject({ product: 'clinic', plan: 'pro', cadence: 'annual', country: 'EG' });
    expect(toQuery(askQuote(s, 'dental', c)).intent).toBe('quote'); expect(fromQuery('?product=<x>&plan=a b')).toEqual({});
    const back = parseDraft(serializeDraft(s, NOW)); expect(back.draft).toEqual(s); expect(back.at).toBe(NOW.toISOString());
    for (const bad of [null, '', '{', '{"s":{"product":"hospital"},"at":"x"}', '{"s":{"product":"clinic"}}']) expect(parseDraft(bad).draft).toBeNull();
  });
});

describe('what is sent', () => {
  it('nothing without a revision, and nothing once the catalogue has expired', () => {
    const c = cat(); const s = choosePlan(emptySelection(c, 'clinic'), 'clinic', 'lite', c, 'monthly');
    expect(toPayload(s, c, NOW)).not.toBeNull();
    expect(toPayload({ ...s, catalogRevision: null }, c, NOW)).toBeNull();
    const later = new Date(NOW.getTime() + 16 * 60_000); expect(isExpired(s, later)).toBe(true); expect(toPayload(s, c, later)).toBeNull();
    expect(toPayload(s, null, NOW)).toBeNull();
  });
  it('a quote carries no plan or period even if the selection held them; a subscription with no plan is nothing', () => {
    const c = cat(); const s = choosePlan(emptySelection(c, 'clinic'), 'clinic', 'lite', c, 'annual');
    expect(toPayload(s, c, NOW, { intent: 'quote' })).toMatchObject({ plan: null, cadence: null, intent: 'quote' });
    expect(toPayload({ ...s, plan: null }, c, NOW)).toBeNull();
  });
});

describe('overlapping requests', () => {
  it('only the newest may change the page', () => {
    const l = latestOnly(); const a = l.next(); const b = l.next();
    expect(l.isCurrent(a)).toBe(false); expect(l.isCurrent(b)).toBe(true);
  });
});

describe('every product id is known', () => { it('six', () => { expect([...PRODUCT_IDS]).toEqual(['clinic', 'pharmacy', 'lab', 'radiology', 'dental', 'nurse'] satisfies ProductId[]); }); });
