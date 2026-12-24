import { describe, expect, it } from 'vitest';
import { phonePage, type Mode } from '../src/views.js';

const h1s = (html: string) => html.match(/<h1[\s>]/g)?.length ?? 0;
const ctx = (mode: Mode) => ({ product: 'Kiorly Passport', audience: 'patient' as const, mode });

// W235 F37 (one h1 per page, mode change announced) and F41 (consent is required in the DOM when registering).
describe('Passport phone page structure', () => {
  for (const lang of ['en', 'ar'] as const) {
    it(`${lang}: exactly one h1 in login mode and in register mode`, () => {
      expect(h1s(phonePage(lang, 'uid1', { ctx: ctx('login') }))).toBe(1);
      expect(h1s(phonePage(lang, 'uid1', { ctx: ctx('register') }))).toBe(1);
    });
    it(`${lang}: the one heading follows the active mode and carries both texts for the tab switch`, () => {
      const login = phonePage(lang, 'uid1', { ctx: ctx('login') });
      const reg = phonePage(lang, 'uid1', { ctx: ctx('register') });
      const grab = (h: string) => h.match(/<h1 id="flow-h1" data-login="([^"]+)" data-register="([^"]+)">([^<]+)<\/h1>/)!;
      const [, l1, r1, shownLogin] = grab(login); const [, , , shownReg] = grab(reg);
      expect(shownLogin).toBe(l1); expect(shownReg).toBe(r1); expect(l1).not.toBe(r1);
    });
  }
  it('announces a heading change politely and the tab script swaps the heading text', () => {
    const html = phonePage('en', 'uid1', { ctx: ctx('login') });
    expect(html).toContain('id="flow-head" aria-live="polite"');
    expect(html).toContain("['flow-h1','flow-sub'].forEach");
  });
  it('without registration there is still one plain h1', () => {
    const html = phonePage('en', 'uid1', { allowRegister: false, ctx: ctx('login') });
    expect(h1s(html)).toBe(1);
    expect(html).not.toContain('id="flow-h1"');
  });
  it('register mode renders the consent checkbox as required; the tab script toggles it for the other mode', () => {
    const reg = phonePage('en', 'uid1', { ctx: ctx('register') });
    expect(reg).toMatch(/<input type="checkbox" id="consent" name="consent" value="1" required>/);
    const login = phonePage('en', 'uid1', { ctx: ctx('login') });
    expect(login).toMatch(/<input type="checkbox" id="consent" name="consent" value="1">/); // hidden by CSS in login mode, so it cannot block a login
    expect(login).toContain("c.required=m==='register'");
  });
});
