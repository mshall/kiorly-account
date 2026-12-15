// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { guidedBody } from '../src/guided-page';
import { mountGuided } from '../src/guided-ui';
import { SANDBOX_STORAGE_KEY } from '../src/guided-sandbox';

describe('guided sandbox mount (P1): sector isolation in /try/', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    try { sessionStorage.removeItem(SANDBOX_STORAGE_KEY); } catch { /* ignore */ }
  });

  it('progress in one sector does not change another sector mount', () => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = guidedBody('en');
    mountGuided('en');
    const clinic = document.querySelector<HTMLElement>('[data-guided="clinic"] [data-guided-mount]')!;
    const dental = document.querySelector<HTMLElement>('[data-guided="dental"] [data-guided-mount]')!;
    clinic.querySelector<HTMLButtonElement>('[data-pick="go"]')!.click();
    clinic.querySelector<HTMLButtonElement>('[data-pick="go"]')!.click();
    expect(clinic.textContent).toContain('6 of 8');
    expect(clinic.textContent).toContain('Waiting, number 3');
    expect(dental.textContent).toContain('Nothing yet');
    dental.querySelector<HTMLButtonElement>('[data-pick="16"]')!.click();
    expect(dental.textContent).toContain('Tooth 16');
    expect(clinic.textContent).toContain('Waiting, number 3');
    clinic.querySelector<HTMLButtonElement>('[data-reset]')!.click();
    expect(clinic.textContent).toContain('7 of 8');
    expect(dental.textContent).toContain('Tooth 16');
  });

  it('V4-P1-CONV: resumes the same synthetic tenant after remount and keeps delivery/payment off', () => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = guidedBody('en');
    const fixed = new Date('2026-12-15T04:47:00.000Z');
    mountGuided('en', () => fixed);
    const id = document.querySelector('[data-tenant-id]')!.textContent!;
    expect(id).toMatch(/^SYN-TENANT-/);
    expect(document.querySelector('[data-external-delivery="0"]')).toBeTruthy();
    expect(document.querySelector('[data-real-payments="0"]')).toBeTruthy();
    document.querySelector<HTMLButtonElement>('[data-guided="clinic"] [data-pick="go"]')!.click();
    document.body.innerHTML = guidedBody('en');
    mountGuided('en', () => fixed);
    expect(document.querySelector('[data-tenant-id]')!.textContent).toBe(id);
    expect(document.querySelector('[data-guided="clinic"] [data-guided-mount]')!.textContent).toContain('6 of 8');
    const sel = document.querySelector<HTMLSelectElement>('select[data-persona]')!;
    sel.value = 'reception';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelector<HTMLSelectElement>('select[data-persona]')!.value).toBe('reception');
    sel.value = 'not-a-persona';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelector<HTMLSelectElement>('select[data-persona]')!.value).toBe('reception');
  });
});