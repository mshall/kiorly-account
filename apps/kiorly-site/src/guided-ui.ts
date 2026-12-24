/** Browser side of the guided sandbox: renders the pure state machine in guided.ts and the V4-P1-CONV tenant in guided-sandbox.ts. */
import type { Lang } from './config';
import { esc } from './html';
import { GUIDED_UI as U, TASKS, choose, current, lastConsequence, reset, undo, view, type Receipt, type State, type TaskId } from './guided';
import {
  DEMO_PERSONAS,
  SANDBOX_FLAGS,
  SANDBOX_STORAGE_KEY,
  SANDBOX_UI as S,
  applySectorState,
  canChargeRealPayment,
  canDispatchExternalDelivery,
  canUseStep,
  conversionQuery,
  createTenant,
  personaById,
  remainingQuota,
  resetSector,
  restoreTenant,
  serializeTenant,
  stateFor,
  switchPersona,
  type SandboxTenant,
} from './guided-sandbox';
import { browserTokenStore, createSandboxSync, resumeLink, type ConversionPreview } from './guided-sync';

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

/** The configured label of the conversion button (the page writes it on the sandbox root; absent = the default mode's wording). */
function ctaNextLabel(): string {
  return typeof document === 'undefined' ? '' : document.querySelector<HTMLElement>('[data-sandbox-root]')?.dataset.ctaNext ?? '';
}

function doneActions(s: State, l: Lang): string {
  // Conversion link carries only allowlisted module/type/product — never people or transactions.
  const demo = `/${l}/request-demo/?${conversionQuery(s.task)}`;
  const explore = `/${l}/try/#try-${NEXT_TASK[s.task]}`;
  return `<p class="gd-step" id="gd-done-${s.task}">${esc(U.doneTitle[l])}</p>`
    + `<div class="gd-opts gd-done-opts" role="group" aria-labelledby="gd-done-${s.task}">`
    + `<a class="btn" href="${esc(demo)}" data-done-cta="full" data-conversion-allowlist="module,type,product">${esc(ctaNextLabel() || U.next[l])}</a>`
    + `<a class="btn ghost" href="${esc(explore)}" data-done-cta="explore">${esc(U.exploreOther[l])}</a>`
    + `<button type="button" class="btn ghost" data-reset data-done-cta="retry">${esc(U.retry[l])}</button>`
    + `</div>`;
}

export function renderGuided(s: State, l: Lang, tenant?: SandboxTenant): string {
  const k = TASKS[s.task]; const v = view(s); const step = current(s); const cons = lastConsequence(s);
  const money = moneyTable(v, l);
  const receipt = v.receipt ? receiptPanel(v.receipt, l) : '';
  const rows = v.rows.length
    ? `<ul class="kc-list">${v.rows.map((r) => `<li class="kc-row"><span class="kc-row-main"><span class="kc-row-title">${esc(r.label[l])}</span></span><span class="kc-chip kc-chip--quiet gd-${r.tone}">${esc(r.value[l])}</span></li>`).join('')}</ul>`
    : `<p class="gd-empty">${esc(U.empty[l])}</p>`;
  const blocked = tenant && !canUseStep(tenant).ok && !view(s).done;
  const action = blocked
    ? `<p class="gd-step" role="status">${esc(S.quotaBlocked[l])}</p>`
    : step
      ? `<p class="gd-step">${esc(U.step[l])} <bdi>${v.progress[0] + 1}</bdi> ${esc(U.of[l])} <bdi>${v.progress[1]}</bdi></p><p class="gd-prompt" id="gd-prompt-${s.task}">${esc(step.prompt[l])}</p><div class="gd-opts" role="group" aria-labelledby="gd-prompt-${s.task}">${step.options.map((o, i) => `<button type="button" class="btn${i ? ' ghost' : ''}" data-pick="${esc(o.id)}">${esc(o.label[l])}</button>`).join('')}</div>`
      : doneActions(s, l);
  return `<div class="gd-grid"><div class="kc-card gd-act">${action}<p class="gd-cons" role="status" aria-live="polite">${cons ? esc(cons[l]) : ''}</p><p class="gd-tools"><button type="button" class="btn ghost small" data-undo${s.picks.length ? '' : ' disabled'}>${esc(U.undo[l])}</button> <button type="button" class="btn ghost small" data-reset${s.picks.length ? '' : ' disabled'}>${esc(U.reset[l])}</button></p></div><div class="kc-card gd-view"><p class="kc-label">${esc(U.workspace[l])} (${esc(k.name[l])})</p>${rows}${money}${receipt}</div></div>`;
}

/** Hero chrome: tenant id, demo persona switcher, guards, quota. */
export function renderSandboxChrome(tenant: SandboxTenant, l: Lang, extra: { resume?: string | null; preview?: ConversionPreview | null } = {}): string {
  const persona = personaById(tenant.personaId)!;
  const q = remainingQuota(tenant);
  const opts = DEMO_PERSONAS.map((p) => `<option value="${esc(p.id)}"${p.id === tenant.personaId ? ' selected' : ''}>${esc(p.label[l])}</option>`).join('');
  return `<div class="gd-sandbox" data-sandbox-chrome data-tenant="${esc(tenant.id)}" data-external-delivery="${SANDBOX_FLAGS.externalDeliveryEnabled ? '1' : '0'}" data-real-payments="${SANDBOX_FLAGS.realPaymentsEnabled ? '1' : '0'}">`
    + `<p class="gd-sandbox-id"><span class="kc-chip kc-chip--quiet">${esc(S.tenant[l])}</span> <bdi data-tenant-id>${esc(tenant.id)}</bdi></p>`
    + `<p class="gd-sandbox-persona"><label for="gd-persona">${esc(S.persona[l])}</label> <select id="gd-persona" data-persona>${opts}</select></p>`
    + `<p class="gd-sandbox-meta" role="note">${esc(S.resume[l])} ${esc(S.noExternal[l])} ${esc(S.noPay[l])}</p>`
    + `<p class="gd-sandbox-quota"><span>${esc(S.quotaSteps[l])}: <bdi data-quota-steps>${q.steps}</bdi></span> · <span>${esc(S.quotaResets[l])}: <bdi data-quota-resets>${q.resets}</bdi></span></p>`
    + (extra.resume ? `<p class="gd-sandbox-resume"><label for="gd-resume">${esc(S.resumeLink[l])}</label> <input id="gd-resume" readonly dir="ltr" data-resume-link value="${esc(extra.resume)}"> <small class="muted">${esc(S.resumeNote[l])}</small></p>` : '')
    + (extra.preview ? `<p class="gd-sandbox-preview muted" data-conversion-preview>${esc(S.previewLead[l])} ${extra.preview.copied.length ? extra.preview.copied.map((c) => esc(c.product)).join(', ') : esc(S.previewNone[l])}. ${esc(S.previewNot[l])}</p>` : '')
    + `<p class="gd-tools"><button type="button" class="btn ghost small" data-wipe-sandbox>${esc(S.wipe[l])}</button></p>`
    + `</div>`;
}

function safeStorage(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}

function loadOrCreate(now: Date): SandboxTenant {
  const store = safeStorage();
  const restored = restoreTenant(store?.getItem(SANDBOX_STORAGE_KEY) ?? null, now);
  if (restored) return restored;
  const fresh = createTenant(now);
  try { store?.setItem(SANDBOX_STORAGE_KEY, serializeTenant(fresh)); } catch { /* private mode */ }
  return fresh;
}

function persist(tenant: SandboxTenant): void {
  try { safeStorage()?.setItem(SANDBOX_STORAGE_KEY, serializeTenant(tenant)); } catch { /* private mode */ }
}

function wipeStorage(): void {
  try { safeStorage()?.removeItem(SANDBOX_STORAGE_KEY); } catch { /* private mode */ }
}

/** Mounts every `[data-guided]` section under one shared prospect sandbox tenant. */
export function mountGuided(l: Lang, now: () => Date = () => new Date(), opts: { fetchImpl?: typeof fetch } = {}): { ready: Promise<void> } {
  let tenant = loadOrCreate(now());
  const chrome = document.querySelector<HTMLElement>('[data-sandbox-root]');
  const endpoint = chrome?.dataset.sandboxEndpoint;
  const sync = endpoint ? createSandboxSync({ endpoint, store: browserTokenStore(), fetchImpl: opts.fetchImpl }) : null;
  let preview: ConversionPreview | null = null;
  const paintChrome = () => {
    if (!chrome) return;
    const tok = sync?.token();
    chrome.innerHTML = renderSandboxChrome(tenant, l, { resume: tok ? resumeLink(window.location.origin, window.location.pathname, tok) : null, preview });
  };
  /** Mirror a change to the server; its quotas are the authority, so its counts replace ours. */
  const mirror = () => { void sync?.push(tenant).then((srv) => { if (srv) { tenant = { ...tenant, quota: srv.quota }; persist(tenant); } return sync.preview(); }).then((p) => { if (p) preview = p; paintChrome(); }).catch(() => undefined); };
  const repaintAll = () => { for (const [id, m] of mounts) { m.set(stateFor(tenant, id)); m.el.innerHTML = renderGuided(m.get(), l, tenant); } paintChrome(); };

  const mounts = new Map<TaskId, { el: HTMLElement; get: () => State; set: (s: State) => void }>();

  for (const sec of document.querySelectorAll<HTMLElement>('[data-guided]')) {
    const mount = sec.querySelector<HTMLElement>('[data-guided-mount]'); const id = sec.dataset.guided as TaskId;
    if (!mount || !TASKS[id]) continue;
    let s = stateFor(tenant, id);
    const paint = (focus: string | null) => {
      mount.innerHTML = renderGuided(s, l, tenant);
      const target = focus ? mount.querySelector<HTMLElement>(focus) : null;
      target?.focus();
    };
    mounts.set(id, { el: mount, get: () => s, set: (n) => { s = n; } });
    mount.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement | HTMLAnchorElement>('button, a');
      if (!b || (b instanceof HTMLButtonElement && b.disabled)) return;
      if (b instanceof HTMLButtonElement && b.dataset.pick) {
        // Guards stay hard-off even if a UI path labelled «delivery» or «cash» is chosen — those stay synthetic.
        if (canDispatchExternalDelivery(tenant) || canChargeRealPayment(tenant)) return;
        const before = s;
        const next = choose(s, b.dataset.pick);
        if (next === before) return;
        const applied = applySectorState(tenant, next, now(), { countStep: true });
        if (!applied) { paint(null); paintChrome(); return; }
        tenant = applied;
        s = stateFor(tenant, id);
        persist(tenant); mirror();
        paintChrome();
        paint(view(s).receipt ? '[data-receipt]' : '[data-pick], [data-done-cta], .gd-act a.btn');
      } else if (b instanceof HTMLButtonElement && 'undo' in b.dataset) {
        const next = undo(s);
        const applied = applySectorState(tenant, next, now(), { countStep: false });
        if (!applied) return;
        tenant = applied;
        s = stateFor(tenant, id);
        persist(tenant); mirror();
        paintChrome();
        paint('[data-pick]');
      } else if (b instanceof HTMLButtonElement && 'reset' in b.dataset) {
        const wiped = resetSector(tenant, id, now());
        if (!wiped) { paintChrome(); return; }
        tenant = wiped;
        s = reset(s);
        persist(tenant); mirror();
        paintChrome();
        paint('[data-pick]');
      }
    });
    paint(null);
  }

  paintChrome();
  chrome?.addEventListener('change', (e) => {
    const sel = (e.target as Element).closest<HTMLSelectElement>('select[data-persona]');
    if (!sel) return;
    const next = switchPersona(tenant, sel.value, now());
    if (!next) { paintChrome(); return; }
    tenant = next;
    persist(tenant); mirror();
    paintChrome();
  });
  chrome?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-wipe-sandbox]');
    if (!b) return;
    wipeStorage();
    tenant = createTenant(now());
    persist(tenant);
    preview = null;
    repaintAll();
    void sync?.discard().then(() => sync.start('')).then((t) => { if (t) { mirror(); } paintChrome(); }).catch(() => undefined);
  });
  // resume (or create) the server-side tenant: a resumed one replaces the local one, a new one is filled from what the prospect already did here
  const ready = (async () => {
    if (!sync) return;
    const hash = window.location.hash;
    const srv = await sync.start(hash);
    if (/resume=/.test(hash)) { try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch { /* sandboxed */ } }
    if (!srv) return;
    const serverEmpty = Object.values(srv.sectors).every((p) => !p?.length);
    const localHasWork = Object.values(tenant.sectors).some((p) => p?.length);
    if (serverEmpty && localHasWork) mirror(); else { tenant = srv; persist(tenant); preview = await sync.preview(); repaintAll(); return; }
    paintChrome();
  })().catch(() => undefined);
  return { ready };
}
