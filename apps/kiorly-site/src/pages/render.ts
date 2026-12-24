/** The body of a product page and of the products list. The head, header and footer come from ../render.ts. */
import type { Lang, SiteConfig, L10n } from '../config';
import { esc, sectionHead } from '../html';
import { ctaFor } from '../cta-mode';
import { icon } from '../art';
import { MODULES, SECURITY } from '../content';
import { PRODUCTS } from './products';
import type { ProductPage, DemoTab } from './types';
import { twinlitOptions } from './twinlit-data';
import { twin3dOptions } from './twin3d-data';
import { PRACTICAL, PRACTICAL_LEAD, PRACTICAL_TITLE } from './practical';
import { SOLUTIONS, type Block, type SolutionPage } from './solutions';

import { t } from '../i18n/t';
export const L = {
  products: t('المنتجات', 'Products'), productsTitle: t('منتجات كيورلي للأعمال', 'Kiorly for Business products'), productsLead: t('ستة منتجات للرعاية الصحية. كل منها يعمل وحده، وتجتمع تحت حساب واحد.', 'Six healthcare products. Each works on its own, and they combine under one account.'),
  start: t('ابدأ نشاطك', 'Start your business'), demo: t('اطلب عرضا', 'Request a demo'), pricing: t('الأسعار', 'Pricing'), explore: t('صفحة المنتج', 'Product page'),
  who: t('لمن هذا المنتج', 'Who it is for'), challenges: t('ما يعطل يومك', 'What gets in the way'), solution: t('ما يقدمه المنتج', 'What the product does'), ask: t('اسأل عن توفرها', 'Ask us about availability'), askNote: t('هذه القدرات لم نؤكد بعد توفرها العام. لا نعد بها هنا.', 'We have not confirmed these are generally available. Nothing here promises them.'),
  demoT: t('جرّب لوحة العمل', 'Try the dashboard'), demoNote: t('بيانات تجريبية: أرقام توضيحية وليست نتائج.', 'Demo data: example figures, not results.'),
  flow: t('يوم العمل خطوة بخطوة', 'The work, step by step'), roles: t('لكل دور شاشته', 'A view for each role'),
  money: t('الذكاء المالي', 'Financial Intelligence'), moneyNote: t('يختلف توفر المؤشرات حسب المنتج والباقة. اسأل قبل الاعتماد عليها.', 'Which measures are available depends on the product and plan. Ask before you rely on one.'),
  ai: t('مساعد كيورلي', 'Kiorly assistant'), aiNote: t('المساعد غير متاح للعموم بعد. هذه أمثلة لما يصمم للإجابة عنه، والقرار دائما لك.', 'The assistant is not generally available yet. These are examples of what it is designed to answer, and the decision is always yours.'),
  action: t('مركز الإجراءات', 'Business Action Center'), actionNote: t('مثال توضيحي: توصية ليست إجراء تم، ولا وفرا محققا.', 'Illustration: a recommendation is not a completed action or a saving achieved.'), signal: t('إشارة', 'Signal'),
  modes: t('نظام إدارة المنشأة، أو مع حجوزات كيورلي', 'Facility management, or with Kiorly bookings'), alone: t('نظام إدارة المنشأة فقط', 'Facility management only'), connected: t('مع استقبال حجوزات كيورلي', 'With Kiorly bookings'),
  integrations: t('التكاملات', 'Integrations'), st: { included: t('ضمن المنتج', 'Included'), setup: t('يتطلب إعدادا', 'Needs setup'), notLive: t('غير مفعل بعد', 'Not live yet'), ask: t('اسأل عنه', 'Ask us') },
  security: t('الأمان والصلاحيات', 'Security and permissions'),
  app: t('على هاتفك', 'On your phone'), appText: t('مساحة عملك في تطبيق واحد: كيورلي للأعمال. تظهر روابط المتاجر هنا عند نشر التطبيق.', 'Your workspace in one app: Kiorly for Business. Store links will appear here when the app is published.'),
  plans: t('الباقات والبدء', 'Plans and getting started'), plansText: t('الأسعار تأتي من المنصة وتظهر في صفحة الباقات.', 'Prices come from the platform and are shown with the plans.'),
  steps: [t('أخبرنا عن نشاطك', 'Tell us about your business'), t('نتحقق من البيانات والترخيص', 'We verify your details and licence'), t('تختار الباقة', 'You choose a plan'), t('تفتح مساحة عملك', 'Your workspace opens')],
  faq: t('أسئلة شائعة', 'Questions'),
  paths: t('أربع طرق للبدء', 'Four ways to start'), pathsLead: t('اختر ما يناسبك. لا يفتح أي منها دفعا حقيقيا ولا يرسل رسالة خارجية في المعاينة.', 'Pick what suits you. None of them takes a real payment or sends an external message in the preview.'),
  pathCallback: t('نتصل بك', 'We call you back'), pathCallbackText: t('اسم ورقم فقط، بلا تسجيل ولا مستندات.', 'A name and a number only: no registration, no documents.'), pathCallbackCta: t('اطلب مكالمة', 'Request a callback'),
  pathGuided: t('عرض موجه', 'Guided demo'), pathGuidedText: t('زيارة كاملة من الحجز إلى الفاتورة بقيم تجريبية.', 'A whole visit from booking to invoice with sample figures.'),
  pathGuidedClinic: t('زيارة كاملة بقيم تجريبية: فاتورة 500 ج.م، مدفوع 300، مستحق 200.', 'A whole visit with sample figures: invoice EGP 500, paid 300, due 200.'), pathGuidedCta: t('شاهد العرض', 'Watch the demo'),
  pathSandbox: t('مساحة تجربة', 'Sandbox'), pathSandboxText: t('مساحة وهمية تحفظ تقدمك يوما كاملا ويمكنك استئنافها برابط.', 'A synthetic workspace that keeps your progress for a day and can be resumed from a link.'), pathSandboxCta: t('جرّب المساحة', 'Try the sandbox'),
  pathJoin: t('انضم إلى كيورلي', 'Join Kiorly'), pathJoinText: t('سجّل نشاطك ليراجعه فريقنا ويفتح لك مساحة العمل.', 'Register your business; our team reviews it and opens your workspace.'), pathJoinCta: t('ابدأ التسجيل', 'Start registration'),
  platformNav: t('المنصة', 'Platform'), all: t('المزيد', 'More'), company: t('الشركة', 'Company'), patients: t('كيورلي للمرضى', 'Kiorly for patients'), command: t('مركز قيادة نشاطك', 'Your business command centre'),
  talk: t('تحدث إلينا', 'Talk to us'), solutions: t('الحلول', 'Solutions'), preview: t('معاينة', 'Preview'), previewNote: t('غير متاح للعموم بعد. ما تراه توضيح لما نبنيه.', 'Not generally available yet. What you see illustrates what is being built.'),
};

const sec = (id: string, title: string, body: string, alt = false, lead = '') => `<section class="sec${alt ? ' alt' : ''}" id="${id}" aria-labelledby="${id}-h"><div class="wrap">${sectionHead(id, '', title, lead).replace('<p class="eyebrow"></p>', '')}${body}</div></section>`;
const ticks = (xs: string[]) => `<ul class="ticks">${xs.map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>`;
const cards = (xs: [string, string][], cls = 'three') => `<ul class="cards ${cls} stagger">${xs.map(([h, p]) => `<li class="card reveal"><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('')}</ul>`;
const joinHref = (l: Lang, p: ProductPage) => `/${l}/?module=${p.join.module}&amp;type=${p.join.type}#join`;
/** The visitor picks a role and sees what that role does. */
const roleTabs = (label: string, roles: [string, string][]) => `<div class="tabs"><div role="tablist" aria-label="${esc(label)}" class="ftabs">${roles.map(([name], i) => `<button type="button" role="tab" class="ftab" id="role-tab-${i}" aria-controls="role-panel-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(name)}</button>`).join('')}</div>${roles.map(([name, text], i) => `<div role="tabpanel" class="fpanel card pd-role" id="role-panel-${i}" aria-labelledby="role-tab-${i}"${i ? ' hidden' : ''}><h3>${esc(name)}</h3><p>${esc(text)}</p></div>`).join('')}</div>`;
/** One primary action (registration: the only path that opens a workspace); the rest are plain links. The four ways to start are listed once, in #paths. */
const ctas = (l: Lang, p: ProductPage) => `<p class="row"><a class="btn big" href="${joinHref(l, p)}">${esc(L.start[l])}${icon('arrow', 'ic rtl-flip')}</a><a class="text-link" href="#paths">${esc(L.paths[l])}</a><a class="text-link" href="/${l}/#plans">${esc(L.pricing[l])}</a></p>`;
const TRY_TASK: Record<string, string> = { clinic: 'clinic', dental: 'dental', pharmacy: 'pharmacy', lab: 'lab', radiology: 'radiology', nurse: 'nursing' };
/** The four entry paths of a product page. Each one says what it does and what it does not do. */
export function entryPaths(l: Lang, p: ProductPage): string {
  const task = TRY_TASK[p.id] ?? 'clinic';
  const guided = p.id === 'clinic' ? L.pathGuidedClinic[l] : L.pathGuidedText[l];
  const card = (key: string, title: string, text: string, href: string, cta: string) => `<li class="card reveal" data-entry-path="${key}"><h3>${esc(title)}</h3><p>${esc(text)}</p><p><a class="btn ghost" href="${href}">${esc(cta)}</a></p></li>`;
  return sec('paths', L.paths[l], `<ul class="cards four stagger">${card('callback', L.pathCallback[l], L.pathCallbackText[l], '#demo-request', L.pathCallbackCta[l])}${card('guided', L.pathGuided[l], guided, `/${l}/try/#try-${task}`, L.pathGuidedCta[l])}${card('sandbox', L.pathSandbox[l], L.pathSandboxText[l], `/${l}/try/`, L.pathSandboxCta[l])}${card('join', L.pathJoin[l], L.pathJoinText[l], joinHref(l, p), L.pathJoinCta[l])}</ul>`, true, L.pathsLead[l]);
}

/** The static dashboard. The licensed one, when present, takes its place with the same data. */
export function demo(l: Lang, data: DemoTab[], title: string): string {
  const tabs = data.map((d, i) => `<button type="button" role="tab" class="ftab" id="pd-tab-${i}" aria-controls="pd-panel-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(d.name)}</button>`).join('');
  const panels = data.map((d, i) => `<div role="tabpanel" id="pd-panel-${i}" aria-labelledby="pd-tab-${i}"${i ? ' hidden' : ''}><div class="ws-stats">${d.kpis.map((k) => `<div class="kc-card kc-card--dense"><p class="kc-label">${esc(k.label)}</p><p class="kc-stat kc-stat--dense">${k.value}${esc(k.unit ?? '')}</p></div>`).join('')}</div><div class="kc-card"><p class="kc-label">${esc(d.chart.title)}</p><ul class="pd-bars">${d.chart.points.map((v, n) => `<li><span>${esc(d.chart.axis[n] ?? '')}</span><meter min="0" max="${Math.max(...d.chart.points)}" value="${v}">${v}</meter><b>${v}</b></li>`).join('')}</ul></div><div class="kc-card"><ul class="kc-list">${d.items.map((x) => `<li class="kc-row"><span class="kc-row-main"><span class="kc-row-title">${esc(x.title)}</span></span><span class="kc-chip kc-chip--quiet">${esc(x.state)}</span></li>`).join('')}</ul></div></div>`).join('');
  const options = JSON.stringify({ effect: 'dashboard', note: L.demoNote[l], label: title, tabs: data });
  return `<section class="sec alt" id="dashboard" aria-labelledby="dashboard-h" data-premium="tallyn-crm" data-fallback data-options="${esc(options)}"><div class="wrap"><div class="sec-head"><h2 id="dashboard-h">${esc(title)}</h2></div><div data-premium-fallback><p class="kxm-demo-tag">${esc(L.demoNote[l])}</p><div class="tabs"><div role="tablist" aria-label="${esc(title)}" class="ftabs">${tabs}</div>${panels}</div></div><div data-premium-host></div></div></section>`;
}

export function productBody(cfg: SiteConfig, l: Lang, p: ProductPage): string {
  const c = p.copy[l]; const m = MODULES[p.id][l];
  return [
    `<section class="hero small pd-hero" id="top" aria-labelledby="hero-h" data-acc="${p.id}"><div class="wrap"><p class="eyebrow pill">${icon(p.id)} ${esc(m.name)}</p><h1 id="hero-h">${esc(c.h1)}</h1><p class="lead">${esc(c.lead)}</p>${ctas(l, p)}</div></section>`,
    entryPaths(l, p),
    sec('who', L.who[l], `<ul class="chips">${c.who.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><h3 class="center-text">${esc(L.challenges[l])}</h3>${cards(c.challenges)}`),
    sec('solution', L.solution[l], `<div class="pd-two"><div class="card">${ticks(m.benefits)}</div><div class="card"><h3>${esc(L.ask[l])}</h3><ul class="chips">${c.ask.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted">${esc(L.askNote[l])}</p></div></div>`, true, m.pitch),
    demo(l, c.demo, L.demoT[l]),
    sec('flow', L.flow[l], `<ol class="chain journey reveal">${m.flow.map((s, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><p>${esc(s)}</p></li>`).join('')}</ol>`),
    sec('roles', L.roles[l], roleTabs(L.roles[l], c.roles), true),
    sec('money', L.money[l], `<ul class="chips">${c.money.measures.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted center-text">${esc(L.moneyNote[l])}</p>`, false, c.money.lead),
    sec('assistant', L.ai[l], `<ul class="chips">${c.questions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted center-text">${esc(L.aiNote[l])}</p>`, true),
    sec('action', L.action[l], `<p class="center-text"><span class="vstat is-beta">${esc(L.signal[l])}</span> ${esc(c.action.signal)}</p><ol class="chain">${c.action.steps.map((s, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><p>${esc(s)}</p></li>`).join('')}</ol><p class="muted center-text">${esc(L.actionNote[l])}</p>`),
    sec('modes', L.modes[l], `<div class="mode-grid"><article class="mode-card reveal"><h3>${esc(L.alone[l])}</h3>${ticks(m.standalone)}</article><article class="mode-card is-connected reveal"><h3>${esc(L.connected[l])}</h3>${ticks(m.connected)}</article></div>`, true),
    sec('integrations', L.integrations[l], `<ul class="pd-int">${c.integrations.map(([name, st]) => `<li><span>${esc(name)}</span><span class="vstat ${st === 'included' ? 'is-ok' : 'is-beta'}">${esc(L.st[st][l])}</span></li>`).join('')}</ul>`),
    sec('practical', PRACTICAL_TITLE[l], `<ul class="pd-int">${PRACTICAL[l].map((r) => `<li data-practical="${r.id}"><span><strong>${esc(r.title)}</strong> ${esc(r.text)}</span><span class="vstat ${r.state === 'included' ? 'is-ok' : 'is-beta'}">${esc(L.st[r.state][l])}</span></li>`).join('')}</ul>`, false, PRACTICAL_LEAD[l]),
    sec('security', L.security[l], cards(SECURITY.items[l].slice(0, 3).map((x) => [x.title, x.text])), true),
    sec('app', L.app[l], `<p class="center-text">${esc(L.appText[l])}</p>`),
    sec('start', L.plans[l], `<ol class="chain">${L.steps.map((s, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><p>${esc(s[l])}</p></li>`).join('')}</ol><p class="center-text muted">${esc(L.plansText[l])}</p><div class="center-text">${ctas(l, p)}</div>`, true),
    sec('faq', L.faq[l], `<div class="faq">${c.faq.map(([q, a]) => `<details><summary>${esc(q)}${icon('plus', 'ic plus')}</summary><p>${esc(a)}</p></details>`).join('')}</div>`),
    `<section class="sec alt" id="demo-request" aria-label="${esc(L.demo[l])}"><div class="wrap"><div class="join-card" data-demo data-lang="${l}" data-env="${esc(cfg.env)}" data-endpoint="${esc(cfg.leadEndpoint ?? '')}" data-type="${p.join.type}" data-module="${p.join.module}" data-title="${esc(ctaFor(cfg.ctaMode).label[l])}"></div></div></section>`,
  ].join('\n');
}

export function productsBody(l: Lang): string {
  const items = PRODUCTS.map((p) => `<li class="card reveal" data-acc="${p.id}"><span class="ico">${icon(p.id)}</span><h2><a href="/${l}/${p.slug}/">${esc(MODULES[p.id][l].name)}</a></h2><p>${esc(MODULES[p.id][l].pitch)}</p></li>`).join('');
  return `<section class="hero small pd-hero" id="top" aria-labelledby="hero-h"><div class="wrap"><h1 id="hero-h">${esc(L.productsTitle[l])}</h1><p class="lead">${esc(L.productsLead[l])}</p></div></section><section class="sec"><div class="wrap"><ul class="cards three stagger">${items}</ul></div></section><section class="sec alt" id="solutions" aria-labelledby="solutions-h"><div class="wrap"><div class="sec-head"><h2 id="solutions-h">${esc(L.solutions[l])}</h2></div><ul class="chips">${solutionLinks(l)}</ul></div></section>`;
}

const previewNote = (l: Lang) => `<p class="preview-note"><span class="vstat is-beta">${esc(L.preview[l])}</span><span>${esc(L.previewNote[l])}</span></p>`;

function block(l: Lang, b: Block, alt: boolean): string {
  const note = 'note' in b && b.note ? `<p class="muted center-text">${esc(b.note)}</p>` : '';
  const lead = 'lead' in b ? b.lead ?? '' : '';
  switch (b.kind) {
    case 'cards': return sec(b.id, b.title, cards(b.items), alt, lead);
    case 'chips': return sec(b.id, b.title, `<ul class="chips">${b.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${note}`, alt, lead);
    case 'flow': {
      const list = `<ol class="chain journey reveal">${b.items.map((s, n) => `<li><span class="n" aria-hidden="true">${n + 1}</span><p>${esc(s)}</p></li>`).join('')}</ol>${note}`;
      // five steps: the licensed pipeline prism (Tallyn) shows them where the private package is present; the list stays otherwise
      if (b.prism && b.items.length === 5) {
        const options = JSON.stringify({ effect: 'prism', label: b.title, stages: b.items.map((name) => ({ name })) });
        return `<section class="sec${alt ? ' alt' : ''}" id="${b.id}" aria-labelledby="${b.id}-h" data-premium="tallyn-crm" data-fallback data-options="${esc(options)}"><div class="wrap"><div class="sec-head"><h2 id="${b.id}-h">${esc(b.title)}</h2></div><div data-premium-fallback>${list}</div><div data-premium-host></div></div></section>`;
      }
      return sec(b.id, b.title, list, alt, lead);
    }
    case 'dashboard': return demo(l, b.tabs, b.title);
    case 'links': return sec(b.id, b.title, `<ul class="chips">${b.items.map(([slug, label]) => `<li><a href="/${l}/${slug}/">${esc(label)}</a></li>`).join('')}</ul>`, alt, lead);
    case 'twinlit': {
      const options = twinlitOptions(l);
      const kp = (options.data as { kpi: { work: { title: string; value: number; suffix: string } } }).kpi.work;
      return `<section class="sec${alt ? ' alt' : ''}" id="${b.id}" aria-labelledby="${b.id}-h" data-premium="twinlit" data-fallback data-options="${esc(JSON.stringify(options))}"><div class="wrap"><div class="sec-head"><h2 id="${b.id}-h">${esc(b.title)}</h2></div><div data-premium-fallback><p class="kxm-demo-tag">${esc(String(options.note))}</p><div class="kc-card kc-card--dense"><p class="kc-label">${esc(kp.title)}</p><p class="kc-stat kc-stat--dense">${kp.value.toLocaleString(l === 'ar' ? 'ar-EG' : 'en-US')}${esc(kp.suffix)}</p></div></div><div data-premium-host></div></div></section>`;
    }
    case 'twin3d': {
      const options = twin3dOptions(l, b.family);
      return `<section class="sec${alt ? ' alt' : ''}" id="${b.id}" aria-labelledby="${b.id}-h" data-premium="${b.family}" data-fallback data-options="${esc(JSON.stringify(options))}"><div class="wrap"><div class="sec-head"><h2 id="${b.id}-h">${esc(b.title)}</h2></div><div data-premium-fallback><p class="kxm-demo-tag">${esc(String(options.note))}</p><p class="muted">${esc(String(options.fallback))}</p></div><div data-premium-host></div></div></section>`;
    }
    case 'advisor': {
      const options = JSON.stringify({ label: b.label, note: b.note, prompts: b.prompts });
      return `<section class="sec${alt ? ' alt' : ''}" id="${b.id}" aria-labelledby="${b.id}-h" data-premium="nacre" data-fallback data-options="${esc(options)}"><div class="wrap"><div class="sec-head"><h2 id="${b.id}-h">${esc(b.title)}</h2></div><div data-premium-fallback><div class="faq">${b.prompts.map((p) => `<details><summary>${esc(p.label)}${icon('plus', 'ic plus')}</summary><p>${esc(p.reply)}</p></details>`).join('')}</div><p class="muted center-text">${esc(b.note)}</p></div><div data-premium-host></div></div></section>`;
    }
    case 'calculator': {
      const input = (name: string, label: string, value: number) => `<label>${esc(label)}<input type="number" inputmode="numeric" min="0" step="1" name="${name}" value="${value}"></label>`;
      const out = (name: string, label: string) => `<div class="kc-card kc-card--dense"><p class="kc-label">${esc(label)}</p><p class="kc-stat kc-stat--dense" data-twin-out="${name}">–</p></div>`;
      return sec(b.id, b.title, `<form class="pd-calc" data-twin>${input('price', b.price, 300)}${input('volume', b.volume, 200)}${input('cost', b.cost, 90)}${input('fixed', b.fixed, 25000)}${input('capacity', b.capacity, 260)}</form><p class="muted center-text" data-twin-capped hidden>${esc(b.capped)}</p><div class="ws-stats" aria-live="polite">${out('revenue', b.revenue)}${out('margin', b.margin)}${out('result', b.result)}${out('baseline', b.baseline)}${out('change', b.change)}${out('less', b.less)}${out('more', b.more)}</div>${note}`, alt);
    }
    case 'orbit': {
      const options = JSON.stringify({ label: b.label, bodies: b.bodies });
      return `<section class="sec${alt ? ' alt' : ''}" id="${b.id}" aria-labelledby="${b.id}-h" data-premium="your-sphere" data-fallback data-options="${esc(options)}"><div class="wrap"><div class="sec-head"><h2 id="${b.id}-h">${esc(b.title)}</h2></div><div data-premium-fallback>${cards(b.bodies.map((x) => [x.name, x.note]), 'four')}</div><div data-premium-host></div></div></section>`;
    }
    case 'week': return sec(b.id, b.title, `<div class="pd-week" tabindex="0"><table><thead><tr><td></td>${b.days.map((d) => `<th scope="col">${esc(d)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(([h, xs]) => `<tr><th scope="row">${esc(h)}</th>${xs.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${note}`, alt, lead);
  }
}

export function solutionBody(l: Lang, p: SolutionPage): string {
  const c = p.copy[l];
  const join = `/${l}/?module=${p.join.module}&amp;type=${p.join.type}#join`;
  const actions = `<p class="row"><a class="btn big" href="${join}">${esc(L.talk[l])}${icon('arrow', 'ic rtl-flip')}</a><a class="btn ghost big" href="/${l}/products/">${esc(L.products[l])}</a></p>`;
  return [
    `<section class="hero small pd-hero" id="top" aria-labelledby="hero-h"><div class="wrap"><p class="eyebrow pill">${icon(p.icon)} ${esc(c.name)}</p><h1 id="hero-h">${esc(c.h1)}</h1><p class="lead">${esc(c.lead)}</p>${p.preview ? previewNote(l) : ''}${actions}</div></section>`,
    ...c.blocks.map((b, i) => block(l, b, i % 2 === 0)),
    sec('faq', L.faq[l], `<div class="faq">${c.faq.map(([q, a]) => `<details><summary>${esc(q)}${icon('plus', 'ic plus')}</summary><p>${esc(a)}</p></details>`).join('')}</div><div class="center-text">${actions}</div>`, c.blocks.length % 2 === 0),
  ].join('\n');
}

export const solutionLinks = (l: Lang): string => SOLUTIONS.map((p) => `<li><a href="/${l}/${p.slug}/">${esc(p.copy[l].name)}</a></li>`).join('');
