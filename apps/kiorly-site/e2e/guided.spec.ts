import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Depth Master 12.1 / T21: the three guided sandbox tasks work in a real browser, send nothing, reset on reload, and pass axe in both languages. */
const settle = (page: Page) => page.evaluate(() => { document.querySelectorAll('.reveal').forEach((e) => e.classList.add('is-in')); });
const axe = async (page: Page) => (await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);

for (const lang of ['en', 'ar'] as const) {
  test.describe(`guided tasks (${lang})`, () => {
    test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 390, height: 900 }); });
    test('clinic: five steps, split payment leaves 200 outstanding, undo and reset work, nothing is sent, reload resets, axe clean', async ({ page }) => {
      const sent: string[] = []; page.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
      await page.goto(`/${lang}/try/`); await settle(page);
      const sec = page.locator('#try-clinic'); const pick = sec.locator('[data-pick]');
      await expect(sec.locator('[data-undo]')).toBeDisabled();
      for (const i of [0, 0, 0]) await pick.nth(i).click(); // add, check in, advance
      await sec.locator('[data-undo]').click(); await expect(sec.locator('.gd-step bdi').first()).toHaveText('3'); // undo advance: back on step 3
      await pick.first().click();
      await sec.locator('[data-pick="split"]').click(); await pick.first().click();
      await expect(sec.locator('.gd-money')).toContainText('200'); await expect(sec.locator('.gd-money')).toContainText('300');
      await expect(sec.locator('a[href$="/request-demo/"]')).toBeVisible();
      expect(await axe(page), 'axe').toEqual([]);
      await page.reload(); await settle(page); await expect(sec.locator('.gd-money')).toHaveCount(0); await expect(sec.locator('[data-undo]')).toBeDisabled();
      expect(sent, 'a guided task sends nothing').toEqual([]);
    });
    test('dental and nursing complete and reset', async ({ page }) => {
      await page.goto(`/${lang}/try/`); await settle(page);
      const d = page.locator('#try-dental'); await d.locator('[data-pick="26"]').click(); await d.locator('[data-pick]').first().click(); await d.locator('[data-pick="lab"]').click(); await d.locator('[data-pick]').first().click();
      await expect(d.locator('.gd-money')).toContainText('2,000');
      const n = page.locator('#try-nursing'); await n.locator('[data-pick="b"]').click(); await n.locator('[data-pick]').first().click(); await n.locator('[data-pick]').first().click();
      await expect(n.locator('.gd-view')).toContainText(lang === 'en' ? 'no clinical notes' : 'دون ملاحظات سريرية'); await expect(n.locator('.gd-money')).toHaveCount(0);
      await n.locator('[data-reset]').click(); await expect(n.locator('[data-pick]').first()).toBeVisible();
    });
  });
}
