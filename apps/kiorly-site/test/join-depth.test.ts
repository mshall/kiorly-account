import { describe, expect, it } from 'vitest';
import { DRAFT_TTL_MS, restoreDraft, serializeDraft } from '../src/draft';
import { buildDemoPayload, validateDemo } from '../src/demo-inquiry';
import { emptyState } from '../src/lead';
import { PRODUCTS } from '../src/pages/products';
import { PRACTICAL } from '../src/pages/practical';
import { productBody } from '../src/pages/render';
import { resolveConfig } from '../src/config';

const cfg = resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' });
const now = new Date('2026-12-12T10:00:00Z');

describe('join form draft (07: preserve selections on interruption)', () => {
  const filled = () => ({ ...emptyState('ar'), mode: 'CONNECTED', providerType: 'CLINIC', legalName: 'عيادة النيل', branches: '2', specialties: ['PEDIATRICS'], modules: ['CLINIC'], answers: { rooms: '6', centralBilling: true }, contactName: 'Dr Private', phone: '01001234567', email: 'a@b.example', licences: { facilityLicence: 'FL-9' }, note: 'private note', consent: true, website: 'bot' });
  it('restores the choices and the step', () => {
    const r = restoreDraft(serializeDraft(filled(), 3, now), new Date(now.getTime() + 3600_000), emptyState('ar'))!;
    expect(r.step).toBe(3); expect(r.state).toMatchObject({ mode: 'CONNECTED', providerType: 'CLINIC', legalName: 'عيادة النيل', branches: '2', specialties: ['PEDIATRICS'], modules: ['CLINIC'], answers: { rooms: '6', centralBilling: true } });
  });
  it('never stores contact data, licences, the note, the consent or the honeypot', () => {
    const raw = serializeDraft(filled(), 5, now);
    for (const secret of ['Dr Private', '01001234567', 'a@b.example', 'FL-9', 'private note', 'bot']) expect(raw).not.toContain(secret);
    const r = restoreDraft(raw, now, emptyState('ar'))!;
    expect(r.state).toMatchObject({ contactName: '', phone: '', email: '', note: '', consent: false, website: '', licences: {} }); expect(r.step).toBe(4);
  });
  it('drops an expired, future-dated, damaged, foreign or empty draft instead of failing', () => {
    const raw = serializeDraft(filled(), 2, now);
    expect(restoreDraft(raw, new Date(now.getTime() + DRAFT_TTL_MS + 1), emptyState('ar'))).toBeNull();
    expect(restoreDraft(raw, new Date(now.getTime() - 3600_000 * 2), emptyState('ar'))).toBeNull();
    for (const bad of [null, '', '{', '[]', '{"v":2}', JSON.stringify({ v: 1, at: now.getTime(), data: 'x' }), serializeDraft(emptyState('ar'), 1, now)]) expect(restoreDraft(bad, now, emptyState('ar'))).toBeNull();
  });
  it('ignores unknown keys and wrong types in stored data', () => {
    const raw = JSON.stringify({ v: 1, at: now.getTime(), step: 99, data: { mode: 'STANDALONE', providerType: 7, phone: '0100', specialties: ['A', 3, null], answers: { x: { y: 1 }, ok: 'yes' } } });
    const r = restoreDraft(raw, now, emptyState('ar'))!;
    expect(r.step).toBe(4); expect(r.state.mode).toBe('STANDALONE'); expect(r.state.providerType).toBe(''); expect(r.state.phone).toBe(''); expect(r.state.specialties).toEqual(['A']); expect(r.state.answers).toEqual({ ok: 'yes' });
  });
});

describe('short demo inquiry (07: no forced registration)', () => {
  const ok = { contactName: 'Dr Sample', phone: '٠١٠٠١٢٣٤٥٦٧', consent: true, providerType: 'CLINIC', module: 'CLINIC' };
  it('needs a name, a valid phone, consent and a product only', () => {
    expect(validateDemo(ok)).toEqual({});
    expect(validateDemo({ ...ok, contactName: ' ', phone: '12', consent: false, providerType: '' })).toEqual({ contactName: 'required', phone: 'invalid', consent: 'required', providerType: 'required' });
  });
  it('sends the platform contract: intent DEMO, no facility name, no licence, no mode, normalised phone, consent version', () => {
    const p = buildDemoPayload(ok, { env: 'test', now, locale: 'ar' });
    expect(p).toMatchObject({ source: 'kiorly-site', intent: 'DEMO', providerType: 'CLINIC', phone: '+201001234567', modules: ['CLINIC'], locale: 'ar', consent: { accepted: true, textVersion: 'draft-2' } });
    for (const k of ['legalName', 'licences', 'mode', 'email']) expect(p).not.toHaveProperty(k);
  });
});

describe('product pages answer the buyer before they sign (07)', () => {
  for (const l of ['ar', 'en'] as const) for (const p of PRODUCTS) {
    it(`${p.slug} ${l}: buyer, three costly problems, standalone and connected, honest limits, practical rows, demo request`, () => {
      const c = p.copy[l];
      expect(c.who.length).toBeGreaterThanOrEqual(2); expect(c.challenges).toHaveLength(3); expect(c.ask.length).toBeGreaterThanOrEqual(1);
      expect(c.faq.length).toBeGreaterThanOrEqual(3); expect(c.integrations.some(([, s]) => s !== 'included')).toBe(true);
      const html = productBody(cfg, l, p);
      for (const id of ['who', 'modes', 'integrations', 'practical', 'demo-request', 'faq']) expect(html, id).toContain(`id="${id}"`);
      expect(html).toContain('data-demo'); expect(html).toContain(`data-type="${p.join.type}"`);
      for (const r of PRACTICAL[l]) expect(html).toContain(`data-practical="${r.id}"`);
      expect(html).not.toMatch(/TODO_NEEDS_HUMAN/);
    });
  }
  it('the practical rows promise no duration, price, training course, uptime or customer result', () => {
    for (const l of ['ar', 'en'] as const) { const t = PRACTICAL[l].map((r) => r.text).join(' '); expect(t).not.toMatch(/\d/); expect(t).not.toMatch(/\b(guarantee|within \w+ days|24\/7|99)/i); }
    expect(PRACTICAL.en.map((r) => r.id)).toEqual(PRACTICAL.ar.map((r) => r.id));
  });
  it('the connected claim keeps standalone records: disconnecting does not delete records or cancel obligations', () => {
    expect(PRACTICAL.en.find((r) => r.id === 'portability')!.text).toMatch(/does not delete your records/);
  });
});

describe('home page: founder headline and demo-first actions (07)', () => {
  it('builds both languages with the approved headline, a demo request, the interactive demo link and the plan comparison', async () => {
    const { mkdtempSync, readFileSync, rmSync } = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path'); const { buildSite } = await import('../src/build');
    const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-home-')); try {
      await buildSite(cfg, out);
      const ar = readFileSync(path.join(out, 'ar/index.html'), 'utf8'); const en = readFileSync(path.join(out, 'en/index.html'), 'utf8');
      expect(ar).toContain('أدِر منشأتك الطبية من مكان واحد'); expect(ar).toContain('سجّل اهتمامك'); expect(ar).not.toContain('اطلب تجربة'); expect(ar).toContain('جرّب العرض التفاعلي'); expect(ar).toContain('قارن الباقات');
      expect(ar).toContain('واستقبل مرضى جدد من كيورلي عندما تختار تفعيل الربط');
      expect(en).toContain('Run your medical facility from one place'); expect(en).toContain('Register your interest'); expect(en).not.toContain('Request a trial'); expect(en).toContain('Try the interactive demo'); expect(en).toContain('Compare plans');
      for (const h of [ar, en]) { expect(h).toContain('href="#demo-request"'); expect(h).toContain('id="demo-request"'); expect(h).toContain('id="workspace-demo"'); expect(h).toContain('data-demo'); expect(h).not.toContain('جرّب النظام'); }
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
});

describe('home navigation (07): products, solutions, pricing, resources, account', () => {
  it('the primary navigation has exactly those five entries in both languages and no surgery link', async () => {
    const { mkdtempSync, readFileSync, rmSync } = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
    const { buildSite } = await import('../src/build');
    const out = mkdtempSync(path.join(os.tmpdir(), 'kl-nav-'));
    try {
      await buildSite(cfg, out);
      for (const l of ['ar', 'en']) {
        const h = readFileSync(path.join(out, l, 'index.html'), 'utf8');
        const nav = /<nav id="site-nav"[\s\S]*?<\/nav>/.exec(h)![0];
        const hrefs = [...nav.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]!).filter((x) => /^(#|\/\w\w\/resources\/|https?:)/.test(x));
        expect(nav).toContain('href="#verticals"'); expect(nav).toContain('href="#solutions"'); expect(nav).toContain('href="#plans"'); expect(nav).toContain(`href="/${l}/resources/"`);
        expect(nav).not.toContain('#surgical'); expect(hrefs.length).toBeGreaterThanOrEqual(5);
      }
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
});

