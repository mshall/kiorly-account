// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { renderSectorRoiForm } from '../src/sector-calc-render';
import { mountCalculators } from '../src/calc';

const host = () => {
  const wrap = document.createElement('div');
  wrap.dataset.calc = '';
  wrap.dataset.lang = 'en';
  wrap.dataset.sector = 'clinic';
  wrap.innerHTML = `<form data-roi novalidate>${renderSectorRoiForm('en')}</form>`
    + `<form data-cost novalidate><h3 id="cost-h"></h3><div data-cost-published></div><div data-cost-quote hidden>`
    + `<input name="monthlyBenefit" value=""><input name="monthlyAddOns" value=""><input name="monthlyFee" value=""><input name="setup" value="">`
    + `</div><div data-cost-out></div></form>`;
  document.body.append(wrap);
  return wrap;
};

afterEach(() => { document.body.innerHTML = ''; });

describe('calculator mount: deferred validation on load', () => {
  it('quote-only max-viable form does not mark required fields on first paint', () => {
    const root = host();
    mountCalculators(root, { lang: 'en' });
    root.dataset.quoteOnly = '1';
    const quote = root.querySelector('[data-cost-quote]') as HTMLElement;
    quote.hidden = false;
    root.querySelector<HTMLFormElement>('[data-cost]')!.dispatchEvent(new Event('input'));
    expect(root.querySelector<HTMLElement>('[data-cost-out]')!.dataset.state).toBe('idle');
    expect(root.querySelector('[name="monthlyBenefit"]')!.getAttribute('aria-invalid')).toBeNull();
    root.querySelector<HTMLInputElement>('[name="monthlyBenefit"]')!.dispatchEvent(new Event('blur', { bubbles: true }));
    root.querySelector<HTMLFormElement>('[data-cost]')!.dispatchEvent(new Event('input'));
    expect(root.querySelector<HTMLElement>('[data-cost-out]')!.dataset.state).toBe('invalid');
    expect(root.querySelector('[name="monthlyBenefit"]')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('nursing ROI shows results on load without aria-invalid when defaults are valid', () => {
    const root = host();
    mountCalculators(root, { lang: 'en' });
    document.dispatchEvent(new CustomEvent('kx-sector-roi', { detail: { product: 'nurse', published: false } }));
    expect(root.querySelector<HTMLElement>('[data-roi-out]')!.dataset.state).toBe('ok');
    expect(root.querySelector('[data-roi] [aria-invalid="true"]')).toBeNull();
  });
});