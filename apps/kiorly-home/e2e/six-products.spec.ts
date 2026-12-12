import { test, expect, type Page } from '@playwright/test';

/**
 * 4 Dec 2026: Kiorly Passport serves every Kiorly vertical. One synthetic person (one Passport identity) belongs to a clinic, a nursing practice, a pharmacy,
 * a lab, a radiology centre and a dental practice (seeded by e2e/server.ts). They sign in once through Kiorly Home with the real dev IdP and then switch
 * between all six products without signing in again; Home sends them to each product's own web app. Product web origins are stubbed (this test asserts
 * WHERE Home goes; each product's own sign-in is tested in its repo).
 */
const SIX = '+201000009006';
const IDP = `http://localhost:${Number(process.env.KX_HOME_E2E_IDP_PORT ?? 4455)}`;
/** The code the dev IdP sent (dev inbox): this persona is not a seeded demo number, so the fixed demo code does not apply. */
async function lastCode(phone: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${IDP}/dev/inbox?${new URLSearchParams({ to: phone })}`);
    const m = ((await r.json()).messages as Array<{ data: Record<string, string> }>).filter((x) => x.data.code).at(-1);
    if (m) return m.data.code;
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error('no code in the dev inbox');
}
const WEB: Record<string, RegExp> = {
  clinic: /localhost:5174\/login\?sso=passport&from=kiorly-home$/, nurse: /localhost:5174\/login\?sso=passport&from=kiorly-home&edition=NURSE$/,
  pharmacy: /localhost:5192\/login\?sso=passport/, lab: /localhost:5193\/login\?sso=passport/,
  radiology: /localhost:4600\/app\/\?sso=passport&from=kiorly-home$/, dental: /localhost:4700\/app\/\?sso=passport&from=kiorly-home$/,
};

test.beforeEach(async ({ page, context }) => {
  await context.addInitScript(() => { try { localStorage.setItem('kh.lang', 'en'); } catch { /* ignore */ } });
  for (const o of ['http://localhost:5174', 'http://localhost:5192', 'http://localhost:5193', 'http://localhost:4600', 'http://localhost:4700']) {
    await page.route(`${o}/**`, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>product stub</title><h1 id="stub">product stub</h1>' }));
  }
});

async function firstSignIn(page: Page, tile: string) {
  await page.goto('/signin');
  await page.getByTestId(`product-${tile}`).click();
  await page.getByTestId('signin-passport').click();
  await page.waitForURL(/\/interaction\//);
  await page.locator('#phone').fill(SIX);
  await page.locator('form[action$="/phone"] button[type=submit]').first().click();
  const code = page.locator('#code'); await code.waitFor({ timeout: 10_000 });
  await code.fill(await lastCode(SIX));
  await page.locator('form[action$="/verify"] button[type=submit]').first().click();
  const skip = page.locator('form[action$="/finish"] button');
  if (await skip.isVisible({ timeout: 1500 }).catch(() => false)) await skip.click();
}

test('one Passport identity signs in once and opens all six products, switching between them without signing in again', async ({ page }) => {
  await expect(async () => { await page.goto('/signin'); await expect(page.getByTestId('product-grid').getByRole('radio')).toHaveCount(6); }).toPass();
  await firstSignIn(page, 'radiology');
  await page.waitForURL(WEB.radiology!);
  for (const k of ['dental', 'clinic', 'nurse', 'pharmacy', 'lab', 'radiology']) {
    await page.goto('/signin?switch=1');
    await page.getByTestId(`product-${k}`).click();
    await page.getByTestId('signin-passport').click(); // the Passport session is still open: no phone, no code
    await page.waitForURL(WEB[k]!, { timeout: 20_000 });
    await expect(page.locator('#phone')).toHaveCount(0);
  }
});

test('Radiology and Dental tiles are Passport-only (no password form) and named in both languages', async ({ page, context }) => {
  await page.goto('/signin');
  for (const k of ['radiology', 'dental']) {
    await page.getByTestId(`product-${k}`).click();
    await expect(page.getByTestId('passport-only-hint')).toBeVisible();
    await expect(page.getByTestId('signin-method-password')).toHaveCount(0);
  }
  await expect(page.getByTestId('product-radiology')).toContainText('Radiology'); await expect(page.getByTestId('product-dental')).toContainText('Dental');
  await context.addInitScript(() => { try { localStorage.setItem('kh.lang', 'ar'); } catch { /* ignore */ } });
  await page.reload();
  await expect(page.getByTestId('product-radiology')).toContainText('الأشعة'); await expect(page.getByTestId('product-dental')).toContainText('الأسنان');
});
