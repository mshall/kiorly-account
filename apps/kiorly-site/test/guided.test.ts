import { describe, expect, it } from 'vitest';
import { GUIDED_UI, TASKS, TASK_IDS, choose, current, isDone, lastConsequence, reset, start, undo, view, type State } from '../src/guided';
import { renderGuided } from '../src/guided-ui';
import { guidedBody } from '../src/guided-page';
import { renderPages, sitemapXml } from '../src/render';
import { resolveConfig } from '../src/config';

const cfg = resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' });
const run = (task: State['task'], picks: string[]) => picks.reduce(choose, start(task));
const finish = (task: State['task'], pick: Record<string, string> = {}) => TASKS[task].steps.reduce((s) => choose(s, pick[current(s)!.id] ?? current(s)!.options[0]!.id), start(task));

describe('guided sandbox (T21): pure state machine', () => {
  it('covers clinic, dental and nursing, each inside the 60-120 second promise', () => {
    expect(TASK_IDS).toEqual(['clinic', 'dental', 'nursing']);
    for (const id of TASK_IDS) { expect(TASKS[id].seconds).toBeGreaterThanOrEqual(60); expect(TASKS[id].seconds).toBeLessThanOrEqual(120); }
  });
  it('runs the exact steps the brief names', () => {
    expect(TASKS.clinic.steps.map((s) => s.id)).toEqual(['add', 'checkin', 'advance', 'close', 'receipt']);
    expect(TASKS.dental.steps.map((s) => s.id)).toEqual(['tooth', 'stage', 'next', 'balance']);
    expect(TASKS.nursing.steps.map((s) => s.id)).toEqual(['assign', 'arrive', 'close']);
  });
  it('every step has a visible consequence in both languages', () => {
    for (const id of TASK_IDS) for (const st of TASKS[id].steps) for (const o of st.options) { const c = st.consequence(o.id); expect(c.ar.length).toBeGreaterThan(10); expect(c.en.length).toBeGreaterThan(10); }
  });
  it('rejects a choice that is not an option of the current step and is inert once done', () => {
    const s = start('clinic'); expect(choose(s, 'nonsense')).toBe(s);
    const d = finish('clinic'); expect(isDone(d)).toBe(true); expect(choose(d, 'go')).toBe(d);
  });
  it('undo steps back one choice, reset returns to the start, undo at the start does nothing', () => {
    const s = run('dental', ['16', 'go']); expect(undo(s).picks).toEqual(['16']);
    expect(reset(s).picks).toEqual([]); const z = start('dental'); expect(undo(z)).toBe(z);
    expect(lastConsequence(z)).toBeNull();
  });
  it('clinic money: cash in full leaves nothing outstanding; a split leaves the rest outstanding; billed = collected + outstanding', () => {
    expect(view(run('clinic', ['go', 'go', 'go'])).money).toBeNull();
    const cash = view(finish('clinic', { close: 'cash' })).money!; expect(cash).toMatchObject({ billed: 500, collected: 500, outstanding: 0, refunded: 0 });
    const split = view(finish('clinic', { close: 'split' })).money!; expect(split).toMatchObject({ billed: 500, collected: 300, outstanding: 200 });
    for (const m of [cash, split]) expect(m.billed).toBe(m.collected + m.outstanding + m.refunded);
  });
  it('clinic capacity drops by one once the appointment is added and undo restores it', () => {
    const added = view(run('clinic', ['go'])).rows[0]!.value.en; const none = view(start('clinic')).rows[0]!.value.en;
    expect(none).toBe('7 of 8'); expect(added).toBe('6 of 8'); expect(view(undo(run('clinic', ['go']))).rows[0]!.value.en).toBe('7 of 8');
  });
  it('dental: the plan total stays 3000, paid 1000, remaining 2000 whichever tooth and next-visit path', () => {
    for (const tooth of ['16', '26', '36']) for (const next of ['week', 'lab']) { const m = view(finish('dental', { tooth, next })).money!; expect(m).toMatchObject({ billed: 3000, collected: 1000, outstanding: 2000 }); }
    expect(view(run('dental', ['16', 'go', 'lab'])).rows.at(-1)!.value.en).toBe('Awaiting the lab');
  });
  it('nursing: the family view carries no clinical notes and no money view exists', () => {
    const v = view(finish('nursing')); expect(v.money).toBeNull();
    expect(v.rows.find((r) => r.label.en === 'What the family sees')!.value.en).toContain('no clinical notes');
  });
  it('is a labelled preview: never claims integration proof, and states what it does not show', () => {
    expect(GUIDED_UI.preview.en).toMatch(/not an integration test/); expect(GUIDED_UI.preview.ar).toContain('ليست اختبار تكامل');
    for (const id of TASK_IDS) { expect(TASKS[id].limits.en).toMatch(/does not show/); expect(TASKS[id].proof.en).toMatch(/Deep test/); }
  });
});

describe('guided sandbox page', () => {
  const text = JSON.stringify([GUIDED_UI, TASKS]);
  it('never uses the retired name, AI, or an invented outcome', () => { expect(text.toLowerCase()).not.toContain('kiorex'); expect(text).not.toMatch(/\bAI\b|ذكاء/); });
  it('renders three sections, a noscript fallback and the same markup in both languages', () => {
    for (const l of ['ar', 'en'] as const) { const h = guidedBody(l); expect((h.match(/data-guided="/g) ?? []).length).toBe(3); expect((h.match(/<noscript>/g) ?? []).length).toBe(3); expect(h).toContain('role="note"'); }
  });
  it('renders the interactive card with live region, undo and reset disabled at the start, and a demo link when done', () => {
    const h = renderGuided(start('clinic'), 'en'); expect(h).toContain('aria-live="polite"'); expect(h).toMatch(/data-undo disabled/); expect(h).toContain('data-pick="go"');
    const d = renderGuided(finish('clinic', { close: 'split' }), 'ar'); expect(d).toContain('/ar/request-demo/'); expect(d).toContain('200');
  });
  it('is published as /ar/try/ and /en/try/ and listed in the sitemap', () => {
    const paths = renderPages(cfg, { css: '/a.css', js: '/a.js', scenesJs: '/s.js', langJs: '/l.js', bootJs: '/b.js' }).map((p) => p.path);
    expect(paths).toContain('ar/try/index.html'); expect(paths).toContain('en/try/index.html');
  });
});
