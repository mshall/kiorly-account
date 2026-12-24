/** Page body for /ar|en/try/: the guided sandbox tasks (Depth Master 12.1 + V4-P1-CONV). Static HTML; guided-ui.ts makes it interactive. */
import type { Lang } from './config';
import { esc } from './html';
import { GUIDED_UI as U, TASK_IDS, TASKS } from './guided';
import { SANDBOX_UI as S } from './guided-sandbox';

export function guidedBody(l: Lang, sandboxEndpoint: string | null = null, ctaNext: string | null = null): string {
  const sections = TASK_IDS.map((id) => {
    const k = TASKS[id];
    return `<section class="gd-task" id="try-${id}" data-guided="${id}" aria-labelledby="gd-h-${id}"><div class="wrap">
<h2 id="gd-h-${id}">${esc(k.name[l])}</h2><p class="lead">${esc(k.intro[l])}</p>
<p class="gd-meta"><span class="kc-chip kc-chip--quiet">${esc(U.preview[l].split('.')[0]!)}</span> <span>${esc(U.about[l])} ${k.seconds} ${esc(U.seconds[l])}</span></p>
<noscript><p>${esc(U.noscript[l])}</p><ol>${k.steps.map((s) => `<li>${esc(s.prompt[l])}</li>`).join('')}</ol></noscript>
<div class="gd-mount" data-guided-mount></div>
<details class="gd-notes"><summary>${esc(U.limits[l])}</summary><p>${esc(k.limits[l])}</p><p><strong>${esc(U.proof[l])}.</strong> ${esc(k.proof[l])}</p></details>
</div></section>`;
  }).join('');
  const sandbox = `<div class="wrap gd-sandbox-wrap" data-sandbox-root${ctaNext ? ` data-cta-next="${esc(ctaNext)}"` : ''}${sandboxEndpoint ? ` data-sandbox-endpoint="${esc(sandboxEndpoint)}"` : ''} aria-live="polite"><p class="gd-sandbox-fallback">${esc(S.resume[l])} ${esc(S.noExternal[l])} ${esc(S.noPay[l])}</p></div>`;
  return `<section class="hero small pd-hero" id="top" aria-labelledby="hero-h"><div class="wrap"><h1 id="hero-h">${esc(U.title[l])}</h1><p class="lead">${esc(U.lead[l])}</p><p class="gd-banner" role="note">${esc(U.preview[l])}</p><ul class="chips">${TASK_IDS.map((id) => `<li><a href="#try-${id}">${esc(TASKS[id].name[l])}</a></li>`).join('')}</ul></div>${sandbox}</section>${sections}`;
}
