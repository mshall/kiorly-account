import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');

describe('Kiorly Home sign-in: favicon set and link preview', () => {
  it('ships the SVG, a 32px PNG, the ICO and the touch icon, and every file exists (Safari ignores SVG favicons)', () => {
    for (const href of ['/brand/favicon.svg', '/favicon-32.png', '/favicon.ico', '/apple-touch-icon.png', '/og-image.png']) {
      expect(html, href).toContain(href);
      expect(existsSync(path.join(root, 'public', href)), href).toBe(true);
    }
    expect(readFileSync(path.join(root, 'public/favicon-32.png')).subarray(1, 4).toString()).toBe('PNG');
    expect(readFileSync(path.join(root, 'public/favicon.ico')).readUInt16LE(2)).toBe(1);
    expect(html).toContain('name="theme-color" content="#3730A3"');
  });
  it('has the preview tags, bilingual because this host has no language in the URL, and no personal data', () => {
    for (const t of ['og:title', 'og:description', 'og:url', 'og:image', 'og:locale', 'og:locale:alternate', 'twitter:card', 'twitter:image']) expect(html, t).toMatch(new RegExp(`(property|name)="${t}"`));
    expect(html).toContain('<link rel="canonical" href="__KX_HOME_ORIGIN__/signin" />');
    expect(html).toMatch(/[؀-ۿ]/); // Arabic text is in the served HTML
    expect(html).toContain('name="robots" content="noindex, nofollow"');
    expect(html).not.toMatch(new RegExp(["ki", "orex"].join(""), "i"));
  });
});
