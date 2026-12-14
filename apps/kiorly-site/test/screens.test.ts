// @vitest-environment jsdom
import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mountApply } from '../src/apply-open';
import { renderComparison, type PlansLabels, type PlanView } from '../src/plans';
import { applyBlock, APPLY } from '../src/screens';
import { SHOTS } from '../src/screens';
import type { SiteConfig } from '../src/config';

const L = { compare: 'Compare plans', feature: 'Feature', yes: 'Included', no: 'Not included' } as PlansLabels;
const plan = (id: string, features: string[]): PlanView => ({ id, name: id, summary: null, limits: [], features, prices: [], quoteOnly: false, highlight: false });

describe('product screens', () => {
  it('every screen named on the page is a file in the repository', () => {
    for (const s of [...SHOTS.en, ...SHOTS.ar]) expect(existsSync(path.resolve(__dirname, '../assets/shots', `${s.file}.webp`))).toBe(true);
  });
});

describe('plan comparison', () => {
  it('lists only what the plans carry and marks each plan', () => {
    const host = document.createElement('div'); host.innerHTML = renderComparison([plan('a', ['Records']), plan('b', ['Records', '<b>Video</b>'])], L);
    expect([...host.querySelectorAll('tbody th')].map((e) => e.textContent)).toEqual(['Records', '<b>Video</b>']);
    expect([...host.querySelectorAll('tbody tr')][1]!.textContent).toContain('Not included');
    expect(host.querySelector('b')).toBeNull();
  });
  it('is absent with one plan', () => { expect(renderComparison([plan('a', ['Records'])], L)).toBe(''); });
});

describe('application link', () => {
  const box = () => { const e = document.createElement('div'); e.innerHTML = '<p data-apply-closed></p><p data-apply-open hidden></p>'; return e; };
  const answer = (enabled: boolean) => (async () => new Response(JSON.stringify({ flags: { f: { enabled } } }))) as typeof fetch;
  it('stays closed unless the platform says the portal is on', async () => {
    for (const fetchImpl of [answer(false), (async () => { throw new Error('offline'); }) as typeof fetch]) {
      const e = box(); expect(await mountApply(e, { endpoint: 'https://x.test/f', flag: 'f', fetchImpl })).toBe(false);
      expect(e.querySelector<HTMLElement>('[data-apply-open]')!.hidden).toBe(true);
    }
    const e = box(); expect(await mountApply(e, { endpoint: 'https://x.test/f', flag: 'f', fetchImpl: answer(true) })).toBe(true);
    expect(e.querySelector<HTMLElement>('[data-apply-open]')!.hidden).toBe(false);
  });
});

describe('enrollment availability (R13): one authoritative state', () => {
  const cfg = { plansEndpoint: 'https://api.test.kiorex.com/public/plans', homeUrl: 'https://business.test.kiorly.com' } as unknown as SiteConfig;
  it('renders a closed default whose sentences never claim online completion, and an open state that never says "not open"', () => {
    for (const l of ['ar', 'en'] as const) {
      const host = document.createElement('div'); host.innerHTML = applyBlock(cfg, l);
      const root = host.querySelector<HTMLElement>('[data-enrollment]')!;
      expect(root.dataset.enrollment).toBe('closed');
      const closed = host.querySelector<HTMLElement>('[data-apply-closed]')!, open = host.querySelector<HTMLElement>('[data-apply-open]')!;
      expect(closed.hidden).toBe(false); expect(open.hidden).toBe(true);
      // nothing sits outside a state: the only text outside the two panels is the heading
      const outside = [...root.children].filter((c) => c !== closed && c !== open && c.tagName !== 'H3');
      expect(outside).toEqual([]);
      expect(closed.textContent).not.toMatch(/يمكنك استكمال|You can complete/);
      expect(open.textContent).not.toMatch(/لم تُفتح|لم يُفتح|not open yet/);
      expect(closed.querySelector('a')).toBeNull(); // no apply link while closed
      expect(open.querySelector('a')!.getAttribute('href')).toBe(`https://business.test.kiorly.com/${l}/apply`);
      expect(APPLY.states.closed.lead[l]).not.toBe(APPLY.states.open.lead[l]);
    }
  });
  it('switches to open as a whole when the flag is on, and stays closed otherwise', async () => {
    const host = document.createElement('div'); host.innerHTML = applyBlock(cfg, 'ar');
    const root = host.querySelector<HTMLElement>('[data-enrollment]')!;
    expect(await mountApply(root, { endpoint: 'https://x.test/f', flag: 'f', fetchImpl: (async () => new Response(JSON.stringify({ flags: { f: { enabled: false } } }))) as typeof fetch })).toBe(false);
    expect(root.dataset.enrollment).toBe('closed');
    expect(await mountApply(root, { endpoint: 'https://x.test/f', flag: 'f', fetchImpl: (async () => new Response(JSON.stringify({ flags: { f: { enabled: true } } }))) as typeof fetch })).toBe(true);
    expect(root.dataset.enrollment).toBe('open');
    expect(root.querySelector<HTMLElement>('[data-apply-closed]')!.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-apply-open]')!.hidden).toBe(false);
  });
});
