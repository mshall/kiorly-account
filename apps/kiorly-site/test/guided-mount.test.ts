// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { guidedBody } from '../src/guided-page';
import { mountGuided } from '../src/guided-ui';

describe('guided sandbox mount (P1): sector isolation in /try/', () => {
  afterEach(() => { document.body.innerHTML = ''; });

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
});