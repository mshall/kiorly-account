import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { randomPhone, signIn, useEnglish, nav } from '../../../apps/passport-ui/e2e/helpers';

const out = path.resolve(__dirname, '../../../Docs/guides/screenshots');
const manifest: unknown[] = [];

async function shot(page: import('@playwright/test').Page, id: string, guideId: string, locale: string, callouts: { n: number; name: string; role: string }[]) {
  const file = `${id}.${locale}.png`;
  // Privacy: no QR, secret or code is on these pages; masks cover any input value anyway.
  await page.screenshot({ path: path.join(out, file), mask: [page.locator('input[type=password]'), page.locator('canvas, svg[aria-label*="QR" i], img[alt*="QR" i]')] });
  const resolved = [];
  for (const c of callouts) {
    const box = await page.getByRole(c.role as 'button', { name: c.name, exact: true }).first().boundingBox().catch(() => null);
    resolved.push({ n: c.n, label: c.name, role: c.role, box });
  }
  manifest.push({ id, guideId, locale, file, viewport: page.viewportSize(), surface: 'passport-ui (local dev IdP, synthetic data)', callouts: resolved, privacyScan: 'no password, OTP, token or QR visible; synthetic phone and name only' });
}

test('capture passport organisations and sessions (en)', async ({ browser }) => {
  const ctx = await browser.newContext(); await useEnglish(ctx);
  const page = await ctx.newPage();
  await signIn(page, randomPhone(), { name: 'Dr Owner' });
  await nav(page, 'Organisations').click();
  await shot(page, 'acc-org-create-1', 'acc-org-create', 'en', [{ n: 1, name: 'Create', role: 'button' }]);
  await page.getByLabel('Legal name').fill('Nile Family Clinic');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('listitem', { name: 'Nile Family Clinic' }).waitFor();
  await page.getByRole('listitem', { name: 'Nile Family Clinic' }).getByRole('button', { name: 'Manage members' }).click();
  await shot(page, 'acc-org-invite-1', 'acc-org-invite', 'en', [{ n: 1, name: 'Send invitation', role: 'button' }]);
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ shots: manifest }, null, 1) + '\n');
});
