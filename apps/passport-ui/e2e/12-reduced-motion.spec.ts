import { test, expect } from '@playwright/test';

test('reduced motion: the signed-out stage shows its final state at once, no orb or list animation runs', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('/account');
  const li = page.locator('.kx-stage-copy li').first();
  await expect(li).toBeVisible();
  const s = await li.evaluate((e) => { const c = getComputedStyle(e); return { op: c.opacity, an: c.animationName }; });
  expect(s.op).toBe('1');
  expect(s.an).toBe('none');
  const orb = await page.locator('.kx-orb.o1').evaluate((e) => getComputedStyle(e).animationName);
  expect(orb).toBe('none');
  await ctx.close();
});

test('motion allowed: the stage list animates in (opacity reaches 1) and the orbs drift', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('/account');
  expect(await page.locator('.kx-orb.o1').evaluate((e) => getComputedStyle(e).animationName)).toBe('kx-drift');
  await expect.poll(() => page.locator('.kx-stage-copy li').last().evaluate((e) => getComputedStyle(e).opacity), { timeout: 4000 }).toBe('1');
  await ctx.close();
});
