import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { lastCode, lastMessage, randomPhone, resetRateLimits, signIn, totpNow, useEnglish, nav } from './helpers';

/**
 * Self-service change of the sign-in phone number (flag account.phone_change, default on). Local throwaway IdP, mock messaging: codes come from the dev inbox.
 * Covers: no second factor (code to the current number AND the new one), second factor (step-up dialog), wrong code, taken number, concurrent change,
 * other sessions signed out, old number told, EN/AR axe, no overflow.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const axe = async (page: Page, label: string) => {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`), `axe violations on ${label}`).toEqual([]);
};
const openPhonePage = async (page: Page) => { await page.getByRole('link', { name: 'Change number' }).click(); await expect(page.getByLabel('New mobile number')).toBeVisible(); };
const startChange = async (page: Page, newPhone: string) => { await page.getByLabel('New mobile number').fill(newPhone); await page.getByRole('button', { name: 'Send codes' }).click(); };

test('no second factor: both codes are needed; the number moves; other devices are signed out; the old number is told', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctxA = await browser.newContext(); const ctxB = await browser.newContext();
  await useEnglish(ctxA); await useEnglish(ctxB);
  const page = await ctxA.newPage(); const other = await ctxB.newPage();
  const phone = randomPhone(); const newPhone = randomPhone();
  await signIn(page, phone, { name: 'Mover' });
  await signIn(other, phone); // a second device
  await openPhonePage(page);
  await axe(page, 'phone page form');
  await startChange(page, newPhone);
  await expect(page.getByLabel('Code sent to your current number')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change my number' })).toBeDisabled();
  await axe(page, 'phone page codes');
  // wrong code first: the form stays and says why
  await page.getByLabel('Code sent to your current number').fill(await lastCode(phone));
  await page.getByLabel('Code sent to the new number').fill('000001');
  await page.getByRole('button', { name: 'Change my number' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'That code is not correct.' })).toBeVisible();
  await page.getByLabel('Code sent to the new number').fill(await lastCode(newPhone));
  await page.getByRole('button', { name: 'Change my number' }).click();
  await expect(page.getByText(/Your number is now/)).toBeVisible();
  await axe(page, 'phone page done');
  await page.getByRole('link', { name: 'Back to your account' }).click();
  await expect(page.getByText(newPhone).first()).toBeVisible();
  // the old number was told
  expect((await lastMessage(phone, 'account_phone_changed'))?.template).toBe('account_phone_changed');
  // the other device is signed out: its next request fails and it returns to sign-in
  await other.reload();
  await expect(other.getByRole('button', { name: /^Sign in$/ })).toBeVisible({ timeout: 15_000 });
  // and the new number signs in to the same account
  await resetRateLimits();
  const fresh = await (await browser.newContext()).newPage();
  await useEnglish(fresh);
  await signIn(fresh, newPhone);
  await expect(fresh.getByText(newPhone).first()).toBeVisible();
});

test('a number that already has an account is refused without saying whose; linking is offered', async ({ page }) => {
  await useEnglish(page);
  const a = randomPhone(); const b = randomPhone();
  const ctx2 = await page.context().browser()!.newContext(); await useEnglish(ctx2);
  await signIn(await ctx2.newPage(), b, { name: 'Other' }); // b now belongs to an account
  await signIn(page, a, { name: 'Me' });
  await openPhonePage(page);
  await startChange(page, b);
  const alert = page.getByRole('alert').filter({ hasText: 'This number cannot be used for your account.' });
  await expect(alert).toBeVisible();
  await expect(alert).not.toContainText('Other');
  await expect(alert.getByRole('link', { name: 'Open linked accounts' })).toHaveAttribute('href', '/account/linked');
});

test('with an authenticator app, a fresh step-up is asked for first; without it nothing is sent', async ({ page }) => {
  test.setTimeout(120_000);
  await useEnglish(page);
  const phone = randomPhone(); const newPhone = randomPhone();
  await signIn(page, phone, { name: 'Secure' });
  await nav(page, 'Security').click();
  await page.getByRole('button', { name: 'Set up' }).click();
  const secret = (await page.locator('#totp-secret').innerText()).trim();
  await page.getByLabel('Authenticator code').fill(totpNow(secret));
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(page.getByText('Authenticator app is on.')).toBeVisible();
  await nav(page, 'Account').click();
  await openPhonePage(page);
  await startChange(page, newPhone);
  const su = page.getByRole('dialog', { name: 'Extra verification' });
  await expect(su).toBeVisible();
  expect((await lastMessage(newPhone))).toBeUndefined(); // nothing was sent before the step-up
  await su.getByLabel('Authenticator code').fill(totpNow(secret, 30));
  await su.getByRole('button', { name: 'Verify' }).click();
  // no current-number code is asked: the authenticator already proved it is the person
  await expect(page.getByLabel('Code sent to the new number')).toBeVisible();
  await expect(page.getByLabel('Code sent to your current number')).toHaveCount(0);
  await page.getByLabel('Code sent to the new number').fill(await lastCode(newPhone));
  await page.getByRole('button', { name: 'Change my number' }).click();
  await expect(page.getByText(/Your number is now/)).toBeVisible();
});

test('two accounts racing for the same new number: exactly one wins', async ({ browser }) => {
  test.setTimeout(120_000);
  const [c1, c2] = [await browser.newContext(), await browser.newContext()];
  await useEnglish(c1); await useEnglish(c2);
  const [p1, p2] = [await c1.newPage(), await c2.newPage()];
  const target = randomPhone();
  await signIn(p1, randomPhone(), { name: 'Racer One' });
  await signIn(p2, randomPhone(), { name: 'Racer Two' });
  for (const p of [p1, p2]) { await openPhonePage(p); await startChange(p, target); await expect(p.getByLabel('Code sent to the new number')).toBeVisible(); }
  // the dev inbox holds both codes for the target, in send order
  const all = async () => ((await (await fetch(`${new URL(p1.url()).origin}/dev/inbox?${new URLSearchParams({ to: target })}`)).json()).messages as Array<{ data: { code?: string } }>).map((m) => m.data.code).filter(Boolean) as string[];
  const [code1, code2] = await all();
  const cur = async (p: Page) => { const phone = await p.locator('dl.rows dd').first().innerText(); return lastCode(phone.trim()); };
  await p1.getByLabel('Code sent to your current number').fill(await cur(p1)); await p1.getByLabel('Code sent to the new number').fill(code1!);
  await p2.getByLabel('Code sent to your current number').fill(await cur(p2)); await p2.getByLabel('Code sent to the new number').fill(code2!);
  await Promise.all([p1.getByRole('button', { name: 'Change my number' }).click(), p2.getByRole('button', { name: 'Change my number' }).click()]);
  const won = async (p: Page) => p.getByText(/Your number is now/).isVisible().catch(() => false);
  await expect.poll(async () => [await won(p1), await won(p2)].filter(Boolean).length, { timeout: 15_000 }).toBe(1);
  const loser = (await won(p1)) ? p2 : p1;
  await expect(loser.getByRole('alert').filter({ hasText: 'This number cannot be used for your account.' })).toBeVisible();
});

test('Arabic: right-to-left, numbers stay left-to-right, axe clean, no horizontal overflow at 360px', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'ar-EG', viewport: { width: 360, height: 740 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('kx-lang', 'ar'); } catch { /* ignore */ } });
  const page = await ctx.newPage();
  await signIn(page, randomPhone(), { name: 'مستخدم' });
  await page.goto('/account/phone');
  await expect(page.locator('input[name="new-phone"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.getAttribute('dir'))).toBe('rtl');
  expect(await page.locator('input[name="new-phone"]').getAttribute('dir')).toBe('ltr');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await axe(page, 'phone page ar');
});
