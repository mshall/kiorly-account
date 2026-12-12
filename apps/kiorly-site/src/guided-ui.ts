/** Browser side of the guided sandbox: renders the pure state machine in guided.ts. No network, no storage; a reload is a reset. */
import type { Lang } from './config';
import { esc } from './html';
import { GUIDED_UI as U, TASKS, choose, current, lastConsequence, reset, start, undo, view, type State, type TaskId } from './guided';

export function renderGuided(s: State, l: Lang): string {
  const k = TASKS[s.task]; const v = view(s); const step = current(s); const cons = lastConsequence(s);
  const money = v.money ? `<table class="gd-money"><caption class="sr">${esc(U.workspace[l])}</caption><tbody>${([['billed', v.money.billed], ['collected', v.money.collected], ['outstanding', v.money.outstanding], ['refunded', v.money.refunded]] as const).map(([key, n]) => `<tr><th scope="row">${esc(U[key][l])}</th><td><bdi>${n.toLocaleString('en-US')}</bdi> ${esc(U.egp[l])}</td></tr>`).join('')}</tbody></table>` : '';
  const rows = v.rows.length ? `<ul class="kc-list">${v.rows.map((r) => `<li class="kc-row"><span class="kc-row-main"><span class="kc-row-title">${esc(r.label[l])}</span></span><span class="kc-chip kc-chip--quiet gd-${r.tone}">${esc(r.value[l])}</span></li>`).join('')}</ul>` : `<p class="gd-empty">${esc(U.empty[l])}</p>`;
  const action = step
    ? `<p class="gd-step">${esc(U.step[l])} <bdi>${v.progress[0] + 1}</bdi> ${esc(U.of[l])} <bdi>${v.progress[1]}</bdi></p><p class="gd-prompt" id="gd-prompt-${s.task}">${esc(step.prompt[l])}</p><div class="gd-opts" role="group" aria-labelledby="gd-prompt-${s.task}">${step.options.map((o, i) => `<button type="button" class="btn${i ? ' ghost' : ''}" data-pick="${esc(o.id)}">${esc(o.label[l])}</button>`).join('')}</div>`
    : `<p class="gd-step">${esc(U.doneTitle[l])}</p><p><a class="btn" href="/${l}/request-demo/">${esc(U.next[l])}</a></p>`;
  return `<div class="gd-grid"><div class="kc-card gd-act">${action}<p class="gd-cons" role="status" aria-live="polite">${cons ? esc(cons[l]) : ''}</p><p class="gd-tools"><button type="button" class="btn ghost small" data-undo${s.picks.length ? '' : ' disabled'}>${esc(U.undo[l])}</button> <button type="button" class="btn ghost small" data-reset${s.picks.length ? '' : ' disabled'}>${esc(U.reset[l])}</button></p></div><div class="kc-card gd-view"><p class="kc-label">${esc(U.workspace[l])} (${esc(k.name[l])})</p>${rows}${money}</div></div>`;
}

/** Mounts every `[data-guided]` section. The focus returns to the first control after each change, so keyboard use is not lost on re-render. */
export function mountGuided(l: Lang): void {
  for (const sec of document.querySelectorAll<HTMLElement>('[data-guided]')) {
    const mount = sec.querySelector<HTMLElement>('[data-guided-mount]'); const id = sec.dataset.guided as TaskId;
    if (!mount || !TASKS[id]) continue;
    let s = start(id);
    const paint = (focus: string | null) => { mount.innerHTML = renderGuided(s, l); if (focus) mount.querySelector<HTMLElement>(focus)?.focus(); };
    mount.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button, a'); if (!b || b.disabled) return;
      if (b.dataset.pick) { s = choose(s, b.dataset.pick); paint('[data-pick], .gd-act a.btn'); }
      else if ('undo' in b.dataset) { s = undo(s); paint('[data-pick]'); }
      else if ('reset' in b.dataset) { s = reset(s); paint('[data-pick]'); }
    });
    paint(null);
  }
}
