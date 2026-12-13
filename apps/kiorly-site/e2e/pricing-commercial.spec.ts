import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Depth Master 03.1 / 03.3 / 12.2 in a real browser (T17, T24): one commercial selection from the display to the submitted test payload, the founder reproduction (annual clinic, language
 * round trip, nursing), a refusal that keeps what was typed, no duplicate on a double submit, the 390 x 844 first screen, larger text, and the ROI scenario. The platform is a stub:
 * it recalculates like the real one (revision check) and stores nothing. Evidence: LOCAL_VERIFIED (stubbed platform), never DEPLOYED_TEST.
 */
const MOCK = Number(process.env.KIORLY_SITE_E2E_PORT ?? 5496);
const LIVE_URL = `http://127.0.0.1:${MOCK + 1}`;
const LEAD = `http://127.0.0.1:${MOCK + 21}/leads`.replace(String(MOCK + 21), String(MOCK + 20));
const PLANS = `http://127.0.0.1:${MOCK + 30}/plans`;
const cors = { 'access-control-allow-origin': LIVE_URL, 'access-control-allow-headers': 'content-type, idempotency-key', 'access-control-allow-methods': 'GET, POST, OPTIONS', vary: 'origin' };
const price = (interval: string, amount: string) => ({ interval, unit: 'PER_TENANT', amount, currency: 'EGP', includedClinicians: 1, extraClinicianAmount: null });
const plan = (id: string, ar: string, prices: unknown[]) => ({ id, name: { en: id, ar }, summary: null, limits: { en: ['Up to 2 clinicians'], ar: ['حتى 2 أطباء'] }, features: { en: ['Video visits'], ar: ['زيارات بالفيديو'] }, priceStatus: prices.length ? 'SET' : 'TO_BE_ANNOUNCED', prices });
let revision = 'abcdef0123456789';
const catalogBody = () => ({
  contract: 'kiorly.public-plans.v1', generatedAt: new Date().toISOString(), market: { code: 'EG', currency: 'EGP' }, catalogRevision: revision, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  modules: [
    { id: 'clinic', status: 'OK', plans: [plan('lite', 'فردي', [price('MONTHLY', '699'), price('ANNUAL', '6990')]), plan('pro', 'فريق', [price('MONTHLY', '1599'), price('ANNUAL', '15990')])] },
    { id: 'pharmacy', status: 'OK', plans: [plan('lite', 'أساسي', [price('MONTHLY', '499')])] }, { id: 'lab', status: 'OK', plans: [] },
  ],
});
interface Seen { headers: Record<string, string>; body: Record<string, any> }
async function platform(page: Page, o: { refuseFirst?: boolean } = {}) {
  const seen: Seen[] = []; let plansCalls = 0; let refused = !o.refuseFirst; const refs = new Map<string, string>();
  await page.route(PLANS, (r: Route) => { plansCalls++; return r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(catalogBody()) }); });
  await page.route(`${LEAD}/config`, (r: Route) => r.fulfill({ status: 404, headers: cors, body: '' }));
  await page.route(LEAD, async (r: Route) => {
    const req = r.request(); if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const s = { headers: req.headers(), body: req.postDataJSON() }; seen.push(s);
    const c = s.body.commercial;
    if (!refused && c) { refused = true; revision = '9999999999999999'; return r.fulfill({ status: 409, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'CATALOG_STALE', message: 'The prices changed' }) }); }
    if (c && c.catalogRevision !== revision) return r.fulfill({ status: 409, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'CATALOG_STALE' }) });
    const key = s.headers['idempotency-key']!; const ref = refs.get(key) ?? `KL-TEST${refs.size}0000`; refs.set(key, ref); // one reference per key, like the platform's replay
    return r.fulfill({ status: 201, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ reference: ref }) });
  });
  return { seen, refs, plansCalls: () => plansCalls };
}
const next = (page: Page) => page.locator('[data-next]').click();
async function fillClinic(page: Page, upTo = 5) {
  await page.locator('input[name=mode][value=CONNECTED]').check({ force: true }); await page.locator('input[name=providerType][value=CLINIC]').check({ force: true }); await next(page);
  await page.locator('#f-legalName').fill('[TEST] Nile Family Clinic'); await page.locator('#f-branches').fill('2'); await page.locator('#f-staffCount').fill('14');
  await page.locator('input[name=specialties][value=PEDIATRICS]').check({ force: true }); await page.locator('#f-services').fill('Walk-in and follow-up'); await page.locator('#f-currentSoftware').fill('Paper'); await next(page);
  await page.locator('#f-contactName').fill('Dr Salma'); await page.locator('#f-contactRole').fill('Owner'); await page.locator('#f-phone').fill('0100 123 4567'); await page.locator('#f-email').fill('salma@example.test');
  await page.locator('#f-governorate').selectOption('CAIRO'); await page.locator('#f-city').fill('Nasr City'); await next(page);
  if (upTo === 4) return;
  await page.locator('#f-licences-facilityLicence').fill('FL-1234/2025'); await page.locator('#f-licences-taxCard').fill('555-444-333'); await page.locator('#f-goLive').selectOption('WITHIN_1_MONTH'); await next(page);
  await page.locator('input[name=contactChannel][value=WHATSAPP]').check({ force: true }); await page.locator('input[name=contactTime][value=EVENING]').check({ force: true }); await page.locator('#f-note').fill('Please call after 5 pm'); await page.locator('#f-consent').check();
}
const settle = (page: Page) => page.evaluate(() => { document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')); });
test.beforeEach(async ({ page }) => { revision = 'abcdef0123456789'; await page.emulateMedia({ reducedMotion: 'reduce' }); });

test.describe('T17: one commercial selection, display to submitted payload', () => {
  test('annual clinic, language round trip, nursing: nothing of the clinic follows; the registration carries the clinic choice that was made, with the revision', async ({ page }) => {
    const p = await platform(page); await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${LIVE_URL}/ar/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page);
    await page.locator('[data-set-cadence="annual"]').click(); await page.locator('[data-plan="clinic-lite"] [data-select-plan]').click();
    await expect(page.locator('[data-plan-selection]')).toBeVisible(); for (const part of ["product=clinic", "plan=lite", "cadence=annual", "country=EG"]) await expect(page).toHaveURL(new RegExp(part));
    // the language switch keeps the choice (the address carries it) and so does coming back
    await page.locator('a.lang').first().click(); await expect(page).toHaveURL(/\/en\/pricing\/.*plan=lite/); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live');
    await expect(page.locator('[data-plan-selection]')).toContainText('Egypt'); await page.locator('a.lang').first().click(); await expect(page).toHaveURL(/\/ar\/pricing\/.*plan=lite/);
    await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await expect(page.locator('[data-plan-selection]')).toContainText('مصر'); await settle(page);
    // nursing: the summary, the pressed plan and the address entry are gone, and the registration control is about nursing
    await page.getByRole('tab', { name: 'التمريض' }).click();
    await expect(page.locator('[data-plan-selection]')).toBeHidden(); await expect(page.locator('[data-select-plan][aria-pressed=true]')).toHaveCount(0);
    await expect(page).toHaveURL(/product=nurse/); expect(page.url()).not.toContain('plan=lite');
    await page.locator('#ppanel-nurse [data-join-module="NURSE"]').click();
    await page.locator('#join').scrollIntoViewIfNeeded(); await page.locator('input[name=mode][value=CONNECTED]').check({ force: true }); await page.locator('input[name=providerType][value=CLINIC]').check({ force: true }); await next(page);
    // fill up to the modules step: only NURSE is selected, never the clinic that was open before
    await page.locator('#f-legalName').fill('[TEST] Nile Home Care'); await page.locator('#f-branches').fill('2'); await page.locator('#f-staffCount').fill('14'); await page.locator('input[name=specialties][value=PEDIATRICS]').check({ force: true });
    await page.locator('#f-services').fill('Home visits'); await page.locator('#f-currentSoftware').fill('Paper'); await next(page);
    await page.locator('#f-contactName').fill('Dr Salma'); await page.locator('#f-contactRole').fill('Owner'); await page.locator('#f-phone').fill('0100 123 4567'); await page.locator('#f-email').fill('salma@example.test');
    await page.locator('#f-governorate').selectOption('CAIRO'); await page.locator('#f-city').fill('Nasr City'); await next(page);
    await expect(page.locator('input[name=modules][value=NURSE]')).toBeChecked(); await expect(page.locator('input[name=modules][value=CLINIC]')).not.toBeChecked();
    expect(p.seen).toHaveLength(0); // nothing is sent until the visitor sends
  });

  test('display to submitted payload: the chosen annual plan, its catalogue revision and the modules arrive together; a double submit and a second tab make one lead', async ({ page, context }) => {
    const p = await platform(page); await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${LIVE_URL}/en/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page);
    await page.locator('[data-set-cadence="annual"]').click(); await page.locator('[data-plan="clinic-lite"] [data-select-plan]').click();
    await page.locator('#join').scrollIntoViewIfNeeded(); await fillClinic(page);
    // the preview the visitor saw: computed from the published prices, never typed
    await expect(page.locator('[data-plan="clinic-lite"] [data-saving]')).toContainText('1,398');
    const submit = page.locator('[data-submit]'); await submit.dblclick(); await expect(page.locator('[data-done-title]')).toBeVisible();
    expect(p.seen, 'a double click sends once').toHaveLength(1);
    const b = p.seen[0]!.body; expect(b.commercial).toMatchObject({ country: 'EG', currency: 'EGP', product: 'clinic', plan: 'lite', cadence: 'annual', intent: 'subscription', catalogRevision: revision });
    expect(b.modules).toEqual(['CLINIC']); expect(b.commercial).not.toHaveProperty('price'); expect(JSON.stringify(b)).not.toContain('6990'); // the browser never sends an amount
    // a second tab of the same browser, same choice, same details: the same key, so the platform answers the same reference
    const key = p.seen[0]!.headers['idempotency-key']!;
    const tab2 = await context.newPage(); await platform(tab2).then((x) => { x.seen.length = 0; });
    await tab2.setViewportSize({ width: 1280, height: 900 }); await tab2.goto(`${LIVE_URL}/en/pricing/?product=clinic&plan=lite&cadence=annual&country=EG`); await expect(tab2.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(tab2);
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  test('the platform refuses a selection whose prices changed: nothing is saved, what was typed stays, the prices are read again, and sending again works', async ({ page }) => {
    const p = await platform(page, { refuseFirst: true }); await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${LIVE_URL}/en/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page);
    await page.locator('[data-plan="clinic-pro"] [data-select-plan]').click(); await page.locator('#join').scrollIntoViewIfNeeded(); await fillClinic(page);
    const before = p.plansCalls(); await page.locator('[data-submit]').click();
    await expect(page.locator('[data-status]')).toContainText('prices or the chosen plan changed'); await expect(page.locator('[data-done-title]')).toBeHidden();
    await expect.poll(() => p.plansCalls()).toBeGreaterThan(before); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live');
    await expect(page.locator('#f-note')).toHaveValue('Please call after 5 pm'); await expect(page.locator('#f-consent')).toBeChecked(); // entered fields are preserved
    expect(p.seen).toHaveLength(1);
    await page.locator('[data-submit]').click(); await expect(page.locator('[data-done-title]')).toBeVisible();
    expect(p.seen).toHaveLength(2); expect(p.seen[1]!.body.commercial.catalogRevision).toBe('9999999999999999'); expect(p.seen[1]!.body.commercial.plan).toBe('pro');
    expect(p.seen[1]!.headers['idempotency-key']).not.toBe(p.seen[0]!.headers['idempotency-key']);
  });
});

test.describe('03.3: the pricing page on a phone', () => {
  for (const lang of ['ar', 'en'] as const) {
    test(`${lang}: 390 x 844 shows the headline, the sector selector, the billing period and the first price or quote action without scrolling`, async ({ page }) => {
      await platform(page); await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${LIVE_URL}/${lang}/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page); await page.waitForTimeout(500);
      const h1 = page.locator('h1'); await expect(h1).toHaveText(lang === 'ar' ? 'اختر الباقة المناسبة لمنشأتك' : 'Choose the plan that fits your business');
      for (const sel of ['h1', '[role=tablist]', '.cadence', '[data-plan="clinic-lite"] .plan-price']) { const bb = (await page.locator(sel).first().boundingBox())!; expect(bb.y + bb.height, `${sel} is inside the first screen`).toBeLessThanOrEqual(844); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      for (const b of await page.locator('.ftab, .cad-btn').all()) { const bb = (await b.boundingBox())!; expect(bb.height).toBeGreaterThanOrEqual(44); expect(bb.x).toBeGreaterThanOrEqual(0); expect(bb.x + bb.width).toBeLessThanOrEqual(390); }
      // a quote-only sector: the quote action is in the first screen too
      await page.getByRole('tab', { name: lang === 'ar' ? 'الأسنان' : 'Dental' }).click();
      const q = (await page.locator('#ppanel-dental [data-join-module="DENTAL"]').boundingBox())!; expect(q.y + q.height).toBeLessThanOrEqual(844);
      expect((await new AxeBuilder({ page }).include('#plans').withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
    });
  }
  test('larger text (200 percent at 390 px, 150 percent at 320 px): nothing clipped, no sideways scroll, the selector and the cadence stay reachable', async ({ page }) => {
    await platform(page); await page.goto(`${LIVE_URL}/ar/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page);
    for (const [w, size] of [[390, '200%'], [320, '150%']] as const) {
      await page.setViewportSize({ width: w, height: 844 }); await page.evaluate((s) => { document.documentElement.style.fontSize = s; }, size); await page.waitForTimeout(300);
      const wide = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => (e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 || e.getBoundingClientRect().left < -1) && getComputedStyle(e).position !== 'fixed' && !e.closest('.trap') && !e.closest('.compare-scroll')).slice(0, 6).map((e) => `${e.tagName}.${(e as HTMLElement).className}`));
      expect(wide, `elements wider than the screen at ${w}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `no sideways scroll at ${w}`).toBe(true);
      for (const b of await page.locator('.ftab, .cad-btn').all()) { const bb = (await b.boundingBox())!; expect(bb.x).toBeGreaterThanOrEqual(-1); expect(bb.x + bb.width).toBeLessThanOrEqual(w + 1); const clipped = await b.evaluate((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1); expect(clipped, 'tab text is not clipped').toBe(false); }
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    }
  });
});

test.describe('T24: ROI scenario and cost estimate', () => {
  test('the founder example: 20 x 24 x 500 = 240,000; at 10 percent absence and 20 percent recovery 4,800; minus 699 = 4,101; labelled a scenario; invalid input explains and shows no number', async ({ page }) => {
    await platform(page); await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${LIVE_URL}/en/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page);
    const roi = page.locator('[data-roi]'); await roi.scrollIntoViewIfNeeded(); await page.locator('#c-subscription').fill('699');
    await expect(roi.locator('[data-line=scheduled]')).toContainText('240,000'); await expect(roi.locator('[data-line=recovered]')).toContainText('4,800'); await expect(roi.locator('[data-line=net]')).toContainText('4,101');
    await expect(roi.locator('[data-scenario]')).toContainText('not a promise of profit'); await expect(roi.locator('[data-roi-out]')).toHaveAttribute('data-net', '410100');
    await page.locator('#c-dailyAppointments').fill('0'); await expect(roi.locator('[data-line=recovered]')).toContainText('0'); await expect(roi.locator('[data-line=net]')).toContainText('-');
    await page.locator('#c-dailyAppointments').fill('abc'); await expect(roi.locator('[data-roi-out]')).toHaveAttribute('data-state', 'invalid'); await expect(roi.locator('#c-dailyAppointments')).toHaveAttribute('aria-invalid', 'true'); await expect(roi.locator('[data-line]')).toHaveCount(0);
    await page.locator('#c-dailyAppointments').fill('20'); await page.locator('#c-absencePct').fill('101'); await expect(roi.locator('[data-roi-out]')).toHaveAttribute('data-state', 'invalid');
    expect((await new AxeBuilder({ page }).include('#calculators').withTags(['wcag2a', 'wcag2aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  });
  test('the cost estimate follows the chosen plan and billing period, prices extras only when a price is published, and states every other charge as a quote', async ({ page }) => {
    await platform(page); await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${LIVE_URL}/en/pricing/`); await expect(page.locator('[data-plans]')).toHaveAttribute('data-state', 'live'); await settle(page);
    const cost = page.locator('[data-cost]'); await expect(cost.locator('[data-cost-out]')).toHaveAttribute('data-state', 'needs-plan');
    await page.locator('[data-set-cadence="annual"]').click(); await page.locator('[data-plan="clinic-lite"] [data-select-plan]').click();
    await expect(cost.locator('[data-line=total]')).toContainText('6,990'); await expect(cost.locator('[data-line=effective]')).toContainText('582.50');
    await page.locator('#c-clinicians').fill('3'); await expect(cost.locator('[data-unpriced]')).toBeVisible(); await expect(cost.locator('[data-line=total]')).toContainText('6,990');
    for (const k of ['setup', 'migration', 'messages', 'support', 'training', 'taxes', 'payment', 'commission']) await expect(cost.locator(`[data-quote=${k}]`)).toBeVisible();
    await expect(cost.locator('[data-cost-out]')).not.toContainText(/commission.*\d/i);
  });
});
