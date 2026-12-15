import { describe, expect, it } from 'vitest';
import { GUIDED_UI, TASKS, TASK_IDS, choose, current, isDone, lastConsequence, normalize, reset, start, switchTask, undo, validPicks, view, type State } from '../src/guided';
import { renderGuided } from '../src/guided-ui';
import { guidedBody } from '../src/guided-page';
import { renderPages, sitemapXml } from '../src/render';
import { resolveConfig } from '../src/config';

const cfg = resolveConfig({ KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' });
const run = (task: State['task'], picks: string[]) => picks.reduce(choose, start(task));
const finish = (task: State['task'], pick: Record<string, string> = {}) => TASKS[task].steps.reduce((s) => choose(s, pick[current(s)!.id] ?? current(s)!.options[0]!.id), start(task));

describe('guided sandbox (T21): pure state machine', () => {
  it('covers the six sectors, each inside the 60-120 second promise', () => {
    expect(TASK_IDS).toEqual(['clinic', 'dental', 'nursing', 'pharmacy', 'lab', 'radiology']);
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
  it('clinic golden path: capacity 7→6, queue 3, split close 500 with 300+200 outstanding', () => {
    const booked = view(run('clinic', ['go']));
    expect(booked.rows[0]!.value.en).toBe('6 of 8');
    const queued = view(run('clinic', ['go', 'go']));
    expect(queued.rows[1]!.value.en).toBe('Waiting, number 3');
    const closed = view(run('clinic', ['go', 'go', 'go', 'split']));
    expect(closed.money).toMatchObject({ billed: 500, collected: 300, outstanding: 200 });
    expect(closed.rows.find((r) => r.label.en === 'Invoice')!.value.en).toContain('200 outstanding');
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
  it('renders six sections, a noscript fallback and the same markup in both languages', () => {
    for (const l of ['ar', 'en'] as const) { const h = guidedBody(l); expect((h.match(/data-guided="/g) ?? []).length).toBe(6); expect((h.match(/<noscript>/g) ?? []).length).toBe(6); expect(h).toContain('role="note"'); }
  });
  it('renders the interactive card with live region, undo and reset disabled at the start, and a demo link when done', () => {
    const h = renderGuided(start('clinic'), 'en'); expect(h).toContain('aria-live="polite"'); expect(h).toMatch(/data-undo disabled/); expect(h).toContain('data-pick="go"');
    const d = renderGuided(finish('clinic', { close: 'split' }), 'ar'); expect(d).toContain('/ar/request-demo/'); expect(d).toContain('module=CLINIC'); expect(d).toContain('type=CLINIC'); expect(d).toContain('product=clinic'); expect(d).toContain('200');
    expect(d).toContain('data-conversion-allowlist="module,type,product"');
    expect(d).toContain('انتهيت من تجربة يوم عمل داخل كيورلي'); expect(d).toContain('اطلب تجربة كاملة'); expect(d).toContain('استكشف منتجًا آخر'); expect(d).toContain('أعد التجربة');
  });
  it('is published as /ar/try/ and /en/try/ and listed in the sitemap', () => {
    const paths = renderPages(cfg, { css: '/a.css', js: '/a.js', scenesJs: '/s.js', langJs: '/l.js', bootJs: '/b.js' }).map((p) => p.path);
    expect(paths).toContain('ar/try/index.html'); expect(paths).toContain('en/try/index.html');
  });
});

describe('guided sandbox K2: pharmacy, laboratory, radiology', () => {
  it('runs the exact steps the brief names', () => {
    expect(TASKS.pharmacy.steps.map((s) => s.id)).toEqual(['review', 'verify', 'route', 'handover']);
    expect(TASKS.lab.steps.map((s) => s.id)).toEqual(['find', 'receive', 'analyse', 'approve', 'view']);
    expect(TASKS.radiology.steps.map((s) => s.id)).toEqual(['referral', 'device', 'schedule', 'move']);
  });
  it('every option of every step reaches the end, with a consequence in both languages', () => {
    for (const id of ['pharmacy', 'lab', 'radiology'] as const) {
      const opts = TASKS[id].steps.map((st) => st.options.map((o) => o.id));
      const walk = (s: State, i: number): void => {
        if (i === opts.length) { expect(isDone(s)).toBe(true); return; }
        for (const o of opts[i]!) { const n = choose(s, o); expect(n).not.toBe(s); const c = lastConsequence(n)!; expect(c.ar.length).toBeGreaterThan(10); expect(c.en.length).toBeGreaterThan(10); walk(n, i + 1); }
      };
      walk(start(id), 0);
    }
  });
  it('reset and undo restore the initial state in each', () => {
    for (const id of ['pharmacy', 'lab', 'radiology'] as const) {
      const done = finish(id); expect(reset(done)).toEqual(start(id)); expect(view(reset(done)).rows).toEqual([]);
      expect(undo(done).picks.length).toBe(done.picks.length - 1);
    }
  });
  it('pharmacy: stock is reserved at review and leaves only at handover; billed = collected + outstanding + refunded', () => {
    const rev = view(run('pharmacy', ['go'])).rows; expect(rev.find((r) => r.label.en === 'Order status')!.value.en).toBe('Partly filled');
    expect(view(run('pharmacy', ['go', 'go', 'pickup'])).money).toBeNull();
    for (const route of ['pickup', 'delivery']) { const m = view(finish('pharmacy', { route })).money!; expect(m.billed).toBe(210); expect(m.billed).toBe(m.collected + m.outstanding + m.refunded); }
  });
  it('lab: status walks collected, received, awaiting approval, released; no report before the signatory approves', () => {
    const st = (n: number) => view(run('lab', ['barcode', 'go', 'go', 'go', 'go'].slice(0, n))).rows[0]!.value.en;
    expect([1, 2, 3, 4].map(st)).toEqual(['Collected', 'Received', 'Awaiting approval', 'Released']);
    expect(view(run('lab', ['barcode', 'go', 'go'])).rows.some((r) => r.label.en === 'Report')).toBe(false);
  });
  it('radiology: the booking is unpaid until collected, and a breakdown moves it once', () => {
    expect(view(run('radiology', ['go', 'room1'])).money).toBeNull();
    const m = view(run('radiology', ['go', 'room1', 'go'])).money!; expect(m).toMatchObject({ billed: 400, collected: 0, outstanding: 400 });
    expect(view(finish('radiology', { move: 'tomorrow' })).rows.find((r) => r.label.en === 'Booking')!.value.en).toBe('Moved to tomorrow 09:00');
  });
  it('is honest: no integration claim, no invented counts, and the lab states the missing read-receipt', () => {
    expect(TASKS.lab.proof.en).toMatch(/read-receipt does not exist/);
    for (const id of ['pharmacy', 'lab', 'radiology'] as const) { expect(TASKS[id].limits.en).toMatch(/does not show/); expect(TASKS[id].proof.en).toMatch(/Deep test/); }
    expect(JSON.stringify([TASKS.pharmacy, TASKS.lab, TASKS.radiology].map((k) => [k.limits, k.proof, k.intro]))).not.toMatch(/guarantee|certified|100%|ضمان/i);
  });
});

/** One default path per sector (12.1 P1) and sector-switch fixture hygiene. */
const PATH_PICKS: Record<State['task'], Record<string, string>> = {
  clinic: { close: 'split' },
  dental: { tooth: '26', next: 'week' },
  nursing: { assign: 'a' },
  pharmacy: { route: 'pickup' },
  lab: { find: 'barcode' },
  radiology: { device: 'room1', move: 'other' },
};

describe('guided sandbox P1 (12.1): one path per sector, reset, no fixture leak', () => {
  it('each of the six sectors completes on its named path and labels fictitious IDs', () => {
    for (const id of TASK_IDS) {
      const done = finish(id, PATH_PICKS[id]);
      expect(isDone(done)).toBe(true);
      expect(view(done).progress).toEqual([TASKS[id].steps.length, TASKS[id].steps.length]);
      const body = JSON.stringify([TASKS[id].intro, view(done).rows]);
      expect(body).toMatch(/fictitious|وهمي|تجريب/i);
    }
    expect(TASKS.lab.intro.en).toContain('SYN-1042');
    expect(view(finish('clinic', PATH_PICKS.clinic)).receipt!.id).toBe('SYN-RCPT-5001');
  });
  it('reset after finish returns the same empty fixture as start', () => {
    for (const id of TASK_IDS) {
      const done = finish(id, PATH_PICKS[id]);
      expect(reset(done)).toEqual(start(id));
      expect(view(reset(done))).toEqual(view(start(id)));
    }
  });
  it('switchTask and parallel states never leak picks across sectors', () => {
    const clinicMid = run('clinic', ['go', 'go', 'go', 'split']);
    const dentalFresh = switchTask('dental');
    const pharmacyFresh = start('pharmacy');
    expect(view(dentalFresh).rows).toEqual([]);
    expect(view(pharmacyFresh).rows).toEqual([]);
    expect(view(clinicMid).money).toMatchObject({ billed: 500, collected: 300, outstanding: 200 });
    expect(validPicks('dental', clinicMid.picks)).toEqual([]);
    const corrupted = normalize({ task: 'dental', picks: clinicMid.picks });
    expect(corrupted).toEqual(start('dental'));
    expect(view(corrupted).rows).toEqual([]);
  });
});

describe('guided sandbox T25: clinic receipt completion and payment idempotency', () => {
  it('shows no receipt until the fifth step; cash and split receipts match the money view', () => {
    expect(view(run('clinic', ['go', 'go', 'go', 'cash'])).receipt).toBeNull();
    const cash = view(finish('clinic', { close: 'cash' }));
    expect(cash.receipt).toMatchObject({ id: 'SYN-RCPT-5001', total: 500, collected: 500, remaining: 0 });
    expect(cash.receipt!.status.en).toMatch(/fictitious/i);
    expect(cash.receipt!.facility.ar).toContain('تجريبية');
    const split = view(finish('clinic', { close: 'split' }));
    expect(split.receipt).toMatchObject({ id: 'SYN-RCPT-5001', total: 500, collected: 300, remaining: 200 });
    expect(split.money).toMatchObject({ billed: 500, collected: 300, outstanding: 200 });
  });
  it('renders receipt fields, moves focus target, and preserves sector on the full-trial link', () => {
    const html = renderGuided(finish('clinic', { close: 'cash' }), 'ar');
    for (const needle of ['SYN-RCPT-5001', 'إيصال وهمي', 'رقم الإيصال', 'المنشأة', 'المريض', 'الخدمة', 'العملة', 'الإجمالي', 'المحصّل', 'المتبقي', 'طريقة الدفع', 'التاريخ', 'الحالة', 'data-receipt', 'module=CLINIC', 'type=CLINIC', 'product=clinic', 'try/#try-dental']) {
      expect(html).toContain(needle);
    }
    expect(html).not.toMatch(/data-pick=/);
  });
  it('refuses a second payment or receipt after the close step (idempotent choose)', () => {
    const closed = run('clinic', ['go', 'go', 'go', 'cash']);
    const moneyOnce = view(closed).money!;
    // cannot re-pick cash on the receipt step
    expect(choose(closed, 'cash')).toBe(closed);
    const done = choose(closed, 'go');
    expect(isDone(done)).toBe(true);
    expect(choose(done, 'go')).toBe(done);
    expect(choose(done, 'cash')).toBe(done);
    expect(view(done).money).toEqual(moneyOnce);
    expect(view(done).receipt!.id).toBe('SYN-RCPT-5001');
    // undo of receipt keeps the single payment; another cash pick is not available
    const back = undo(done);
    expect(view(back).receipt).toBeNull();
    expect(view(back).money).toEqual(moneyOnce);
    expect(current(back)!.id).toBe('receipt');
  });
});
