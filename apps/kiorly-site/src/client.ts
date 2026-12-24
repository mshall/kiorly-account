/** Browser behaviour of the Kiorly page: menu, scroll state, tabs, reveal animations, language memory and the join form. No framework, no network except the lead endpoint. */
import { mountDemoForm } from './demo-inquiry';
import defaults from './form-defaults.json';
import { mountJoinForm } from './form';
import { mountPlans, type PlansLabels } from './plans';
import { mountApply } from './apply-open';
import { bindTabs } from './tabs';
import { mountPremium } from './premium';
import { storeLang, switchTarget } from './lang-pref';
import { intlOf, toLang } from './i18n/locales';
import type { FormConfig } from './lead';
import type { CommercialPayload } from './commercial';

const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// language memory: only the visitor's own pick in the language menu is remembered (localStorage and a cookie); an explicit /fr/ link is for that view only.
// Every option keeps the page, query string and hash.
const pageLang = toLang(document.documentElement.lang);
const syncLangLinks = () => { for (const a of document.querySelectorAll<HTMLAnchorElement>('a.lang')) a.setAttribute('href', switchTarget(location, toLang(a.hreflang))); };
syncLangLinks(); window.addEventListener('hashchange', syncLangLinks); window.addEventListener('kx-url-change', syncLangLinks);
for (const a of document.querySelectorAll<HTMLAnchorElement>('a.lang')) a.addEventListener('click', () => { if (toLang(a.hreflang) !== pageLang) storeLang(toLang(a.hreflang)); });
// the language menu (DESIGN_RULES section 5): Esc closes it and returns focus to the trigger; arrows, Home and End move between the options; a click outside closes it
for (const menu of document.querySelectorAll<HTMLDetailsElement>('[data-lang-menu]')) {
  const trigger = menu.querySelector<HTMLElement>('summary'); const opts = () => [...menu.querySelectorAll<HTMLAnchorElement>('a.lang')];
  menu.addEventListener('keydown', (e) => {
    const list = opts(); const i = list.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === 'Escape' && menu.open) { menu.open = false; trigger?.focus(); e.preventDefault(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!menu.open) { menu.open = true; } const n = e.key === 'ArrowDown' ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1); list[n]?.focus(); e.preventDefault(); }
    else if (e.key === 'Home' && i >= 0) { list[0]?.focus(); e.preventDefault(); }
    else if (e.key === 'End' && i >= 0) { list[list.length - 1]?.focus(); e.preventDefault(); }
  });
  document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
}

// header state and mobile menu
const header = document.querySelector<HTMLElement>('.top');
const onScroll = () => header?.classList.toggle('is-stuck', window.scrollY > 8);
onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]'); const nav = document.querySelector<HTMLElement>('#site-nav');
if (toggle && nav) {
  const set = (open: boolean) => { toggle.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); };
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('a')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { set(false); toggle.focus(); } });
}

// colour theme: boot.ts has already applied the stored or system theme; the button flips it and remembers the choice
const themeBtn = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
const syncTheme = () => themeBtn?.setAttribute('aria-pressed', String(document.documentElement.getAttribute('data-theme') === 'dark'));
syncTheme();
themeBtn?.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next); try { localStorage.setItem('kiorly-theme', next); } catch { /* private mode */ } syncTheme();
});

// a product card opens that product's detail tab
document.addEventListener('click', (e) => {
  const a = (e.target as Element | null)?.closest<HTMLElement>('[data-open-module]');
  if (a) document.querySelector<HTMLButtonElement>(`#tab-${a.dataset.openModule}`)?.click();
});

// reading progress (top bar) and the "how it works" line; plain scroll maths, no layout thrash, skipped for reduced motion
const stepsWrap = document.querySelector<HTMLElement>('[data-steps]');
const stepEls = [...document.querySelectorAll<HTMLElement>('.step')];
const bar = document.querySelector<HTMLElement>('.scroll-progress');
let ticking = false;
const paint = () => {
  ticking = false;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  bar?.style.setProperty('--sp', String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
  if (stepsWrap) {
    const r = stepsWrap.getBoundingClientRect(); const vh = window.innerHeight;
    const p = Math.min(1, Math.max(0, (vh * 0.75 - r.top) / Math.max(1, r.height)));
    stepsWrap.style.setProperty('--p', p.toFixed(3));
    stepEls.forEach((el, i) => el.classList.toggle('is-on', p >= (i + 0.3) / stepEls.length));
  }
};
if (!reduce) { window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(paint); } }, { passive: true }); window.addEventListener('resize', paint); paint(); }
else for (const el of stepEls) el.classList.add('is-on');

// accessible tabs (module selector and journeys)
for (const list of document.querySelectorAll<HTMLElement>('[role=tablist]')) bindTabs(list);

document.documentElement.classList.add('kx-live');
// reveal on scroll (skipped entirely when the visitor prefers reduced motion or the browser has no IntersectionObserver)
const reveals = [...document.querySelectorAll<HTMLElement>('.reveal')];
if (reduce || typeof IntersectionObserver !== 'function') for (const el of reveals) el.classList.add('is-in');
else {
  const io = new IntersectionObserver((entries) => { for (const en of entries) if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  for (const el of reveals) io.observe(el);
}

// the section the visitor is reading
const links = [...document.querySelectorAll<HTMLAnchorElement>('#site-nav a[href^="#"]:not(.btn)')];
if (links.length && typeof IntersectionObserver === 'function') {
  const byId = new Map(links.map((a) => [a.getAttribute('href')!.slice(1), a]));
  // every section is observed, not only the ones with a menu link: a section without one (standalone vs connected, Join us) clears the mark instead of leaving the previous section marked
  const spy = new IntersectionObserver((entries) => { for (const en of entries) if (en.isIntersecting) { for (const a of links) a.removeAttribute('aria-current'); byId.get(en.target.id)?.setAttribute('aria-current', 'true'); } }, { rootMargin: '-40% 0px -55% 0px' });
  for (const s of document.querySelectorAll<HTMLElement>('main section[id]')) spy.observe(s);
}

// the join form
const host = document.querySelector<HTMLElement>('[data-join]');
let join: ReturnType<typeof mountJoinForm> | null = null;
let commercialNow: CommercialPayload | null = null; // what the pricing section has chosen, bound to the catalogue revision it was made against
if (host) {
  join = mountJoinForm(host, { lang: toLang(host.dataset.lang), env: host.dataset.env ?? '', endpoint: host.dataset.endpoint || null, defaults: defaults as unknown as FormConfig, getCommercial: () => commercialNow });
  host.dataset.ready = 'true';
}
// the short demo inquiry on a product page
const demoHost = document.querySelector<HTMLElement>('[data-demo]');
if (demoHost) { mountDemoForm(demoHost, { lang: toLang(demoHost.dataset.lang), env: demoHost.dataset.env ?? '', endpoint: demoHost.dataset.endpoint ? `${demoHost.dataset.endpoint}` : null, providerType: demoHost.dataset.type ?? '', module: demoHost.dataset.module, title: demoHost.dataset.title || undefined }); demoHost.dataset.ready = 'true'; }
// the illustrative calculator: arithmetic on what the visitor types; nothing is read or sent
const twin = document.querySelector<HTMLFormElement>('[data-twin]');
if (twin) {
  const money = new Intl.NumberFormat(intlOf(pageLang), { maximumFractionDigits: 0 });
  const v = (n: string) => Math.max(0, Number((twin.elements.namedItem(n) as HTMLInputElement).value) || 0);
  const read = () => ({ price: v('price'), volume: v('volume'), cost: v('cost'), fixed: v('fixed'), capacity: v('capacity') });
  const after = (s: ReturnType<typeof read>, demand: number) => (s.price - s.cost) * Math.min(s.volume * demand, s.capacity) - s.fixed;
  const baseline = after(read(), 1); // the figures the page opened with
  const calc = () => {
    const s = read(), served = Math.min(s.volume, s.capacity), result = after(s, 1);
    for (const [k, x] of Object.entries({ revenue: s.price * served, margin: (s.price - s.cost) * served, result, baseline, change: result - baseline, less: after(s, 0.9), more: after(s, 1.1) })) { const el = document.querySelector(`[data-twin-out="${k}"]`); if (el) el.textContent = money.format(x); }
    const capped = document.querySelector<HTMLElement>('[data-twin-capped]'); if (capped) capped.hidden = s.volume <= s.capacity;
  };
  twin.addEventListener('input', calc); twin.addEventListener('submit', (e) => e.preventDefault()); calc();
}

// arriving from a product page: the address names the product and the type
const asked = new URLSearchParams(location.search);
if (asked.get('module') || asked.get('type')) join?.prefill({ module: asked.get('module') ?? undefined, type: asked.get('type') ?? undefined });
// one delegated listener: it also serves buttons that are added later (the live plans)
document.addEventListener('click', (e) => {
  const b = (e.target as Element | null)?.closest<HTMLElement>('[data-join-mode],[data-join-module]');
  if (b) join?.prefill({ mode: b.dataset.joinMode, module: b.dataset.joinModule, type: b.dataset.joinType });
});

void mountPremium();

// the live plans: read from the platform when the page loads (skeleton first, then plans, or an honest empty/failed state with a retry)
const plansHost = document.querySelector<HTMLElement>('[data-plans]');
let lastPlanProduct: string | null = null;
if (plansHost?.dataset.endpoint) {
  let labels: PlansLabels | null = null;
  try { labels = JSON.parse(plansHost.dataset.labels ?? 'null') as PlansLabels | null; } catch { labels = null; }
  if (labels) void mountPlans(plansHost, {
    endpoint: plansHost.dataset.endpoint, lang: toLang(plansHost.dataset.lang), labels, bind: bindTabs,
    onCommercial: (c) => { commercialNow = c; },
    // the registration form always follows the product being looked at: the earlier product's module is replaced, never added to
    onProduct: (p) => {
      if (p !== lastPlanProduct) {
        lastPlanProduct = p;
        join?.prefill({ module: ({ clinic: 'CLINIC', pharmacy: 'PHARMACY', lab: 'LAB', radiology: 'RADIOLOGY', dental: 'DENTAL', nurse: 'NURSE' } as const)[p], exclusive: true });
      }
      const published = plansHost.querySelector(`#ppanel-${p}`)?.getAttribute('data-published') !== '0';
      document.dispatchEvent(new CustomEvent('kx-sector-roi', { detail: { product: p, published } }));
    },
  });
}

// the full page menu: Escape or a click elsewhere closes it
const mega = document.querySelector<HTMLDetailsElement>('details.mega');
if (mega) {
  document.addEventListener('click', (e) => { if (!mega.contains(e.target as Node)) mega.open = false; });
  mega.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mega.open) { e.stopPropagation(); mega.open = false; mega.querySelector('summary')?.focus(); } });
}

const applyBox = document.querySelector<HTMLElement>('[data-apply-flags]');
if (applyBox) void mountApply(applyBox, { endpoint: applyBox.dataset.applyFlags!, flag: applyBox.dataset.applyFlag!, legacyFlag: applyBox.dataset.applyFlagLegacy });
