/**
 * Licensed visuals from the private @kiorly/premium package. Nothing of it is in this repository: the deploy copies the compiled build under
 * /premium/. Without it (CI, local) the manifest is empty, every section stays hidden and the page keeps its own visuals.
 */
import { loadPremium } from './premium-loader.mjs';

type Manifest = { families?: Record<string, unknown> } | null;

/** Runs `fn` once the element is close to the screen: the visuals are heavy and most are far down the page. */
function whenNear(el: Element, fn: () => void): void {
  const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: '300px' });
  io.observe(el);
}

export async function mountPremium(doc: Document = document): Promise<void> {
  const sections = [...doc.querySelectorAll<HTMLElement>('[data-premium]')];
  const cta = doc.querySelector<HTMLElement>('.hero a.btn.big');
  if (!sections.length && !cta) return;
  const manifest = (await fetch('/premium/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as Manifest;
  const has = (family: string) => !!manifest?.families?.[family];
  for (const section of sections) {
    const family = section.dataset.premium ?? '';
    const host = section.querySelector<HTMLElement>('[data-premium-host]');
    if (!has(family) || !host) continue;
    const fallback = section.querySelector<HTMLElement>('[data-premium-fallback]');
    let options: Record<string, unknown>;
    try { options = JSON.parse(section.dataset.options ?? '') as Record<string, unknown>; } catch { continue; }
    section.hidden = false;
    whenNear(section, () => void (async () => {
      const handle = (await loadPremium(family))?.mount(host, options);
      if (!handle) { section.hidden = !fallback; return; }
      if (fallback) fallback.hidden = true;
      // the light beam and specks sit inside the orbit's dark stage
      const stage = host.querySelector<HTMLElement>('.ysp');
      if (stage && has('haelith')) (await loadPremium('haelith'))?.mount(stage, { effect: 'beam' });
    })());
  }
  // colour light running round the hero's main call to action; the button keeps its own colour
  if (cta && has('haelith')) (await loadPremium('haelith'))?.mount(cta, { effect: 'glow' });
}
