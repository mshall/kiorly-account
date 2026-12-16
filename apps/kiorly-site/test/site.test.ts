import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { buildSite } from '../src/build';
import { resolveConfig, type SiteConfig } from '../src/config';
import { SECTIONS, SUB_PATHS } from '../src/render';
import { FAQ, MODULES, MODULE_ORDER } from '../src/content';
import { PRODUCTS } from '../src/pages/products';
import { LEGAL, legalPaths } from '../src/pages/legal';

const ENV = { KIORLY_SITE_ENV: 'test', KIORLY_SITE_ORIGIN: 'https://site.example', KIORLY_HOME_URL: 'https://home.example' };
const PLANS_URL = 'https://api.example/api/v1/public/plans';
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
const read = (root: string, rel: string) => readFileSync(path.join(root, rel), 'utf8');
const tmp: string[] = [];
async function make(env: Record<string, string>) {
  const cfg: SiteConfig = resolveConfig(env);
  const out = mkdtempSync(path.join(os.tmpdir(), 'kiorly-site-')); tmp.push(out);
  await buildSite(cfg, out);
  return { cfg, out };
}
afterAll(() => { for (const t of tmp) rmSync(t, { recursive: true, force: true }); });

describe('built site (test environment, mock leads, plans not wired)', () => {
  let out = ''; let cfg: SiteConfig;
  beforeAll(async () => { ({ out, cfg } = await make(ENV)); });

  it('link previews: every page has absolute Open Graph and Twitter tags, a 1200x630 image under 300 KB and PNG icons that exist', () => {
    for (const page of ['index.html', 'en/index.html', 'ar/index.html']) {
      const html = read(out, page);
      for (const tag of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt']) expect(html, `${page} ${tag}`).toContain(`property="${tag}"`);
      expect(html).toContain('property="og:image" content="https://site.example/assets/share/og-image.jpg"');
      expect(html).toContain('property="og:image:width" content="1200"'); expect(html).toContain('property="og:image:height" content="630"');
      expect(html).toContain('name="twitter:card" content="summary_large_image"'); expect(html).toContain('name="twitter:image" content="https://site.example/assets/share/og-image.jpg"');
      expect(html).toContain('rel="apple-touch-icon" href="/assets/share/apple-touch-icon.png"'); expect(html).toMatch(/rel="icon" href="\/assets\/share\/favicon-32\.[0-9a-f]{10}\.png"/); expect(html).toMatch(/rel="icon" href="\/assets\/brand\/favicon\.[0-9a-f]{10}\.svg"/); expect(html).toContain('rel="shortcut icon" href="/favicon.ico"');
    }
    expect(statSync(path.join(out, 'assets/share/og-image.jpg')).size).toBeLessThan(300 * 1024);
    expect(existsSync(path.join(out, 'favicon.ico'))).toBe(true); expect(readFileSync(path.join(out, 'favicon.ico')).readUInt16LE(2)).toBe(1); // a real ICO, not the 404 page
    for (const f of ['apple-touch-icon.png', 'favicon-32.png', 'icon-192.png', 'icon-512.png']) expect(existsSync(path.join(out, 'assets/share', f))).toBe(true);
  });

  it('writes the home page and the sub-pages in all four languages plus the root chooser and the 404, and nothing else', () => {
    const pages = walk(out).filter((f) => f.endsWith('.html')).map((f) => path.relative(out, f)).sort();
    expect(pages).toEqual(['404.html', 'index.html', ...['ar', 'en', 'fr', 'es'].flatMap((l) => ['', ...SUB_PATHS, ...legalPaths()].map((s) => `${l}/${s}index.html`))].sort());
  });
  it('root chooser and 404 carry the redirect script, which never reads the browser language; the chooser links both pages (no JS, crawlers) and has canonical + ar/en/x-default alternates', () => {
    const lang = readdirSync(path.join(out, 'assets')).find((n) => /^lang\..*\.js$/.test(n))!; const code = read(out, `assets/${lang}`);
    expect(code).not.toMatch(/navigator|languages/); expect(code).toContain('kiorly-lang');
    for (const page of ['index.html', '404.html']) expect(read(out, page), page).toContain(`/assets/${lang}`);
    const root = read(out, 'index.html');
    expect(root).toContain('href="/ar/"'); expect(root).toContain('href="/en/"'); expect(root).toContain('<link rel="canonical" href="https://site.example/">');
    for (const h of ['ar', 'en', 'x-default']) expect(root).toContain(`hreflang="${h}"`);
    for (const page of ['ar/index.html', 'en/index.html']) expect(read(out, page), page).not.toContain(`/assets/${lang}`); // the home pages never redirect: no loop
  });
  it('every page names the other language in og:locale:alternate, and the root icon files exist (Safari, iOS and crawlers ask for them by name)', () => {
    for (const [page, alt] of [['ar/index.html', 'en_US'], ['en/index.html', 'ar_EG'], ['index.html', 'ar_EG']] as const) expect(read(out, page), page).toContain(`property="og:locale:alternate" content="${alt}"`);
    for (const f of ['favicon.svg', 'apple-touch-icon.png', 'favicon.ico']) expect(existsSync(path.join(out, f)), f).toBe(true);
    expect(readFileSync(path.join(out, 'apple-touch-icon.png')).subarray(1, 4).toString()).toBe('PNG');
    expect(readFileSync(path.join(out, 'favicon.svg'), 'utf8')).toContain('<svg');
  });
  it('each language page has its own canonical, og:url and og:locale', () => {
    expect(read(out, 'ar/index.html')).toContain('property="og:url" content="https://site.example/ar/"'); expect(read(out, 'ar/index.html')).toContain('property="og:locale" content="ar_EG"');
    expect(read(out, 'en/index.html')).toContain('property="og:url" content="https://site.example/en/"'); expect(read(out, 'en/index.html')).toContain('property="og:locale" content="en_US"');
  });
  it('the language switch link points at the other language page', () => {
    expect(read(out, 'ar/index.html')).toMatch(/class="lang" href="\/en\/" hreflang="en"/); expect(read(out, 'en/index.html')).toMatch(/class="lang" href="\/ar\/" hreflang="ar"/);
  });
  it('Arabic is right to left, English left to right', () => { expect(read(out, 'ar/index.html')).toMatch(/<html lang="ar" dir="rtl"[^>]*>/); expect(read(out, 'en/index.html')).toMatch(/<html lang="en" dir="ltr"[^>]*>/); });
  it('has exactly one h1, a title, a description, a canonical and hreflang pairs; every section has a heading and an id', () => {
    for (const l of ['ar', 'en']) {
      const h = read(out, `${l}/index.html`);
      expect(h.match(/<h1[ >]/g)).toHaveLength(1); expect(h).toMatch(/<title>[^<]{5,}<\/title>/); expect(h).toMatch(/<meta name="description" content="[^"]{20,}"/);
      expect(h).toContain(`<link rel="canonical" href="https://site.example/${l}/">`); expect(h).toContain('hreflang="ar"'); expect(h).toContain('hreflang="en"'); expect(h).toContain('hreflang="x-default"');
      for (const s of SECTIONS) { expect(h, s).toContain(`id="${s}"`); expect(h, `${s} heading`).toContain(`id="${s}-h"`); }
      expect(h.match(/<h2[ >]/g)!.length).toBeGreaterThanOrEqual(SECTIONS.length);
    }
  });
  it('Kiorly Dental and Kiorly Radiology are available like the other products (founder, 4 Dec 2026): no beta or pilot claim, no invented price, a join link, in the structured data (both languages)', () => {
    for (const l of ['ar', 'en'] as const) {
      const h = read(out, `${l}/index.html`);
      for (const id of ['dental', 'radiology'] as const) {
        expect(MODULES[id][l].status, `${l} ${id}`).toBeUndefined();
        const panel = new RegExp(`<div role="tabpanel" id="panel-${id}"[\\s\\S]*?</figure>[\\s\\S]*?href="#join"[^>]*>`).exec(h)?.[0] ?? '';
        expect(panel, `${l} ${id}`).not.toBe('');
        expect(panel).not.toMatch(/beta|pilot|تجريبي|مرحلة تجريبية/i);
        const text = JSON.stringify(MODULES[id][l]);
        expect(text).not.toMatch(/\d\s*(EGP|جنيه|USD|\$)|ج\.م|certified|validated|approved|معتمد|مرخص/i); // no price, no legal or clinical claim
      }
      expect(h).not.toMatch(/Beta \(pilot\)|تجريبي \(Beta\)|in beta, as pilots/i);
      const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join(' ');
      expect(ld).toContain(MODULES.dental[l].name); expect(ld).toContain(MODULES.radiology[l].name);
      expect(h).not.toMatch(/legally valid|legally binding|fully integrated|صالحة قانونيا|ملزمة قانونيا/i);
    }
    expect(MODULES.dental.en.benefits.join(' ')).toMatch(/Odontogram|odontogram/);
    expect(JSON.stringify(MODULES.radiology.en)).toMatch(/cannot self-book/); // patients still cannot self-book imaging: not advertised
  });
  it('shows every product with benefits, standalone and connected, a flow and a screenshot mock-up (both languages)', () => {
    for (const l of ['ar', 'en'] as const) {
      const h = read(out, `${l}/index.html`);
      for (const id of MODULE_ORDER) { const m = MODULES[id][l]; expect(h, `${l} ${id}`).toContain(`id="panel-${id}"`); expect(h).toContain(m.name); for (const b of m.benefits) expect(h).toContain(b.replace(/&/g, '&amp;').replace(/'/g, '&#39;')); expect(h).toContain(`<title id="m-${id}-t">`); }
      expect(h.match(/role="tabpanel"/g)!.length).toBeGreaterThanOrEqual(MODULE_ORDER.length + 4);
    }
  });
  it('explains the connected benefits: marketplace, booking, Passport, Pay, growth engine, commission visible to both sides, reconciliation, orders', () => {
    const h = read(out, 'en/index.html');
    for (const w of ['Patient discovery', 'Bookings on your live slots', 'Kiorly account', 'Kiorly Pay', 'Growth engine', 'Commission, visible to both sides', 'Reconciliation and settlement', 'Orders, labs and pharmacy', 'From search to visit', 'From prescription to pharmacy', 'From request to lab result', 'The home visit']) expect(h, w).toContain(w);
  });
  it('offers the two join choices in the page and in the form container', () => {
    const h = read(out, 'en/index.html');
    expect(h).toContain('data-join-mode="STANDALONE"'); expect(h).toContain('data-join-mode="CONNECTED"'); expect(h).toContain('data-join data-lang="en"'); expect(h).toContain('data-endpoint=""');
    expect(h).toContain('data-mock-banner'); expect(h).toContain('<noscript>');
  });
  it('non-production: noindex everywhere, robots disallows all, no sitemap, preview strip', () => {
    for (const f of walk(out).filter((x) => x.endsWith('.html'))) expect(readFileSync(f, 'utf8'), f).toContain('<meta name="robots" content="noindex,nofollow">');
    expect(read(out, 'robots.txt')).toBe('User-agent: *\nDisallow: /\n'); expect(existsSync(path.join(out, 'sitemap.xml'))).toBe(false);
    expect(cfg.previewBanner).toBe(true); expect(read(out, 'en/index.html')).toContain('class="preview"');
    for (const f of walk(out).filter((x) => /\.(html|js)$/.test(x))) expect(readFileSync(f, 'utf8'), f).not.toContain('TODO_NEEDS_HUMAN');
  });
  it('plans: no endpoint means an honest contact text, never "being finalised", a price, a figure or a plan name of our own', () => {
    for (const l of ['ar', 'en']) { const h = read(out, `${l}/index.html`); expect(h).toContain('data-plans-fallback'); expect(h).not.toContain('data-plans-live'); expect(h).not.toContain('data-plan-placeholder'); expect(h).not.toContain('data-endpoint="https://api.example/api/v1/public/plans"'); }
    expect(read(out, 'en/index.html')).toContain('Contact us to learn the available prices.'); expect(read(out, 'ar/index.html')).toContain('تواصل معنا لمعرفة الأسعار المتاحة.');
    for (const f of ['ar/index.html', 'en/index.html']) { const h = read(out, f); expect(h).not.toMatch(/\b(EGP|USD|E£)\b|ج\.م|جنيه|\$\s?\d|\d\s?(EGP|جنيه)|\d+\s?%/); expect(h).not.toContain('being finalised'); expect(h).not.toContain('قيد الإعداد'); }
  });
  it('T15 no dead link: every internal link of every page leads to a page or asset that was built', () => {
    const files = new Set(walk(out).map((f) => path.relative(out, f)));
    const bad: string[] = [];
    for (const f of walk(out).filter((x) => x.endsWith('.html'))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/<a\s[^>]*href="(\/[^"#?]*)/g)) {
        const href = m[1]!; const rel = href === '/' ? 'index.html' : href.endsWith('/') ? `${href.slice(1)}index.html` : href.slice(1);
        if (!files.has(rel)) bad.push(`${path.relative(out, f)} -> ${href}`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });
  it('T15 no editorial or internal warning is public: no "under review", "being finalised", marker, founder or counsel wording on any page', () => {
    const banned = /الصياغة قيد المراجعة|الصياغة القانونية|القانونية قيد المراجعة|قيد الإعداد|قيد التحديد|قيد الاعتماد|بانتظار المراجعة|NEEDS_HUMAN|copy under review|wording is under review|under legal review|being finalised|pending approval|pending legal review|yet to be set|Draft content|founder|counsel/i;
    const hits: string[] = [];
    for (const f of walk(out).filter((x) => x.endsWith('.html'))) { const text = readFileSync(f, 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ''); const plain = text.replace(/<[^>]*>/g, ' '); const m = banned.exec(plain) ?? /\bTODO\b/.exec(plain); /* TODO is case-sensitive: "todo" is a Spanish word */ if (m) hits.push(`${path.relative(out, f)}: ${m[0]}`); }
    expect(hits).toEqual([]);
  });
  it('trust pages exist in both languages, say what is not published instead of faking it, offer one primary action, and are never indexed', () => {
    for (const l of ['ar', 'en']) for (const p of LEGAL) {
      const h = read(out, `${l}/${p.slug}/index.html`);
      expect(h, `${l}/${p.slug}`).toContain('<meta name="robots" content="noindex,nofollow">'); expect(h).toContain('data-legal-status'); expect((h.match(/class="btn big"/g) ?? []).length).toBe(1);
      expect(h).not.toMatch(/\d+\s?(%|EGP|جنيه)|ISO|SOC|HIPAA|GDPR/);
    }
    expect(read(out, 'en/privacy/index.html')).toContain('not published yet'); expect(read(out, 'ar/privacy/index.html')).toContain('لم يُنشر بعد');
    for (const l of ['ar', 'en']) expect(read(out, `${l}/index.html`)).toContain(`href="/${l}/privacy/"`);
  });
  it('the consent links to the privacy page, carries a version and no internal marker', () => {
    const js = read(out, 'assets/' + readdirSync(path.join(out, 'assets')).find((n) => /^site\..*\.js$/.test(n))!);
    expect(js).toContain('data-privacy-link'); expect(js).not.toContain('pending legal review'); expect(js).not.toContain('TODO_NEEDS_HUMAN'); expect(js).toContain('draft-2');
  });
  it('sign-in links go to the Home origin from the build environment', () => { expect(read(out, 'en/index.html')).toContain('href="https://home.example/signin"'); });
  it('contains no localhost or hardcoded host: every absolute URL is one the build was given', () => {
    const allowed = new Set(['https://site.example', 'https://home.example', 'https://schema.org', 'http://www.w3.org', 'http://www.sitemaps.org']);
    for (const f of walk(out).filter((x) => /\.(html|js|css|txt|xml|svg)$/.test(x) && !x.endsWith('OFL.txt'))) { // the font licence text names its own project
      const t = readFileSync(f, 'utf8'); expect(t, f).not.toMatch(/localhost|127\.0\.0\.1/);
      for (const m of t.matchAll(/https?:\/\/[a-z0-9.-]+/gi)) expect(allowed.has(m[0].replace(/\/$/, '')), `${f}: ${m[0]}`).toBe(true);
    }
  });
  it('each product page has its own title, canonical, language twin and FAQ data, and claims nothing it lists under ask', () => {
    for (const l of ['ar', 'en'] as const) for (const p of PRODUCTS) {
      const h = read(out, `${l}/${p.slug}/index.html`);
      expect(h).toContain(`<title>${p.copy[l].title}</title>`);
      expect(h).toContain(`rel="canonical" href="https://site.example/${l}/${p.slug}/"`);
      expect(h).toContain(`href="/${l === 'ar' ? 'en' : 'ar'}/${p.slug}/"`);
      expect(h).toContain('"@type":"FAQPage"');
      expect(h).toContain('data-premium="tallyn-crm"');
      for (const x of MODULES[p.id][l].benefits) expect(p.copy[l].ask).not.toContain(x);
    }
  });
  it('the five-step "adding a business" flow carries the licensed prism and keeps its plain list as the fallback', () => {
    for (const l of ['ar', 'en'] as const) {
      const h = read(out, `${l}/business-owners/index.html`);
      const sec = h.slice(h.indexOf('id="add"') - 40, h.indexOf('id="add"') + 2400);
      expect(sec).toContain('data-premium="tallyn-crm"'); expect(sec).toContain('&quot;effect&quot;:&quot;prism&quot;'); expect(sec).toContain('data-premium-fallback');
      expect(sec.match(/<li><span class="n"/g)).toHaveLength(5);
    }
  });
  it('CSP allows scripts and connections only to self (mock mode adds no remote origin) and no inline script runs', () => {
    const h = read(out, 'en/index.html'); expect(h).toContain("script-src 'self'"); expect(h).toContain("connect-src 'self';"); expect(h).toContain("form-action 'none'");
    expect(h.match(/<script(?![^>]*type="application\/ld\+json")[^>]*>/g)!.every((s) => /\bsrc="/.test(s))).toBe(true);
  });
  it('brand: the founder logos (Kiorly for Business, and each product on its own page) are shipped byte-identical to the brand kit; no retired brand name or file', () => {
    const kx = path.resolve(__dirname, '../../../../_brand/kiorly-brand/dist/svg'); const sum = (b: Buffer) => createHash('sha256').update(b).digest('hex');
    const home = read(out, 'en/index.html') + read(out, 'ar/index.html') + read(out, 'index.html');
    for (const f of ['kiorly-business-logo.svg', 'kiorly-business-logo-dark.svg']) expect(home).toContain(f);
    expect(read(out, 'en/index.html')).toContain('data-kiorly-product="business"');
    for (const [slug, id] of [['clinics', 'clinic'], ['pharmacies', 'pharmacy'], ['laboratories', 'laboratory'], ['radiology', 'radiology'], ['dental', 'dental'], ['nursing', 'nurse']] as const) {
      const h = read(out, `en/${slug}/index.html`);
      expect(h, slug).toContain(`data-kiorly-product="${id}"`); expect(h, slug).toContain(`kiorly-${id}-logo.svg`); expect(h, slug).toContain(`kiorly-${id}-logo-dark.svg`);
    }
    for (const page of ['en/index.html', 'ar/index.html']) { expect(read(out, page)).not.toMatch(/Kiorex|كيوريكس|kiorex-(logo|mark)/); expect(read(out, page)).not.toMatch(/kiorly-lockup|kiorly-mark|362FA2/i); } // brand-allow: legacy-record (asserts the retired colour is gone)
    for (const f of walk(path.join(out, 'assets')).filter((x) => /\.(css|js)$/.test(x))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/362FA2/i); // brand-allow: legacy-record (asserts the retired colour is gone)
    if (!existsSync(kx)) return;
    for (const f of readdirSync(path.join(out, 'assets/brand')).filter((x) => /-(logo|icon)(-dark)?\.svg$/.test(x))) expect(sum(readFileSync(path.join(out, 'assets/brand', f))), f).toBe(sum(readFileSync(path.join(kx, f))));
  });
  it('every internal link and asset reference resolves to a built file; every in-page link targets an existing id', () => {
    for (const f of walk(out).filter((x) => x.endsWith('.html'))) {
      const h = readFileSync(f, 'utf8');
      for (const m of h.matchAll(/(?:href|src|srcset)="(\/[^"#?]*)"/g)) { let rel = m[1]!; if (rel.endsWith('/')) rel += 'index.html'; expect(existsSync(path.join(out, rel)), `${path.relative(out, f)} -> ${m[1]}`).toBe(true); }
      for (const m of h.matchAll(/href="#([a-z-]+)"/g)) if (m[1] !== 'main' && m[1] !== 'top') expect(h, `#${m[1]}`).toContain(`id="${m[1]}"`);
      for (const m of h.matchAll(/<use href="#([a-z-]+)"/g)) expect(h, m[1]).toContain(`<symbol id="${m[1]}"`);
    }
  });
  it('all images have alt text, every inline illustration has a title, and ids are unique', () => {
    for (const l of ['ar', 'en']) {
      const h = read(out, `${l}/index.html`); for (const m of h.matchAll(/<img\b[^>]*>/g)) expect(m[0]).toMatch(/\balt="/);
      expect((h.match(/<svg class="art"[^>]*role="img"[^>]*aria-labelledby="/g) ?? []).length).toBe((h.match(/<svg class="art"/g) ?? []).length);
      const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!); expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    }
  });
  it('the FAQ is in the page and in the structured data', () => { const h = read(out, 'en/index.html'); for (const f of FAQ.items.en) expect(h).toContain(f.q.replace(/'/g, '&#39;')); expect(h).toContain('"@type":"FAQPage"'); });
  it('the script stays small', () => { const js = readdirSync(path.join(out, 'assets')).find((n) => /^site\..*\.js$/.test(n))!; expect(statSync(path.join(out, 'assets', js)).size).toBeLessThan(145_000); }); // 115k -> 145k: T26 sector ROI scenario math on pricing (client-only, no new prices)
});

describe('built site (production, live lead endpoint, live plans endpoint)', () => {
  let out = '';
  beforeAll(async () => { ({ out } = await make({ ...ENV, KIORLY_SITE_ENV: 'prod', KIORLY_LEAD_ENDPOINT: 'https://api.example/api/v1/public/leads', KIORLY_PLANS_ENDPOINT: PLANS_URL, KIORLY_CONTACT_EMAIL: 'hello@site.example' })); });
  it('is indexable: robots allows, sitemap lists both languages with alternates, no preview strip, 404 not indexable', () => {
    expect(read(out, 'robots.txt')).toContain('Sitemap: https://site.example/sitemap.xml');
    const x = read(out, 'sitemap.xml'); expect((x.match(/<url>/g) ?? []).length).toBe(2 * (1 + SUB_PATHS.length)); expect(x).toContain('hreflang="en" href="https://site.example/en/"'); expect(x).toContain('hreflang="ar" href="https://site.example/ar/"'); expect(x).toContain('hreflang="x-default" href="https://site.example/"');
    expect(read(out, 'en/index.html')).toContain('<meta name="robots" content="index,follow">'); expect(read(out, 'en/index.html')).not.toContain('class="preview"'); expect(read(out, '404.html')).toContain('noindex');
  });
  it('the plans section ships the fallback text and a hidden live area; the page reads the platform at load; the build holds no plan, no price and no TODO marker', () => {
    for (const l of ['en', 'ar']) {
      const h = read(out, `${l}/index.html`);
      expect(h).toContain(`data-endpoint="${PLANS_URL}"`); expect(h).toContain('data-plans-skeleton'); expect(h).toMatch(/data-plans-live aria-live="polite" aria-busy="true"/); expect(h).toContain('<noscript><div class="note-box" data-plans-fallback>'); expect(h).not.toContain('قيد الإعداد'); expect(h).not.toContain('being finalised');
      expect(h).not.toContain('data-needs-human'); expect(h).not.toContain('TODO_NEEDS_HUMAN');
      const labels = JSON.parse(/data-labels="([^"]+)"/.exec(h)![1]!.replace(/&quot;/g, '"').replace(/&amp;/g, '&')); expect(labels.tbd).toBeTruthy(); expect(Object.keys(labels.modules).sort()).toEqual(['clinic', 'dental', 'lab', 'nurse', 'pharmacy', 'radiology']);
      expect(h).not.toMatch(/\b(EGP|USD)\b|\d\s?(EGP|جنيه)/);
    }
    expect(read(out, 'ar/index.html')).toContain('data-plans-skeleton');
  });
  it('the form posts to the configured endpoint, which is the only extra CSP connect origin; no mock banner; footer shows the contact', () => {
    const h = read(out, 'en/index.html'); expect(h).toContain('data-endpoint="https://api.example/api/v1/public/leads"'); expect(h).toContain("connect-src 'self' https://api.example;"); expect(h).not.toContain('data-mock-banner'); expect(h).toContain('mailto:hello@site.example');
  });
  it('structured data: one graph with Organization, WebSite and WebPage; only available products are applications; no price, rating, review, contact data or SearchAction', () => {
    for (const f of ['ar/index.html', 'en/index.html']) {
      const html = read(out, f); const m = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)!; const g = JSON.parse(m[1]);
      const types = g['@graph'].map((n: { '@type': string }) => n['@type']);
      expect(types).toEqual(expect.arrayContaining(['Organization', 'WebSite', 'WebPage', 'FAQPage', 'SoftwareApplication']));
      expect(JSON.stringify(g)).not.toMatch(/"(offers|price|aggregateRating|review|telephone|email|SearchAction|potentialAction)"/); // Dental and Radiology are available since 4 Dec 2026, so they are applications too
    }
  });

});

describe('built site (production without a plans endpoint)', () => {
  it('shows the neutral note and fetches nothing', async () => {
    const { out } = await (async () => { const cfg = resolveConfig({ ...ENV, KIORLY_SITE_ENV: 'prod', KIORLY_ALLOW_MOCK_LEADS: 'true' }); const o = mkdtempSync(path.join(os.tmpdir(), 'kiorly-site-')); tmp.push(o); await buildSite(cfg, o); return { out: o }; })();
    const h = read(out, 'en/index.html'); expect(h).toContain('Contact us to learn the available prices.'); expect(h).not.toContain('being finalised'); expect(h).not.toContain('data-plan-placeholder'); expect(h).not.toContain('data-plans-live'); expect(h).not.toMatch(/data-plans data-endpoint=/); expect(h).not.toContain('TODO_NEEDS_HUMAN');
  });
});

describe('CSP: no inline style attributes (CloudFront serves style-src self)', () => {
  it('no rendered page carries a style="..." attribute', async () => {
    const { out } = await make(ENV);
    const bad = walk(out).filter((f) => f.endsWith('.html')).filter((f) => /\sstyle="/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});

describe('landing chapters', () => {
  let out = '';
  beforeAll(async () => { ({ out } = await make(ENV)); });

  it('six verticals, surgical care labelled a preview with no booking claim, the assistant labelled a scripted demo (both languages)', () => {
    for (const l of ['ar', 'en'] as const) {
      const h = read(out, `${l}/index.html`);
      expect(h.match(/<li class="vcard /g)).toHaveLength(6);
      // surgery lives under solutions: the home page links to it, and its own page is labelled a preview with no booking claim
      const sol = /<section class="sec alt" id="solutions"[\s\S]*?<\/section>/.exec(h)![0];
      expect(sol).toContain(`/${l}/surgical-partners/`);
      expect(h).not.toContain('id="surgical"');
      const page = read(out, `${l}/surgical-partners/index.html`);
      expect(page).toContain(l === 'ar' ? 'معاينة' : 'Preview');
      expect(page).not.toMatch(/book surgery|احجز عمليت/i);
      expect(h).toContain(l === 'ar' ? 'المساعد غير متاح للعموم بعد' : 'The assistant is not generally available yet');
      expect(h).toContain(l === 'ar' ? 'بيانات تجريبية' : 'Demo data');
    }
  });
  it('motion is a separate deferred script, self-hosted, with every chapter readable without it', () => {
    const name = readdirSync(path.join(out, 'assets')).find((n) => /^scenes\..*\.js$/.test(n))!;
    expect(statSync(path.join(out, 'assets', name)).size).toBeLessThan(60_000);
    const h = read(out, 'en/index.html');
    expect(h).toContain(`<script src="/assets/${name}" defer></script>`);
    expect(h).not.toMatch(/\sstyle="/); // the policy is style-src 'self'
    for (const line of ['Summarise this morning', 'Surgical partners']) expect(h).toContain(line);
  });
});
