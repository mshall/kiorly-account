/** Browser side of the guided sandbox: renders the pure state machine in guided.ts. No network, no storage; a reload is a reset. */
import type { Lang } from './config';
import { esc } from './html';
import { GUIDED_UI as U, TASK_JOIN, TASKS, choose, current, lastConsequence, reset, start, undo, view, type Receipt, type State, type TaskId } from './guided';

function moneyTable(v: ReturnType<typeof view>, l: Lang): string {
  if (!v.money) return '';
  return `<table class="gd-money"><caption class="sr">${esc(U.workspace[l])}</caption><tbody>${([['billed', v.money.billed], ['collected', v.money.collected], ['outstanding', v.money.outstanding], ['refunded', v.money.refunded]] as const).map(([key, n]) => `<tr><th scope="row">${esc(U[key][l])}</th><td><bdi>${n.toLocaleString('en-US')}</bdi> ${esc(U.egp[l])}</td></tr>`).join('')}</tbody></table>`;
}

/** Accessible fictitious receipt document (T25). Shown only when the task is done and a receipt exists. */
function receiptPanel(r: Receipt, l: Lang): string {
  const rows: Array<[string, string]> = [
    [U.receiptId[l], r.id],
    [U.receiptFacility[l], r.facility[l]],
    [U.receiptPatient[l], r.patient[l]],
    [U.receiptService[l], r.service[l]],
    [U.receiptCurrency[l], r.currency[l]],
    [U.receiptTotal[l], `${r.total.toLocaleString('en-US')} ${U.egp[l]}`],
    [U.receiptCollected[l], `${r.collected.toLocaleString('en-US')} ${U.egp[l]}`],
    [U.receiptRemaining[l], `${r.remaining.toLocaleString('en-US')} ${U.egp[l]}`],
    [U.receiptMethod[l], r.method[l]],
    [U.receiptDate[l], r.date[l]],
    [U.receiptStatus[l], r.status[l]],
  ];
  return `<article class="gd-receipt" data-receipt tabindex="-1" aria-labelledby="gd-receipt-h">`
    + `<h3 id="gd-receipt-h" class="gd-receipt-h">${esc(U.receiptTitle[l])}</h3>`
    + `<p class="gd-receipt-note">${esc(U.receiptNote[l])}</p>`
    + `<dl class="gd-receipt-dl">${rows.map(([k, v]) => `<div class="gd-receipt-row"><dt>${esc(k)}</dt><dd><bdi>${esc(v)}</bdi></dd></div>`).join('')}</dl>`
    + `</article>`;
}

/** Next sector chip on the same /try/ page so «استكشف منتجًا آخر» stays in the sandbox. */
const NEXT_TASK: Record<TaskId, TaskId> = {
  clinic: 'dental', dental: 'nursing', nursing: 'pharmacy', pharmacy: 'lab', lab: 'radiology', radiology: 'clinic',
};

function doneActions(s: State, l: Lang): string {
  const j = TASK_JOIN[s.task];
  const demo = `/${l}/request-demo/?module=${encodeURIComponent(j.module)}&type=${encodeURIComponent(j.type)}&product=${encodeURIComponent(j.product)}`;
  const explore = `/${l}/try/#try-${NEXT_TASK[s.task]}`;
  return `<p class="gd-step" id="gd-done-${s.task}">${esc(U.doneTitle[l])}</p>`
    + `<div class="gd-opts gd-done-opts" role="group" aria-labelledby="gd-done-${s.task}">`
    + `<a class="btn" href="${esc(demo)}" data-done-cta="full">${esc(U.next[l])}</a>`
    + `<a class="btn ghost" href="${esc(explore)}" data-done-cta="explore">${esc(U.exploreOther[l])}</a>`
    + `<button type="button" class="btn ghost" data-reset data-done-cta="retry">${esc(U.retry[l])}</button>`
    + `</div>`;
}

export function renderGuided(s: State, l: Lang): string {
  const k = TASKS[s.task]; const v = view(s); const step = current(s); const cons = lastConsequence(s);
  const money = moneyTable(v, l);
  const receipt = v.receipt ? receiptPanel(v.receipt, l) : '';
  const rows = v.rows.length
    ? `<ul class="kc-list">${v.rows.map((r) => `<li class="kc-row"><span class="kc-row-main"><span class="kc-row-title">${esc(r.label[l])}</span></span><span class="kc-chip kc-chip--quiet gd-${r.tone}">${esc(r.value[l])}</span></li>`).join('')}</ul>`
    : `<p class="gd-empty">${esc(U.empty[l])}</p>`;
  const action = step
    ? `<p class="gd-step">${esc(U.step[l])} <bdi>${v.progress[0] + 1}</bdi> ${esc(U.of[l])} <bdi>${v.progress[1]}</bdi></p><p class="gd-prompt" id="gd-prompt-${s.task}">${esc(step.prompt[l])}</p><div class="gd-opts" role="group" aria-labelledby="gd-prompt-${s.task}">${step.options.map((o, i) => `<button type="button" class="btn${i ? ' ghost' : ''}" data-pick="${esc(o.id)}">${esc(o.label[l])}</button>`).join('')}</div>`
    : doneActions(s, l);
  return `<div class="gd-grid"><div class="kc-card gd-act">${action}<p class="gd-cons" role="status" aria-live="polite">${cons ? esc(cons[l]) : ''}</p><p class="gd-tools"><button type="button" class="btn ghost small" data-undo${s.picks.length ? '' : ' disabled'}>${esc(U.undo[l])}</button> <button type="button" class="btn ghost small" data-reset${s.picks.length ? '' : ' disabled'}>${esc(U.reset[l])}</button></p></div><div class="kc-card gd-view"><p class="kc-label">${esc(U.workspace[l])} (${esc(k.name[l])})</p>${rows}${money}${receipt}</div></div>`;
}

/** Mounts every `[data-guided]` section. Focus moves to the receipt (when shown) or the first control after each change. */
export function mountGuided(l: Lang): void {
  for (const sec of document.querySelectorAll<HTMLElement>('[data-guided]')) {
    const mount = sec.querySelector<HTMLElement>('[data-guided-mount]'); const id = sec.dataset.guided as TaskId;
    if (!mount || !TASKS[id]) continue;
    let s = start(id);
    const paint = (focus: string | null) => {
      mount.innerHTML = renderGuided(s, l);
      const target = focus ? mount.querySelector<HTMLElement>(focus) : null;
      target?.focus();
    };
    mount.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement | HTMLAnchorElement>('button, a');
      if (!b || (b instanceof HTMLButtonElement && b.disabled)) return;
      if (b instanceof HTMLButtonElement && b.dataset.pick) {
        const before = s;
        s = choose(s, b.dataset.pick);
        // Idempotent: a repeated pick after close/done cannot invent a second payment or receipt.
        if (s === before) return;
        paint(view(s).receipt ? '[data-receipt]' : '[data-pick], [data-done-cta], .gd-act a.btn');
      } else if (b instanceof HTMLButtonElement && 'undo' in b.dataset) {
        s = undo(s);
        paint('[data-pick]');
      } else if (b instanceof HTMLButtonElement && 'reset' in b.dataset) {
        s = reset(s);
        paint('[data-pick]');
      }
    });
    paint(null);
  }
}
