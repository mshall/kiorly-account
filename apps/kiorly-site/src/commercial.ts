/**
 * The one commercial selection of a transaction (Depth Master 03.1, T17). Pure logic, no DOM, no network.
 *
 * A selection is country, currency, product, a compatible plan or null, a billing period or null, an intent (trial, demo, quote, subscription), the catalogue
 * revision it was made against and when that revision stops backing it. Comparisons are NOT part of it: the product tab being looked at and a plan being
 * compared never become the selection by themselves. Switching product is one atomic step that throws away everything that does not carry over.
 * The platform recalculates every selection on submit; this module only keeps the page honest before that.
 */
import { PRODUCT_IDS, type Cadence, type PlansModel, type PlanView, type ProductId } from './plans';

export type Intent = 'trial' | 'demo' | 'quote' | 'subscription';
export type Period = 'monthly' | 'annual';
export interface Selection {
  country: string | null; currency: string | null; product: ProductId; plan: string | null; cadence: Period | null; intent: Intent;
  catalogRevision: string | null; expiresAt: string | null; channel?: string | null;
}
/** What the platform accepts (apps/api/src/site-plans/commercial-selection.ts). Only a complete, revision-carrying selection can be sent. */
export interface CommercialPayload { country: string; currency: string; product: ProductId; plan: string | null; cadence: Period | null; intent: Intent; catalogRevision: string; expiresAt: string; channel?: string }

export interface Catalog { model: PlansModel; revision: string | null; expiresAt: string | null }
const interval = (c: Period): Cadence => (c === 'annual' ? 'ANNUAL' : 'MONTHLY');
const isProduct = (v: unknown): v is ProductId => (PRODUCT_IDS as readonly unknown[]).includes(v);
const isPeriod = (v: unknown): v is Period => v === 'monthly' || v === 'annual';

/** A plan a visitor can subscribe to: published with at least one price, not a quote. */
export const isSubscribable = (p: PlanView): boolean => !p.quoteOnly && p.prices.length > 0;
export const plansOf = (c: Catalog, product: ProductId): PlanView[] => c.model.modules.find((m) => m.id === product)?.plans ?? [];
/** Paused: the platform says the product is unavailable. It still takes a quote or demo request. */
export const isPaused = (c: Catalog, product: ProductId): boolean => c.model.modules.find((m) => m.id === product)?.unavailable === true;
export const isPublished = (c: Catalog, product: ProductId): boolean => !isPaused(c, product) && plansOf(c, product).some(isSubscribable);
export const supportsPeriod = (c: Catalog, product: ProductId, period: Period): boolean => !isPaused(c, product) && plansOf(c, product).some((p) => isSubscribable(p) && p.prices.some((x) => x.interval === interval(period)));
const planSupports = (p: PlanView | undefined, period: Period): boolean => !!p && isSubscribable(p) && p.prices.some((x) => x.interval === interval(period));

/** The default intent of a product with nothing chosen: published products are browsed, the others are asked about. */
export const defaultIntent = (c: Catalog, product: ProductId): Intent => (isPublished(c, product) ? 'subscription' : 'quote');

export function emptySelection(c: Catalog | null, product: ProductId = 'clinic'): Selection {
  return { country: c?.model.market?.code ?? null, currency: c?.model.market?.currency ?? null, product, plan: null, cadence: null, intent: c ? defaultIntent(c, product) : 'quote', catalogRevision: c?.revision ?? null, expiresAt: c?.expiresAt ?? null };
}

/**
 * Atomic product switch. A new object: nothing of the old product's plan survives (a plan id means nothing in another product). The billing period is kept only when
 * the new product publishes it; the intent follows the new product (a quote-only sector never inherits a subscription).
 */
export function switchProduct(s: Selection, product: ProductId, c: Catalog): Selection {
  if (product === s.product) return s;
  const keep = s.cadence && supportsPeriod(c, product, s.cadence) ? s.cadence : null;
  return { ...emptySelection(c, product), cadence: keep };
}

/** Choosing a plan. Refused (returns the selection unchanged) when the plan is not subscribable in that product or does not offer the period. */
export function choosePlan(s: Selection, product: ProductId, planId: string, c: Catalog, period: Period = s.cadence ?? 'monthly'): Selection {
  const plan = plansOf(c, product).find((p) => p.id === planId);
  if (!plan || isPaused(c, product) || !planSupports(plan, period)) return s;
  return { ...emptySelection(c, product), plan: plan.id, cadence: period, intent: 'subscription' };
}

/** Switching the billing period: allowed only if the chosen plan (if any) offers it; otherwise the plan is dropped, never silently repriced. */
export function setPeriod(s: Selection, period: Period, c: Catalog): Selection {
  if (!s.plan) return { ...s, cadence: period };
  return planSupports(plansOf(c, s.product).find((p) => p.id === s.plan), period) ? { ...s, cadence: period } : { ...s, plan: null, cadence: period, intent: defaultIntent(c, s.product) };
}

/** A quote request: no plan, no period, whatever was chosen before. */
export const askQuote = (s: Selection, product: ProductId, c: Catalog): Selection => ({ ...emptySelection(c, product), intent: 'quote', cadence: null });
export const askDemo = (s: Selection, product: ProductId, c: Catalog): Selection => ({ ...emptySelection(c, product), intent: 'demo', cadence: null });
export const clearSelection = (s: Selection, c: Catalog | null): Selection => emptySelection(c, s.product);

/** Brings a selection in line with the catalogue it will be judged against: a gone plan or period is dropped, a changed revision is adopted. Returns what was dropped. */
export function reconcile(s: Selection, c: Catalog): { selection: Selection; dropped: 'plan' | 'cadence' | 'product' | null } {
  let next: Selection = { ...s, country: c.model.market?.code ?? s.country, currency: c.model.market?.currency ?? s.currency, catalogRevision: c.revision, expiresAt: c.expiresAt };
  let dropped: 'plan' | 'cadence' | 'product' | null = null;
  if (next.intent === 'subscription' || next.plan) {
    const plan = plansOf(c, next.product).find((p) => p.id === next.plan);
    if (next.plan && (!plan || isPaused(c, next.product) || !isSubscribable(plan))) { next = { ...next, plan: null, cadence: next.cadence && supportsPeriod(c, next.product, next.cadence) ? next.cadence : null, intent: defaultIntent(c, next.product) }; dropped = 'plan'; }
    else if (next.plan && next.cadence && !planSupports(plan, next.cadence)) { next = { ...next, plan: null, cadence: null, intent: defaultIntent(c, next.product) }; dropped = 'cadence'; }
  }
  if (!next.plan && next.intent === 'subscription' && !isPublished(c, next.product)) next = { ...next, intent: 'quote', cadence: null };
  return { selection: next, dropped };
}

export interface Sources { deepLink: Partial<Record<'product' | 'plan' | 'cadence' | 'country' | 'intent', string>>; draft: Selection | null; draftSavedAt?: string }
export const DRAFT_TTL_MS = 30 * 60_000;
/**
 * Precedence: a validated explicit deep link first, then a valid saved draft, then the defaults. A deep link is validated part by part: an unknown product makes it
 * void (the draft or the default decides), a plan or period the product does not publish is dropped while the product stays. A draft counts only while it is fresh
 * and was made in the same country. The country of the deep link must match the catalogue's market or the link is treated as stale.
 */
export function resolveInitial(src: Sources, c: Catalog, now: Date): { selection: Selection; from: 'deeplink' | 'draft' | 'default'; notes: string[] } {
  const notes: string[] = []; const link = src.deepLink;
  if (isProduct(link.product)) {
    if (link.country && c.model.market && link.country.toUpperCase() !== c.model.market.code) notes.push('country');
    else {
      let s = emptySelection(c, link.product);
      const period: Period | null = isPeriod(link.cadence) ? link.cadence : null;
      if (period && supportsPeriod(c, link.product, period)) s = { ...s, cadence: period }; else if (period) notes.push('cadence');
      if (link.intent === 'quote' || link.intent === 'demo' || link.intent === 'trial') s = { ...s, intent: link.intent, cadence: link.intent === 'quote' ? null : s.cadence };
      else if (link.plan) {
        const id = link.plan.toLowerCase(); const tries: Period[] = s.cadence ? [s.cadence] : ['monthly', 'annual'];
        const chosen = tries.map((p) => choosePlan(s, link.product as ProductId, id, c, p)).find((x) => x !== s);
        if (chosen) s = chosen; else notes.push('plan');
      }
      return { selection: reconcile(s, c).selection, from: 'deeplink', notes };
    }
  } else if (Object.keys(link).length && link.product) notes.push('product');
  const d = src.draft;
  if (d && isProduct(d.product)) {
    const fresh = src.draftSavedAt ? now.getTime() - Date.parse(src.draftSavedAt) <= DRAFT_TTL_MS : false;
    const sameMarket = !d.country || !c.model.market || d.country === c.model.market.code;
    if (fresh && sameMarket) { const r = reconcile(d, c); if (r.dropped) notes.push(`draft-${r.dropped}`); return { selection: r.selection, from: 'draft', notes }; }
    notes.push('draft-stale');
  }
  return { selection: emptySelection(c), from: 'default', notes };
}

/** Has the catalogue this selection was made against run out? (then the page reloads the prices before anything is sent). */
export const isExpired = (s: Selection, now: Date): boolean => !!s.expiresAt && Date.parse(s.expiresAt) <= now.getTime();

/**
 * What goes with a registration, a demo or a quote request. Null when nothing was chosen on the page (a registration with no price context carries no selection)
 * or when the catalogue gave no revision to bind it to. A subscription intent without a plan is not a selection of anything: it is sent as a quote only when the
 * product has no published plan, and not at all otherwise.
 */
export function toPayload(s: Selection, c: Catalog | null, now: Date, o: { intent?: Intent } = {}): CommercialPayload | null {
  if (!c || !s.country || !s.currency || !s.catalogRevision || !s.expiresAt || isExpired(s, now)) return null;
  const intent = o.intent ?? s.intent; const ch = s.channel ? { channel: s.channel } : {};
  if (intent === 'subscription') {
    if (!s.plan || !s.cadence) return null;
    return { country: s.country, currency: s.currency, product: s.product, plan: s.plan, cadence: s.cadence, intent, catalogRevision: s.catalogRevision, expiresAt: s.expiresAt, ...ch };
  }
  if (intent === 'quote') return { country: s.country, currency: s.currency, product: s.product, plan: null, cadence: null, intent, catalogRevision: s.catalogRevision, expiresAt: s.expiresAt, ...ch };
  return { country: s.country, currency: s.currency, product: s.product, plan: s.plan, cadence: s.plan ? s.cadence : null, intent, catalogRevision: s.catalogRevision, expiresAt: s.expiresAt, ...ch };
}

// ───────────── the address and the draft ─────────────
export function toQuery(s: Selection): Record<'product' | 'plan' | 'cadence' | 'country' | 'intent', string | undefined> {
  return { product: s.product, plan: s.plan ?? undefined, cadence: s.cadence ?? undefined, country: s.country ?? undefined, intent: s.intent === 'subscription' ? undefined : s.intent };
}
export const fromQuery = (search: string): Sources['deepLink'] => {
  const q = new URLSearchParams(search); const o: Sources['deepLink'] = {};
  for (const k of ['product', 'plan', 'cadence', 'country', 'intent'] as const) { const v = q.get(k); if (v && v.length <= 40 && /^[A-Za-z0-9_-]+$/.test(v)) o[k] = v; }
  return o;
};
export const serializeDraft = (s: Selection, now: Date): string => JSON.stringify({ s, at: now.toISOString() });
export function parseDraft(raw: string | null): { draft: Selection | null; at?: string } {
  try {
    const j = JSON.parse(raw ?? 'null') as { s?: Partial<Selection>; at?: unknown } | null;
    const s = j?.s;
    if (!s || !isProduct(s.product) || typeof j?.at !== 'string') return { draft: null };
    const intent: Intent = s.intent === 'trial' || s.intent === 'demo' || s.intent === 'quote' || s.intent === 'subscription' ? s.intent : 'quote';
    return { at: j.at, draft: { country: typeof s.country === 'string' ? s.country : null, currency: typeof s.currency === 'string' ? s.currency : null, product: s.product, plan: typeof s.plan === 'string' ? s.plan : null, cadence: isPeriod(s.cadence) ? s.cadence : null, intent, catalogRevision: typeof s.catalogRevision === 'string' ? s.catalogRevision : null, expiresAt: typeof s.expiresAt === 'string' ? s.expiresAt : null } };
  } catch { return { draft: null }; }
}

/** Only the newest of several overlapping requests may change the page: a response from an older one is ignored. */
export function latestOnly(): { next: () => number; isCurrent: (n: number) => boolean } {
  let n = 0;
  return { next: () => ++n, isCurrent: (x) => x === n };
}
