/** Static HTML rendering of the Kiorly page (one single-page experience per language) and its 404. Pure functions: config in, strings out (the build script writes the files). */
import { PREMIUM } from './content-premium';
import { esc, sectionHead } from './html';
import { ctaFor } from './cta-mode';
import { PRODUCTS } from './pages/products';
import { L as PAGE_L, productBody, productsBody, solutionBody, solutionLinks, demo } from './pages/render';
import { COMMAND } from './pages/command';
import { SOLUTIONS } from './pages/solutions';
import { PLATFORM_PAGES } from './pages/platform';
import { LEGAL, legalBody } from './pages/legal';
import { CONVERSION, conversionHero } from './pages/conversion';
import { migrationBody } from './pages/migration';
import { guidedBody } from './guided-page';
/** The Kiorly API's public sandbox, on the same origin as the plans read (the CSP already allows it). */
export const sandboxEndpoint = (cfg: SiteConfig): string | null => (cfg.plansEndpoint ? `${new URL(cfg.plansEndpoint).origin}/api/v1/public/sandbox` : null);
import { applyBlock, screens } from './screens';
import { type Lang, type SiteConfig } from './config';
import { LANGS, LOCALES, dirOf, indexableLangs } from './i18n/locales';
import { t } from './i18n/t';
import './i18n/install-node';
import { heldNotice, heldPage, REVIEW_STRIP } from './i18n/review';
import { connectionDiagram, icon, mockup, sprite } from './art';
import { renderSkeleton, type PlansLabels } from './plans';
import { graphFilter, isNoindexPath } from './seo-settings';
import { AUDIENCE, EXTRA_FAQ, FEED, HOW, PLATFORM, TRUST_NOTE, UI, VERTICALS, VERTICALS_COPY } from './content-home';
import { DAYS, WORKSPACE } from './content-workspace';
import { ANATOMY, ASSISTANT, DEMO, FINAL, HAND_ATLAS, INTELLIGENCE, NETWORK } from './content-landing';
import { CALC, COMMON, CONNECTED, FAQ, FLOWS, FOOT, HERO, JOIN, MODES, MODULES, MODULES_LEAD, MODULES_TITLE, MODULE_ORDER, MODULE_UI, NAV, PLANS, SECURITY, BRAND } from './content';
import { renderSectorRoiForm } from './sector-calc-render';

export { esc };
export interface Assets { css: string; js: string; scenesJs: string; langJs: string; bootJs: string; /** guided sandbox script, loaded only by /try/ */ guidedJs?: string; /** sector ROI + plan cost calculators, loaded only on /pricing/ */ calcJs?: string; /** per-language dictionary scripts of the client (French and Spanish pages only) */ i18nJs?: Partial<Record<'fr' | 'es', string>>; faviconSvg?: string; favicon32?: string }
export interface OutFile { path: string; body: string }
export const SECTIONS = ['verticals', 'modules', 'solutions', 'connected', 'intelligence', 'assistant', 'anatomy', 'how', 'audience', 'platform', 'workflows', 'security', 'plans', 'faq', 'join'] as const;

const dir = dirOf;
export const urlPath = (l: Lang): string => `/${l}/`;
/** The founder's logo, one file per product and theme (never mirrored in Arabic). Product pages use that product's logo; everything else the Kiorly for Business one. */
const brandSvg = (product: string, kind: 'logo' | 'logo-dark' | 'icon' | 'icon-dark') => `/assets/brand/kiorly-${product === 'core' ? '' : `${product}-`}${kind}.svg`;
const logoPair = (w: number, h: number, alt: string, product = 'business') => `<img class="lg-l" src="${brandSvg(product, 'logo')}" width="${w}" height="${h}" alt="${esc(alt)}"><img class="lg-d" src="${brandSvg(product, 'logo-dark')}" width="${w}" height="${h}" alt="">`;


const faqItems = (l: Lang) => [EXTRA_FAQ[l][0]!, ...FAQ.items[l].slice(0, 5), EXTRA_FAQ[l][1]!, ...FAQ.items[l].slice(5)];

const SHARE_DESC = t('برنامج للعيادات والصيدليات والمعامل ومراكز الأشعة وعيادات الأسنان. يعمل وحده، أو متصلا بمرضى كيورلي. بالعربية والإنجليزية.', 'Software for clinics, pharmacies, labs, imaging centres and dental practices. Works on its own, or connected to Kiorly patients. Arabic and English.');
const SHARE_ALT = t('كيورلي: عيادات وصيدليات ومعامل وأشعة وأسنان في نظام واحد', 'Kiorly: clinic, pharmacy, lab, imaging and dental on one system');
const BREADCRUMB = t('مسار التنقل', 'Breadcrumb');
const HOME_NAME = t('كيورلي للأعمال', 'Kiorly for Business');
/** The languages a page declares in hreflang: those indexable, plus its own. */
export const hreflangSet = (l: Lang): Lang[] => LANGS.filter((x) => LOCALES[x].indexable || x === l);
function head(cfg: SiteConfig, l: Lang, title: string, description: string, a: Assets, noindex = false, rootPage = false, slug = '', faqs?: { q: string; a: string }[]): string {
  const selfPath = rootPage ? '/' : `${urlPath(l)}${slug}`;
  const canonical = cfg.seo?.canonical[selfPath] ?? (rootPage ? `${cfg.origin}/` : `${cfg.origin}${selfPath}`);
  const seoNoindex = !!cfg.seo && (isNoindexPath(cfg.seo, selfPath) || (!rootPage && !cfg.seo.homeIndexable));
  const ogImage = cfg.seo?.ogImage ?? `${cfg.origin}/assets/share/og-image.jpg`; const ogType = /\.png(\?|$)/i.test(ogImage) ? 'image/png' : /\.webp(\?|$)/i.test(ogImage) ? 'image/webp' : 'image/jpeg';
  const shareDesc = slug ? description : (cfg.seo?.text[l]?.description ?? SHARE_DESC[l]);
  const ver = cfg.indexable && cfg.seo ? [['google-site-verification', cfg.seo.verification.google], ['msvalidate.01', cfg.seo.verification.bing], ['yandex-verification', cfg.seo.verification.yandex]].filter(([, v]) => v).map(([n, v]) => `<meta name="${n}" content="${esc(v!)}">`).join('') : '';
  // hreflang lists the indexable languages (plus the page's own); a language not yet reviewed by a native reader is noindex and outside the sitemap
  const alts = hreflangSet(l).map((x) => `<link rel="alternate" hreflang="${LOCALES[x].bcp47}" href="${cfg.origin}${urlPath(x)}${slug}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${cfg.origin}${slug ? `/ar/${slug}` : '/'}">`;
  const robots = cfg.indexable && !noindex && !seoNoindex && LOCALES[l].indexable ? 'index,follow' : 'noindex,nofollow';
  const connect = ["'self'", ...new Set([cfg.leadEndpoint, cfg.plansEndpoint].filter((u): u is string => !!u).map((u) => new URL(u).origin))].join(' ');
  const csp = `default-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self'; connect-src ${connect}; base-uri 'none'; form-action 'none'; manifest-src 'none'`;
  const faq = (faqs ?? FAQ.items[l]).map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }));
  const org = { '@type': 'Organization', '@id': `${cfg.origin}/#organization`, name: 'Kiorly', alternateName: 'كيورلي', url: `${cfg.origin}/`, logo: `${cfg.origin}/assets/share/icon-512.png` };
  const site = { '@type': 'WebSite', '@id': `${cfg.origin}/#website`, name: 'Kiorly', url: `${cfg.origin}/`, inLanguage: indexableLangs().map((x) => LOCALES[x].bcp47), publisher: { '@id': `${cfg.origin}/#organization` } };
  // Only products that are available are described as applications. Coming-soon products, prices, ratings and reviews are never marked up. No SearchAction: the site has no search.
  const apps = MODULE_ORDER.filter((id) => !MODULES[id][l].status && ['clinic', 'pharmacy', 'lab', 'nurse', 'dental', 'radiology', 'staff'].includes(id)).map((id) => ({ '@type': 'SoftwareApplication', name: MODULES[id][l].name, description: MODULES[id][l].pitch, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: l, publisher: { '@id': `${cfg.origin}/#organization` } }));
  const page = { '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: title, description, inLanguage: l, isPartOf: { '@id': `${cfg.origin}/#website` }, about: { '@id': `${cfg.origin}/#organization` }, primaryImageOfPage: { '@type': 'ImageObject', url: ogImage, width: 1200, height: 630 } };
  const crumbs = slug ? breadcrumbTrail(cfg, l, slug, title) : [];
  const crumbLd = crumbs.length >= 2 ? [{ '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })) }] : [];
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [org, site, page, ...crumbLd, ...apps, { '@type': 'FAQPage', mainEntity: faq }].filter(graphFilter(cfg.seo)) }).replace(/</g, '\\u003c');
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"><meta name="robots" content="${robots}"><meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="canonical" href="${canonical}">${alts}<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#3730A3">
<meta property="og:type" content="website"><meta property="og:site_name" content="Kiorly for Business"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(shareDesc)}"><meta property="og:url" content="${canonical}"><meta property="og:locale" content="${LOCALES[l].ogLocale}">${hreflangSet(l).filter((x) => x !== l).map((x) => `<meta property="og:locale:alternate" content="${LOCALES[x].ogLocale}">`).join('')}<meta property="og:image" content="${ogImage}"><meta property="og:image:type" content="${ogType}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(SHARE_ALT[l])}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(shareDesc)}"><meta name="twitter:image" content="${ogImage}">${ver}
<link rel="icon" href="${a.faviconSvg ?? '/assets/brand/favicon.svg'}" type="image/svg+xml"><link rel="icon" href="${a.favicon32 ?? '/assets/share/favicon-32.png'}" type="image/png" sizes="32x32"><link rel="shortcut icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/assets/share/apple-touch-icon.png">${(l === 'ar' ? ['IBMPlexSansArabic_400Regular', 'IBMPlexSansArabic_600SemiBold'] : ['Jost_400Regular', 'PlusJakartaSans-SemiBold-latin']).map((f) => `<link rel="preload" href="/assets/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('')}
<link rel="stylesheet" href="${a.css}"><script src="${a.bootJs}"></script><script type="application/ld+json">${ld}</script>`;
}

/** The patient site is the business host without its `business.` label; no link where that rule does not hold. */
const patientSite = (cfg: SiteConfig): string | null => (cfg.origin.startsWith('https://business.') ? cfg.origin.replace('//business.', '//') : null);

function megaMenu(cfg: SiteConfig, l: Lang): string {
  const group = (title: string, pages: [string, string][]) => `<div><p class="mega-h">${esc(title)}</p><ul>${pages.map(([slug, name]) => `<li><a href="/${l}/${slug}/">${esc(name)}</a></li>`).join('')}</ul></div>`;
  const platform = PLATFORM_PAGES.filter((p) => !['about', 'help', 'resources', 'download'].includes(p.slug)).map((p): [string, string] => [p.slug, p.copy[l].name]);
  const company: [string, string][] = [...PLATFORM_PAGES.filter((p) => ['about', 'help', 'resources', 'download'].includes(p.slug)).map((p): [string, string] => [p.slug, p.copy[l].name]), ...CONVERSION.map((p): [string, string] => [p.slug, p.name[l]])];
  const patients = patientSite(cfg);
  return `<details class="mega"><summary>${esc(PAGE_L.all[l])}</summary><div class="mega-panel">${group(PAGE_L.products[l], [['products', PAGE_L.products[l]], ...PRODUCTS.map((p): [string, string] => [p.slug, MODULES[p.id][l].name])])}${group(PAGE_L.solutions[l], SOLUTIONS.map((p): [string, string] => [p.slug, p.copy[l].name]))}${group(PAGE_L.platformNav[l], platform)}${group(PAGE_L.company[l], company)}${patients ? `<p class="mega-foot"><a href="${patients}/${l === 'ar' ? 'ar' : 'en'}/">${esc(PAGE_L.patients[l])}</a></p>` : ''}</div></details>`;
}
/** The shared language menu (DESIGN_RULES section 5): a button-like summary with the current autonym and four links in the fixed order, each in its own language and direction; no flag. */
export function langMenu(l: Lang, slug: string): string {
  const own = LOCALES[l];
  const items = LANGS.filter((x) => LOCALES[x].selectable).map((x) => `<li><a class="lang" href="${urlPath(x)}${slug}" hreflang="${LOCALES[x].bcp47}" lang="${LOCALES[x].bcp47}" dir="${LOCALES[x].dir}"${x === l ? ' aria-current="true"' : ''}>${esc(LOCALES[x].autonym)}</a></li>`).join('');
  return `<details class="lang-menu" data-lang-menu><summary class="lang-trigger">${icon('globe')}<span class="sr">${esc(NAV.languageLabel[l])}: </span><span lang="${own.bcp47}" dir="${own.dir}">${esc(own.autonym)}</span></summary><ul class="lang-list" aria-label="${esc(NAV.languageLabel[l])}">${items}</ul></details>`;
}
function header(cfg: SiteConfig, l: Lang, base = '', slug = '', product = 'business'): string {
  const links = [['verticals', NAV.products], ['solutions', PAGE_L.solutions], ['plans', NAV.pricing], ['resources', NAV.resources]] as const;
  return `<a class="skip" href="#main">${esc(NAV.skip[l])}</a><div class="scroll-progress" aria-hidden="true"></div>${cfg.previewBanner ? `<aside class="preview" aria-label="${esc(COMMON.previewBanner[l])}">${esc(COMMON.previewBanner[l])}</aside>` : ''}
<header class="top"><div class="wrap bar">
<a class="logo" href="${base}#top" aria-label="${esc(BRAND[l])}">${logoPair(112, 38, BRAND[l], product)}</a>
<span class="bar-tools"><button type="button" class="theme-btn" data-theme-toggle aria-pressed="false"><span class="sr">${esc(UI.theme[l])}</span>${icon('moon', 'ic i-moon')}${icon('sun', 'ic i-sun')}</button>${langMenu(l, slug)}</span>
<button type="button" class="menu-btn" data-menu-toggle aria-expanded="false" aria-controls="site-nav"><span class="sr">${esc(NAV.menu[l])}</span>${icon('menu', 'ic open-ic')}${icon('close', 'ic close-ic')}</button>
<nav id="site-nav" aria-label="${esc(NAV.primary[l])}">${links.map(([id, label]) => `<a href="${id === 'resources' ? `/${l}/resources/` : `${base}#${id}`}">${esc(label[l])}</a>`).join('')}${megaMenu(cfg, l)}<span class="nav-end"><a class="btn ghost small" href="${cfg.homeUrl}/signin">${esc(NAV.account[l])}</a><a class="btn small" href="${base}#join" data-join-mode="">${esc(NAV.join[l])}</a></span></nav>
</div></header>`;
}

function footer(cfg: SiteConfig, l: Lang, base = '', product = 'business'): string {
  return `<footer class="foot"><div class="wrap foot-grid"><div class="foot-brand"><div class="foot-logos">${logoPair(104, 35, BRAND[l], product)}</div><p><strong>${esc(FOOT.line[l])}</strong></p><p>${esc(FOOT.blurb[l])}</p>${cfg.contactEmail ? `<p>${esc(FOOT.contact[l])}: <a href="mailto:${esc(cfg.contactEmail)}" dir="ltr">${esc(cfg.contactEmail)}</a></p>` : ''}</div>
<nav aria-label="${esc(FOOT.sections[l])}"><h2 class="foot-h">${esc(FOOT.sections[l])}</h2><ul>${[['verticals', NAV.products], ['solutions', PAGE_L.solutions], ['how', UI.nav.how], ['platform', UI.nav.platform], ['connected', NAV.connected], ['security', NAV.security], ['plans', NAV.plans], ['faq', NAV.faq], ['join', NAV.join]].map(([id, label]) => `<li><a href="${base}#${id}">${esc((label as Record<Lang, string>)[l])}</a></li>`).join('')}</ul></nav><nav aria-label="${esc(PAGE_L.solutions[l])}"><h2 class="foot-h">${esc(PAGE_L.solutions[l])}</h2><ul><li><a href="/${l}/products/">${esc(PAGE_L.products[l])}</a></li>${solutionLinks(l)}</ul></nav><nav aria-label="${esc(PAGE_L.platformNav[l])}"><h2 class="foot-h">${esc(PAGE_L.platformNav[l])}</h2><ul class="foot-cols">${[...PLATFORM_PAGES.map((p) => [p.slug, p.copy[l].name]), ...CONVERSION.map((p) => [p.slug, p.name[l]])].map(([slug, name]) => `<li><a href="/${l}/${slug}/">${esc(name!)}</a></li>`).join('')}</ul></nav><nav aria-label="${esc(FOOT.legal[l])}"><h2 class="foot-h">${esc(FOOT.legal[l])}</h2><ul>${LEGAL.map((p) => `<li><a href="/${l}/${p.slug}/">${esc(p.name[l])}</a></li>`).join('')}</ul></nav></div></footer>`;
}

function demoWorkspace(l: Lang): string {
  const tabs = VERTICALS.map((id, i) => `<button type="button" role="tab" class="ws-tab ws-${id}" id="ws-tab-${id}" aria-controls="ws-${id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${icon(id)}<span>${esc(DAYS[id][l].tab)}</span></button>`).join('');
  const panels = VERTICALS.map((id, i) => {
    const d = DAYS[id][l];
    const stats = d.stats.map(([n, label]) => `<div class="kc-card kc-card--dense"><p class="kc-label">${esc(label)}</p><p class="kc-stat kc-stat--dense">${n}</p></div>`).join('');
    const rows = d.rows.map(([at, what, chip]) => `<li class="kc-row"><bdi class="ws-at">${esc(at)}</bdi><span class="kc-row-main"><span class="kc-row-title">${esc(what)}</span></span><span class="kc-chip kc-chip--quiet">${esc(chip)}</span></li>`).join('');
    return `<div role="tabpanel" class="ws-panel ws-${id}" id="ws-${id}" aria-labelledby="ws-tab-${id}"${i ? ' hidden' : ''}><p class="ws-title">${esc(d.title)}</p><div class="ws-stats">${stats}</div><div class="ws-cols"><div class="kc-card"><p class="kc-label">${esc(d.listTitle)}</p><ul class="kc-list">${rows}</ul></div><div class="ws-side"><div class="kc-card"><p class="kc-label">${esc(d.todoTitle)}</p><ul class="ws-todo">${d.todos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div class="kc-card ws-draft"><p class="kc-label">${esc(WORKSPACE.draftLabel[l])}</p><p>${esc(d.draft)}</p></div></div></div></div>`;
  }).join('');
  return `<aside class="demo-frame" id="workspace-demo" aria-label="${esc(WORKSPACE.region[l])}"><div class="demo-tilt" data-tilt><div class="demo-head"><div class="ws-tabs" role="tablist" aria-label="${esc(WORKSPACE.tabs[l])}">${tabs}</div><span class="kxm-demo-tag">${esc(DEMO.tag[l])}</span></div>${panels}</div></aside>`;
}

function hero(cfg: SiteConfig, l: Lang): string {
  return `<section class="hero" id="top" aria-labelledby="hero-h"><div class="hero-bg" aria-hidden="true"></div><div class="kxm-scene kxm-backdrop" data-scene="light" aria-hidden="true"></div><div class="wrap hero-grid">
<div class="hero-copy"><p class="eyebrow pill">${esc(HERO.eyebrow[l])}</p><h1 id="hero-h">${esc(HERO.h1[l])}</h1><p class="lead">${esc(HERO.lead[l])}</p>
<p class="row"><a class="btn big" href="${esc(ctaFor(cfg.ctaMode).target)}" data-cta-mode="${cfg.ctaMode}">${esc(ctaFor(cfg.ctaMode).label[l])}${icon('arrow', 'ic rtl-flip')}</a><a class="btn ghost big" href="/${l}/try/">${esc(HERO.ctaSecondary[l])}</a><a class="text-link" href="#plans">${esc(DEMO.compare[l])}</a></p>
</div>
${demoWorkspace(l)}</div></section>`;
}

/** Solutions (07): the situations that are not a single product, surgery among them. Each card opens its own page; nothing here is interactive. */
function solutions(l: Lang): string {
  return `<section class="sec alt" id="solutions" aria-labelledby="solutions-h"><div class="wrap"><h2 id="solutions-h">${esc(PAGE_L.solutions[l])}</h2>
<ul class="cards three stagger">${SOLUTIONS.map((s) => `<li class="card reveal"><span class="ico">${icon(s.icon)}</span><h3><a href="/${l}/${s.slug}/">${esc(s.copy[l].name)}</a></h3><p>${esc(s.copy[l].description)}</p></li>`).join('')}</ul></div></section>`;
}

function network(l: Lang): string {
  const nodes = NETWORK.nodes[l];
  return `<div class="eco reveal" data-eco><div class="kxm-scene kxm-eco" data-scene="orbit" role="group" aria-label="${esc(NETWORK.region[l])}"><p class="eco-center">${esc(NETWORK.center[l])}</p><ul class="kxm-eco-nodes">${nodes.map((n, i) => `<li><button type="button" class="kxm-node" data-kxm-node="${n.id}" aria-pressed="${i === 0}">${icon(n.id)}<span>${esc(n.name)}</span></button></li>`).join('')}</ul></div>
<ul class="eco-details" aria-live="polite">${nodes.map((n) => `<li data-eco-detail="${n.id}"><strong>${esc(n.name)}</strong> <span>${esc(n.x)}</span></li>`).join('')}</ul><p class="muted center-text">${esc(NETWORK.hint[l])}</p></div>`;
}

function intelligence(l: Lang): string {
  const rows = FEED.rows[l].map((r, i) => `<li class="feed-row f${i + 1}" data-acc="${r.id}"><span class="feed-ic">${icon(r.id)}</span><span class="feed-tx"><strong>${esc(r.name)}</strong><small>${esc(r.text)}</small></span><span class="feed-dot" aria-hidden="true"></span></li>`).join('');
  return `<section class="sec" id="intelligence" aria-labelledby="intelligence-h"><div class="wrap">${sectionHead('intelligence', INTELLIGENCE.nav[l], INTELLIGENCE.title[l], INTELLIGENCE.lead[l])}
<div class="intel"><div class="intel-flow"><div class="kxm-scene beam" data-scene="beam" aria-hidden="true"></div><aside class="feed reveal" aria-label="${esc(HERO.alt[l])}"><div class="feed-head"><span class="feed-title">${esc(FEED.title[l])}</span><span class="feed-sub">${esc(FEED.sub[l])}</span></div><ol class="feed-list">${rows}</ol><p class="feed-foot">${icon('consent')}<span>${esc(FEED.foot[l])}</span></p></aside></div>
<ul class="cards tiles stagger">${INTELLIGENCE.tiles[l].map((c) => `<li class="card reveal"><span class="ico">${icon(c.k)}</span><h3>${esc(c.t)}</h3><p>${esc(c.x)}</p></li>`).join('')}</ul></div></div></section>`;
}

function assistant(l: Lang): string {
  return `<section class="sec alt" id="assistant" aria-labelledby="assistant-h"><div class="wrap">${sectionHead('assistant', ASSISTANT.eyebrow[l], ASSISTANT.title[l], ASSISTANT.lead[l])}
<div class="assist reveal" data-assistant><div class="kxm-scene kxm-orb" data-scene="orb" aria-hidden="true"></div><div class="assist-chat"><p class="kxm-demo-tag">${esc(ASSISTANT.note[l])}</p><ul class="kxm-chat">${ASSISTANT.lines[l].map((x) => `<li data-kxm-line="${x.s}">${esc(x.x)}</li>`).join('')}</ul><p class="kxm-controls js-only"><button type="button" class="kxm-ctl" data-kxm-replay>${esc(ASSISTANT.replay[l])}</button><button type="button" class="kxm-ctl" data-kxm-skip>${esc(ASSISTANT.skip[l])}</button></p></div></div></div></section>`;
}

function anatomy(l: Lang): string {
  return `<section class="sec" id="anatomy" aria-labelledby="anatomy-h"><div class="wrap">${sectionHead('anatomy', ANATOMY.eyebrow[l], ANATOMY.title[l], ANATOMY.lead[l])}
<div class="anatomy reveal"><figure data-kxm-track><div class="kxm-scene kxm-grain" data-scene="grain" role="img" aria-label="${esc(ANATOMY.body[l])}"></div><figcaption>${esc(ANATOMY.body[l])}</figcaption></figure><figure><div class="kxm-scene kxm-iris" data-scene="iris" role="img" aria-label="${esc(ANATOMY.eye[l])}"></div><figcaption>${esc(ANATOMY.eye[l])}</figcaption><p class="kxm-controls js-only"><button type="button" class="kxm-ctl" data-iris-replay>${esc(ANATOMY.replay[l])}</button></p></figure></div></div></section>`;
}

/** A section for a licensed visual: shown by the script only when the private package is present and the visual can run. */
function premium(id: string, family: string, title: string, options: object, alt = false): string {
  return `<section class="sec${alt ? ' alt' : ''}" id="${id}" aria-labelledby="${id}-h" data-premium="${family}" data-options="${esc(JSON.stringify(options))}" hidden><div class="wrap"><div class="sec-head"><h2 id="${id}-h">${esc(title)}</h2></div><div data-premium-host></div></div></section>`;
}

const handAtlas = (l: Lang): string => premium('hand-atlas', 'hand-atlas', HAND_ATLAS.title[l], { layers: HAND_ATLAS.layers[l], note: HAND_ATLAS.note[l], groupLabel: HAND_ATLAS.group[l] }, true);
const orbit = (l: Lang): string => premium('platform-orbit', 'your-sphere', PREMIUM.orbit.title[l], { label: PREMIUM.orbit.label[l], bodies: PREMIUM.orbit.bodies[l] });
const eye = (l: Lang): string => premium('clear-view', 'iris-vision', PREMIUM.eye.title[l], { note: PREMIUM.eye.note[l] }, true);
const wholePerson = (l: Lang): string => premium('whole-person', 'knowsugar', PREMIUM.body.title[l], { note: PREMIUM.body.note[l] });

function verticals(cfg: SiteConfig, l: Lang): string {
  const C = VERTICALS_COPY;
  const cards = VERTICALS.map((id) => {
    const it = C.items[l][id]; const m = MODULES[id][l]; const beta = !!m.status;
    return `<li class="vcard reveal" data-acc="${id}"><div class="vtop"><span class="vico">${icon(id)}</span><span class="vstat ${beta ? 'is-beta' : 'is-ok'}"><span class="sr">${esc(C.statusLabel[l])}: </span>${esc(beta ? C.beta[l] : C.available[l])}</span></div>
<h3>${esc(m.name)}</h3><p class="vwho">${esc(it.who)}</p><p class="vline">${esc(it.line)}</p><ul class="vpts">${it.pts.map((p) => `<li>${icon('check')}<span>${esc(p)}</span></li>`).join('')}</ul>${beta ? `<p class="vnote">${esc(C.betaNote[l])}</p>` : ''}
<p class="vlinks"><a class="vlink" href="/${l}/${PRODUCTS.find((x) => x.id === id)!.slug}/">${esc(PAGE_L.explore[l])}${icon('arrow', 'ic rtl-flip')}</a><a class="vlink" href="#modules" data-open-module="${id}">${esc(C.explore[l])}${icon('arrow', 'ic rtl-flip')}</a></p></li>`;
  }).join('');
  return `<section class="sec" id="verticals" aria-labelledby="verticals-h"><div class="wrap">${sectionHead('verticals', NAV.products[l], C.title[l], C.lead[l])}<ul class="vgrid stagger">${cards}</ul></div></section>`;
}

function how(cfg: SiteConfig, l: Lang): string {
  const steps = HOW.steps[l].map((s, i) => `<li class="step reveal"><span class="step-n" aria-label="${esc(HOW.stepLabel[l])} ${i + 1}">${i + 1}</span><h3>${esc(s.t)}</h3><p>${esc(s.x)}</p></li>`).join('');
  return `<section class="sec alt" id="how" aria-labelledby="how-h"><div class="wrap">${sectionHead('how', UI.nav.how[l], HOW.title[l], HOW.lead[l])}<div class="steps-wrap" data-steps><div class="track" aria-hidden="true"><span class="fill"></span></div><ol class="steps stagger">${steps}</ol></div></div></section>`;
}

function audience(cfg: SiteConfig, l: Lang): string {
  const cards = AUDIENCE.items[l].map((a) => `<li class="acard reveal ${a.id === 'patient' ? 'is-patient' : ''}" data-acc="${a.id}"><h3>${a.id === 'patient' ? '' : `<span class="aico">${icon(a.id)}</span>`}${esc(a.t)}${a.id === 'patient' ? ` <span class="vstat is-ok">${esc(AUDIENCE.patientTag[l])}</span>` : ''}</h3><ul class="vpts">${a.pts.map((p) => `<li>${icon('check')}<span>${esc(p)}</span></li>`).join('')}</ul></li>`).join('');
  return `<section class="sec alt" id="audience" aria-labelledby="audience-h"><div class="wrap">${sectionHead('audience', UI.nav.who[l], AUDIENCE.title[l], AUDIENCE.lead[l])}<ul class="agrid stagger">${cards}</ul></div></section>`;
}

function platform(cfg: SiteConfig, l: Lang): string {
  const cards = PLATFORM.items[l].map((p) => `<li class="card reveal"><span class="ico">${icon(p.k)}</span><h3>${esc(p.t)}${p.k === 'audit' ? ` <span class="vstat is-beta">${esc(PLATFORM.badgeDraft[l])}</span>` : ''}</h3><p>${esc(p.x)}</p></li>`).join('');
  return `<section class="sec" id="platform" aria-labelledby="platform-h"><div class="wrap">${sectionHead('platform', UI.nav.platform[l], PLATFORM.title[l], PLATFORM.lead[l])}<ul class="cards four stagger">${cards}</ul></div></section>`;
}

function modules(cfg: SiteConfig, l: Lang): string {
  const tabs = MODULE_ORDER.map((id, i) => { const m = MODULES[id][l]; return `<button type="button" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" class="mtab" data-acc="${id}">${icon(id === 'staff' ? 'staff' : id === 'enterprise' ? 'enterprise' : id)}<span><strong>${esc(m.name)}</strong><small>${esc(m.tag)}</small>${m.status ? `<small class="mbadge">${esc(m.status.badge)}</small>` : ''}</span></button>`; }).join('');
  const panels = MODULE_ORDER.map((id, i) => {
    const m = MODULES[id][l];
    return `<div role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}" class="mpanel" data-acc="${id}"${i === 0 ? '' : ' hidden'} tabindex="0"><div class="mgrid">
<figure class="mshot">${mockup(id, l, m.mock)}</figure>
<div class="mtext"><h3>${esc(m.name)}${m.status ? ` <span class="mbadge">${esc(m.status.badge)}</span>` : ''}</h3>${m.status ? `<p class="mstatus" role="note">${esc(m.status.note)}</p>` : ''}<p class="lead">${esc(m.pitch)}</p>
<h4>${esc(MODULE_UI.benefits[l])}</h4><ul class="ticks">${m.benefits.map((b) => `<li>${icon('check')}<span>${esc(b)}</span></li>`).join('')}</ul>
<div class="duo"><div class="duo-card"><h4>${esc(MODULE_UI.standalone[l])}</h4><ul>${m.standalone.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div><div class="duo-card is-connected"><h4>${esc(MODULE_UI.connected[l])}</h4><ul>${m.connected.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div></div>
<h4>${esc(MODULE_UI.flow[l])}</h4><ol class="flow-mini">${m.flow.map((s, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><span>${esc(s)}</span></li>`).join('')}</ol>
<p><a class="btn" href="#join" data-join-mode="" data-join-module="${id === 'enterprise' ? 'ENTERPRISE' : id === 'staff' ? 'STAFF_APP' : id.toUpperCase()}"${id === 'clinic' ? ' data-join-type="CLINIC"' : id === 'pharmacy' ? ' data-join-type="PHARMACY"' : id === 'lab' ? ' data-join-type="LAB"' : id === 'nurse' ? ' data-join-type="NURSE"' : id === 'enterprise' ? ' data-join-type="CHAIN"' : id === 'radiology' ? ' data-join-type="RADIOLOGY_CENTRE"' : id === 'dental' ? ' data-join-type="DENTAL_PRACTICE"' : ''}>${esc(MODULE_UI.join[l])}</a></p></div></div></div>`;
  }).join('');
  return `<section class="sec" id="modules" aria-labelledby="modules-h"><div class="wrap">${sectionHead('modules', NAV.products[l], MODULES_TITLE[l], MODULES_LEAD[l])}
<div class="tabs reveal"><div role="tablist" aria-label="${esc(MODULE_UI.tabs[l])}" class="mtabs">${tabs}</div>${panels}</div></div></section>`;
}

function modes(cfg: SiteConfig, l: Lang): string {
  const card = (kind: 'standalone' | 'connected', mode: string) => { const m = MODES[kind]; return `<article class="mode-card ${kind === 'connected' ? 'is-connected' : ''} reveal"><h3>${esc(m.title[l])}</h3><p>${esc(m.text[l])}</p><ul class="ticks">${m.points[l].map((p) => `<li>${icon('check')}<span>${esc(p)}</span></li>`).join('')}</ul><p><a class="btn ${kind === 'connected' ? '' : 'ghost'}" href="#join" data-join-mode="${mode}">${esc(JOIN.title[l])}: ${esc(m.title[l])}</a></p></article>`; };
  return `<section class="sec alt" id="modes" aria-labelledby="modes-h"><div class="wrap">${sectionHead('modes', NAV.connected[l], MODES.title[l], MODES.lead[l])}<div class="mode-grid">${card('standalone', 'STANDALONE')}${card('connected', 'CONNECTED')}</div><p class="muted center-text reveal">${esc(MODES.note[l])}</p></div></section>`;
}

function connected(cfg: SiteConfig, l: Lang): string {
  return `<section class="sec" id="connected" aria-labelledby="connected-h"><div class="wrap">${sectionHead('connected', NAV.connected[l], CONNECTED.title[l], CONNECTED.lead[l])}
${network(l)}
<figure class="diagram reveal">${connectionDiagram(l, CONNECTED.diagramAlt[l])}</figure>
<ul class="cards">${CONNECTED.items[l].map((it) => `<li class="card reveal"><span class="ico">${icon(it.k)}</span><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></li>`).join('')}</ul></div></section>`;
}

function flows(cfg: SiteConfig, l: Lang): string {
  const items = FLOWS.items[l];
  const tabs = items.map((f, i) => `<button type="button" role="tab" id="ftab-${f.id}" aria-controls="fpanel-${f.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" class="ftab">${esc(f.title)}</button>`).join('');
  const panels = items.map((f, i) => `<div role="tabpanel" id="fpanel-${f.id}" aria-labelledby="ftab-${f.id}" class="fpanel"${i === 0 ? '' : ' hidden'} tabindex="0"><ol class="chain">${f.steps.map((s, n) => `<li><span class="n" aria-label="${esc(FLOWS.stepLabel[l])} ${n + 1}">${n + 1}</span><p>${esc(s)}</p></li>`).join('')}</ol></div>`).join('');
  return `<section class="sec alt" id="workflows" aria-labelledby="workflows-h"><div class="wrap">${sectionHead('workflows', NAV.workflows[l], FLOWS.title[l], FLOWS.lead[l])}<div class="tabs reveal"><div role="tablist" aria-label="${esc(FLOWS.title[l])}" class="ftabs">${tabs}</div>${panels}</div></div></section>`;
}

function security(cfg: SiteConfig, l: Lang): string {
  return `<section class="sec" id="security" aria-labelledby="security-h"><div class="wrap">${sectionHead('security', NAV.security[l], SECURITY.title[l], SECURITY.lead[l])}<ul class="cards three">${SECURITY.items[l].map((it) => `<li class="card reveal"><span class="ico">${icon(it.k)}</span><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></li>`).join('')}</ul>${cfg.previewBanner ? `<p class="nh reveal" data-needs-human>${esc(SECURITY.note[l])}</p>` : ''}<p class="trust-note reveal">${icon('info')}<span>${esc(TRUST_NOTE[l])}</span></p></div></section>`;
}

/**
 * Plans are never typed on this page. The section ships only the neutral 'being finalised' text; when the page loads, the browser reads the platform's public plans
 * (`data-endpoint`) and replaces that text with what the Kiorly super admin and ops keep in the Kiorly admin. If the platform cannot be reached the text stays.
 */
function plans(cfg: SiteConfig, l: Lang, o: { compact?: boolean } = {}): string {
  const P = PLANS;
  const labels: PlansLabels = {
    tabs: P.tabs[l], modules: P.modules[l], tbd: P.tbd[l], quote: P.quote[l], noCadence: P.noCadence[l], ask: P.ask[l], choose: P.choose[l], chosen: P.chosen[l], includes: P.includes[l], free: P.free[l], unavailable: P.unavailable[l], marketNote: P.marketNote[l],
    loading: P.loading[l], emptyAll: P.emptyAll[l], failed: P.failed[l], timedOut: P.timedOut[l], retry: P.retry[l], stale: P.stale[l], contact: P.contact[l],
    cadenceLabel: P.cadenceLabel[l], monthly: P.monthly[l], annual: P.annual[l], effective: P.effective[l], saving: P.saving[l],
    perMonth: P.perMonth[l], perYear: P.perYear[l], perClinic: P.perClinic[l], perClinician: P.perClinician[l], perPharmacy: P.perPharmacy[l], perLab: P.perLab[l], perCentre: P.perCentre[l], perPractice: P.perPractice[l], perNursing: P.perNursing[l],
    included: P.included[l], extra: P.extra[l], noPlans: P.noPlans[l], more: P.more[l], compare: P.compare[l], feature: P.feature[l], yes: P.yes[l], no: P.no[l],
    chargesTitle: P.chargesTitle[l], chargesLead: P.chargesLead[l], chargesValue: P.chargesValue[l], charges: P.charges[l],
    selectedTitle: P.selectedTitle[l], continue: P.continue[l], clear: P.clear[l], gone: P.gone[l], countryNote: P.countryNote[l], offerNew: P.offerNew[l],
    enterCost: P.enterCost[l], maxViable: P.maxViable[l], quoteOnlyLead: P.quoteOnlyLead[l],
  };
  const quote = `<div class="note-box" data-plans-fallback><p>${esc(P.fallback[l])}</p><p><a class="btn" href="#join" data-join-mode="">${esc(P.contact[l])}</a></p></div>`;
  // With a plans endpoint the page shows a skeleton of the same size until the platform answers (and an honest panel if it cannot); without JavaScript, the honest text.
  const live = cfg.plansEndpoint ? `<div class="plans-live tabs" data-plans-live aria-live="polite" aria-busy="true" data-state="loading">${renderSkeleton(labels)}</div><noscript>${quote}</noscript>` : quote;
  const attrs = cfg.plansEndpoint ? ` data-endpoint="${esc(cfg.plansEndpoint)}" data-lang="${l}" data-state="loading" data-labels="${esc(JSON.stringify(labels))}"` : '';
  // the pricing page opens with the plans: no second introduction, so the sector selector and the first price are in the first screen (03.3)
  const head = o.compact ? `<h2 id="plans-h" class="sr">${esc(PLANS.title[l])}</h2>` : sectionHead('plans', NAV.plans[l], PLANS.title[l], PLANS.lead[l]);
  return `<section class="sec alt${o.compact ? ' plans-compact' : ''}" id="plans" aria-labelledby="plans-h"><div class="wrap">${head}<div data-plans${attrs}>${live}</div></div></section>`;
}

function faq(cfg: SiteConfig, l: Lang): string {
  return `<section class="sec" id="faq" aria-labelledby="faq-h"><div class="wrap narrow">${sectionHead('faq', NAV.faq[l], FAQ.title[l], '')}<div class="faq reveal">${faqItems(l).map((f) => `<details><summary>${esc(f.q)}${icon('plus', 'ic plus')}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>
<div class="final-cta reveal"><h3>${esc(FINAL.title[l])}</h3><p>${esc(FINAL.lead[l])}</p><p><a class="btn big kxm-glow" href="#join" data-join-mode="">${esc(FINAL.cta[l])}</a></p></div></div></section>`;
}

function demoRequest(cfg: SiteConfig, l: Lang): string {
  return `<section class="sec alt" id="demo-request" aria-label="${esc(PAGE_L.demo[l])}"><div class="wrap narrow"><div class="join-card" data-demo data-lang="${l}" data-env="${esc(cfg.env)}" data-endpoint="${esc(cfg.leadEndpoint ?? '')}" data-type="" data-module="" data-title="${esc(ctaFor(cfg.ctaMode).label[l])}"></div></div></section>`;
}

function join(cfg: SiteConfig, l: Lang): string {
  return `<section class="sec join" id="join" aria-labelledby="join-h"><div class="wrap narrow"><div class="sec-head reveal"><p class="eyebrow">${esc(NAV.join[l])}</p><h2 id="join-h">${esc(JOIN.title[l])}</h2><p class="lead">${esc(JOIN.lead[l])}</p></div>
${cfg.leadEndpoint ? '' : `<div class="alert" role="note" data-mock-banner>${esc(JOIN.mockBanner[l])}</div>`}<noscript><p class="alert">${esc(JOIN.noscript[l])}${cfg.contactEmail ? ` <a href="mailto:${esc(cfg.contactEmail)}" dir="ltr">${esc(cfg.contactEmail)}</a>` : ''}</p></noscript>
<div class="join-card reveal" data-join data-lang="${l}" data-env="${esc(cfg.env)}" data-endpoint="${esc(cfg.leadEndpoint ?? '')}" data-preview="${cfg.previewBanner}"></div>${applyBlock(cfg, l)}</div></section>`;
}


/** Breadcrumb trail for a sub-page: Home > (Products, when the page is a product page) > this page. Absolute URLs, the same ones the sitemap lists. */
export function breadcrumbTrail(cfg: SiteConfig, l: Lang, slug: string, title: string): { name: string; url: string }[] {
  const home = { name: HOME_NAME[l], url: `${cfg.origin}${urlPath(l)}` };
  const own = { name: title.split(/\s[|–—]\s/)[0]!.trim(), url: `${cfg.origin}${urlPath(l)}${slug}` };
  if (slug === 'products/') return [home, own];
  const isProduct = PRODUCTS.some((p) => `${p.slug}/` === slug);
  return isProduct ? [home, { name: PAGE_L.products[l], url: `${cfg.origin}${urlPath(l)}products/` }, own] : [home, own];
}
const breadcrumbNav = (cfg: SiteConfig, l: Lang, slug: string, title: string): string => {
  const c = breadcrumbTrail(cfg, l, slug, title);
  if (c.length < 2) return '';
  return `<nav class="crumbs" aria-label="${esc(BREADCRUMB[l])}"><ol>${c.map((x, i) => (i === c.length - 1 ? `<li aria-current="page">${esc(x.name)}</li>` : `<li><a href="${x.url.replace(cfg.origin, '')}">${esc(x.name)}</a></li>`)).join('')}</ol></nav>`;
};

function shell(cfg: SiteConfig, l: Lang, title: string, description: string, a: Assets, main: string, opts: { noindex?: boolean; script?: boolean; bodyClass?: string; base?: string; slug?: string; faqs?: { q: string; a: string }[]; product?: string; calcScript?: boolean } = {}): string {
  const product = opts.product ?? 'business';
  const extra = `${opts.slug === 'try/' && a.guidedJs ? `<script src="${a.guidedJs}" defer></script>` : ''}${opts.calcScript && a.calcJs ? `<script src="${a.calcJs}" defer></script>` : ''}`;
  const i18nJs = a.i18nJs?.[l as 'fr' | 'es'];
  const draft = LOCALES[l].review === 'MACHINE_DRAFT';
  const note = draft ? `<aside class="draft-note" role="note" data-review="MACHINE_DRAFT">${esc(REVIEW_STRIP[l])}${heldPage(opts.slug) ? ` ${esc(heldNotice(l))}` : ''}</aside>` : '';
  // fr and es: the dictionary script comes first (deferred scripts run in order), so the page scripts find their words
  const scripts = opts.script === false ? '' : `${i18nJs ? `<script src="${i18nJs}" defer></script>` : ''}<script src="${a.js}" defer></script><script src="${a.scenesJs}" defer></script>${extra}`;
  return `<!doctype html><html lang="${LOCALES[l].bcp47}" dir="${dir(l)}" data-kiorly-product="${product}" data-review="${LOCALES[l].review}"><head>${head(cfg, l, title, description, a, opts.noindex, false, opts.slug, opts.faqs)}</head><body class="${l}${opts.bodyClass ? ` ${opts.bodyClass}` : ''}">${sprite()}${header(cfg, l, opts.base, opts.slug, product)}<main id="main" tabindex="-1">${note}${opts.slug ? breadcrumbNav(cfg, l, opts.slug, title) : ''}${main}</main>${footer(cfg, l, opts.base, product)}${scripts}</body></html>`;
}

function home(cfg: SiteConfig, l: Lang, a: Assets): string {
  const main = [hero(cfg, l), demo(l, COMMAND[l], PAGE_L.command[l]), verticals(cfg, l), screens(l), modules(cfg, l), solutions(l), connected(cfg, l), orbit(l), modes(cfg, l), intelligence(l), eye(l), assistant(l), anatomy(l), handAtlas(l), wholePerson(l), how(cfg, l), audience(cfg, l), platform(cfg, l), flows(cfg, l), security(cfg, l), plans(cfg, l), faq(cfg, l), demoRequest(cfg, l), join(cfg, l)].join('\n');
  return shell(cfg, l, cfg.seo?.text[l]?.title ?? HERO.title[l], cfg.seo?.text[l]?.description ?? HERO.description[l], a, main);
}

function chooser(cfg: SiteConfig, a: Assets): string {
  const l: Lang = 'en';
  const h = head(cfg, l, 'Kiorly | كيورلي', `${HERO.description.ar} ${HERO.description.en}`, a, false, true).replace(`<script src="${a.bootJs}"></script>`, '');
  return `<!doctype html><html lang="en"><head>${h}</head><body class="en chooser"><main id="main" class="wrap center"><img src="/assets/brand/kiorly-business-logo.svg" width="240" height="81" alt="Kiorly"><h1 class="sr">${LANGS.map((x) => `<span lang="${x}" dir="${dir(x)}">${esc(COMMON.chooser[x])}</span>`).join(' / ')}</h1><p class="row">${LANGS.filter((x) => LOCALES[x].selectable).map((x, i) => `<a class="btn${i ? ' ghost' : ''}" href="${urlPath(x)}" hreflang="${LOCALES[x].bcp47}" lang="${LOCALES[x].bcp47}" dir="${dir(x)}">${esc(LOCALES[x].autonym)}</a>`).join('')}</p></main><script src="${a.langJs}" defer></script></body></html>`;
}

function notFound(cfg: SiteConfig, a: Assets): string {
  const l: Lang = 'en';
  const each = (f: (x: Lang) => string, sep: string) => LANGS.map(f).join(sep);
  const main = `<section class="hero small"><div class="wrap"><h1>${each((x) => `<span lang="${x}" dir="${dir(x)}">${esc(COMMON.notFoundTitle[x])}</span>`, ' / ')}</h1>${LANGS.map((x) => `<p class="lead" lang="${x}" dir="${dir(x)}">${esc(COMMON.notFoundText[x])}</p>`).join('')}<p><a class="btn" href="/">${each((x) => `<span lang="${x}" dir="${dir(x)}">${esc(COMMON.backHome[x])}</span>`, ' / ')}</a></p></div></section>`;
  return shell(cfg, l, `${COMMON.notFoundTitle.en} | Kiorly`, COMMON.notFoundText.en, a, main, { noindex: true, script: false, base: '/en/' }).replace('</body>', `<script src="${a.langJs}" defer></script></body>`); // an unprefixed legacy URL lands on its /ar|/en twin (never loops: prefixed paths are left alone)
}

const field = (name: string, label: string, value: string, o: { hint?: string; mode?: string } = {}): string => `<div class="field"><label for="c-${name}">${esc(label)}</label><input id="c-${name}" name="${name}" inputmode="${o.mode ?? 'decimal'}" autocomplete="off" dir="ltr" value="${esc(value)}"${o.hint ? ` aria-describedby="c-${name}-h"` : ''}>${o.hint ? `<small class="muted" id="c-${name}-h">${esc(o.hint)}</small>` : ''}</div>`;
/** The two scenario calculators under the plans: arithmetic from the visitor's own assumptions (nothing is sent anywhere). Example values are editable starting points, not prices. */
function calculators(l: Lang): string {
  const g = (k: keyof typeof CALC) => (CALC[k] as unknown as Record<Lang, string>)[l];
  return `<section class="sec" id="calculators" aria-labelledby="calc-h"><div class="wrap">${sectionHead('calc', NAV.plans[l], CALC.title[l], CALC.lead[l])}<div class="calc-grid" data-calculators data-lang="${l}" data-sector="clinic">`
    + `<form class="calc card" data-roi novalidate aria-labelledby="roi-h" data-sector="clinic"><h3 id="roi-h">${esc(CALC.roiTitle[l])}</h3><p class="muted">${esc(CALC.roiHelp[l])}</p>`
    + renderSectorRoiForm(l)
    + `</form>`
    + `<form class="calc card" data-cost novalidate aria-labelledby="cost-h" data-sector="clinic"><h3 id="cost-h">${esc(CALC.costTitle[l])}</h3>`
    + `<div data-cost-published>${field('clinicians', g('seatsClinic'), '1', { mode: 'numeric' })}${field('messages', g('messages'), '')}</div>`
    + `<div data-cost-quote hidden><p class="muted">${esc(g('costQuoteLead'))}</p>`
    + field('monthlyBenefit', g('monthlyBenefit'), '') + field('monthlyAddOns', g('monthlyAddOns'), '')
    + field('monthlyFee', g('monthlyFee'), '') + field('setup', g('setupCost'), '')
    + `<p><button type="button" class="btn" data-run-max-viable>${esc(g('runMaxViable'))}</button></p></div>`
    + `<div class="calc-out" data-cost-out aria-live="polite"></div></form></div></div></section>`;
}
const pricingHero = (l: Lang): string => `<section class="hero small pd-hero price-hero" id="top" aria-labelledby="hero-h"><div class="wrap"><h1 id="hero-h">${esc(CALC.pricingTitle[l])}</h1><p class="lead">${esc(CALC.pricingLead[l])}</p></div></section>`;
const conversionBody = (cfg: SiteConfig, l: Lang, slug: string): string =>
  slug === 'pricing' ? pricingHero(l) + plans(cfg, l, { compact: true }) + calculators(l) + join(cfg, l) : (slug === 'try' ? guidedBody(l, sandboxEndpoint(cfg), ctaFor(cfg.ctaMode).guidedNext[l]) : conversionHero(l, slug)) + (slug === 'demos' || slug === 'try' ? '' : slug === 'migration' ? migrationBody(l) : join(cfg, l));

/** Page product id -> brand registry id (appearance only). */
const PRODUCT_BRAND: Record<string, string> = { clinic: 'clinic', pharmacy: 'pharmacy', lab: 'laboratory', radiology: 'radiology', dental: 'dental', nurse: 'nurse' };

function subPages(cfg: SiteConfig, l: Lang, a: Assets): OutFile[] {
  const opts = (slug: string, faqs: { q: string; a: string }[]) => ({ slug, faqs, base: urlPath(l) });
  const list: OutFile = { path: `${l}/products/index.html`, body: shell(cfg, l, `${PAGE_L.productsTitle[l]}`, PAGE_L.productsLead[l], a, productsBody(l), opts('products/', [])) };
  return [list, ...PRODUCTS.map((p) => ({ path: `${l}/${p.slug}/index.html`, body: shell(cfg, l, p.copy[l].title, p.copy[l].description, a, productBody(cfg, l, p), { ...opts(`${p.slug}/`, p.copy[l].faq.map(([q, x]) => ({ q, a: x }))), product: PRODUCT_BRAND[p.id] }) })), ...[...SOLUTIONS, ...PLATFORM_PAGES].map((p) => ({ path: `${l}/${p.slug}/index.html`, body: shell(cfg, l, p.copy[l].title, p.copy[l].description, a, solutionBody(l, p), opts(`${p.slug}/`, p.copy[l].faq.map(([q, x]) => ({ q, a: x })))) })), ...CONVERSION.map((p) => ({ path: `${l}/${p.slug}/index.html`, body: shell(cfg, l, p.title[l], p.lead[l], a, conversionBody(cfg, l, p.slug), { ...opts(`${p.slug}/`, []), calcScript: p.slug === 'pricing' }) })),
    // honest holding pages: reachable from the footer and the join form, never indexed, never in the sitemap
    ...LEGAL.map((p) => ({ path: `${l}/${p.slug}/index.html`, body: shell(cfg, l, `${p.title[l]} | ${BRAND[l]}`, p.lead[l], a, legalBody(l, p, cfg.contactEmail), { ...opts(`${p.slug}/`, []), noindex: true }) }))];
}

export const SUB_PATHS: readonly string[] = ['products/', ...[...PRODUCTS, ...SOLUTIONS, ...PLATFORM_PAGES, ...CONVERSION].map((p) => `${p.slug}/`)];

export function renderPages(cfg: SiteConfig, a: Assets): OutFile[] {
  const out: OutFile[] = [{ path: 'index.html', body: chooser(cfg, a) }, { path: '404.html', body: notFound(cfg, a) }];
  for (const l of LANGS) out.push({ path: `${l}/index.html`, body: home(cfg, l, a) }, ...subPages(cfg, l, a));
  return out;
}

export function sitemapXml(cfg: SiteConfig): string {
  const listed = ['', ...SUB_PATHS].flatMap((slug) => indexableLangs().filter((l) => { const self = `${urlPath(l)}${slug}`; return !cfg.seo || (!isNoindexPath(cfg.seo, self) && cfg.seo.homeInSitemap && (!cfg.seo.canonical[self] || cfg.seo.canonical[self] === `${cfg.origin}${self}`)); }).map((l) => ({ l, slug })));
  const alt = (slug: string) => indexableLangs().map((x) => `<xhtml:link rel="alternate" hreflang="${LOCALES[x].bcp47}" href="${cfg.origin}${urlPath(x)}${slug}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${cfg.origin}${slug ? `/ar/${slug}` : '/'}"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${listed.map(({ l, slug }) => `<url><loc>${cfg.origin}${urlPath(l)}${slug}</loc>${alt(slug)}</url>`).join('')}</urlset>\n`;
}
/** Non-indexable environments disallow everything and publish no sitemap. */
export function robotsTxt(cfg: SiteConfig): string {
  // Marketing additions (maker-checker in the API) are Disallow lines only and only on an indexable build; a test build always disallows everything
  return cfg.indexable ? `User-agent: *\nAllow: /\n${(cfg.seo?.robotsDisallow ?? []).map((p) => `Disallow: ${p}\n`).join('')}Sitemap: ${cfg.origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n';
}
