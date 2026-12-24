# @kiorly/kiorly-site: the Kiorly public site (single-page index + join flow)

Static, bilingual (Arabic right to left and English), light theme, no framework. A Node build script renders the pages to HTML, esbuild bundles three tiny scripts, and `dist/` is ready for **S3 + CloudFront** at the registry service `kiorly.marketing` (`test.kiorly.com` now, `kiorly.com` in production; ADR-059). Since 28 Nov 2026 the home page is a rich **single-page experience** with the full lead pipeline behind it (platform `Docs/LEADS.md`).

| Page | Content |
|---|---|
| `/` | language chooser. Script: stored choice (`kiorly-lang`, localStorage and cookie) else **Arabic** (the browser language is not consulted), `location.replace` to `/ar/` or `/en/` keeping query and hash. Without JavaScript and for crawlers it shows both links; canonical `/`, hreflang ar/en/x-default |
| `/<lang>/` | hero with an illustrative one-patient journey across the products, **the five verticals** (Clinic, Pharmacy, Lab, Radiology, Dental, each with status: Available or Beta pilot), how joining works (scroll-driven line), product details (the five plus Nurse, staff app, hospitals and chains: benefits, standalone vs connected, flow, mock-up), who it is for (clinics, pharmacies, labs, imaging, dental, patients), the shared platform (Passport, marketplace, patient app, electronic prescriptions shown only as a draft under legal review), standalone vs connected, what connecting to Kiorly adds (marketplace, bookings, Passport, Pay, growth engine, commission visible to both sides, reconciliation, order flows) with a diagram, four journeys, security and privacy, **plans (live, from the platform)**, FAQ, and the **Join us** form |
| `404.html`, `robots.txt`, `sitemap.xml` (production only) | |

Illustrations and "screenshots" are inline SVG generated in `src/art.ts` (illustrative mock-ups with no real data; text inside them is localised and mirrored for RTL). Logos: the Kiorly lockups and marks (identical to `_brand/dist/svg/kiorly-*`, guarded) and the **founder Kiorly logo** (`assets/brand/kiorly-*`, copied byte for byte from the brand kit, parity tested, shown only in "Kiorly by Kiorly" places at 120 px or wider). Fonts: Jost, IBM Plex Sans Arabic and Plus Jakarta Sans SemiBold (SIL OFL, `assets/vendor/OFL.txt`).

## Redesign (1 Dec 2026)

New information architecture and visual system: light and dark theme (system preference first, button remembers the choice in `kiorly-theme`, set before first paint by `src/boot.ts`), self-hosted WOFF2 fonts (format conversion of the same OFL files), minified CSS, scroll reveal with stagger, a reading-progress bar and a scroll-driven "how it works" line (`src/client.ts`), a hero journey panel animated by CSS only. Everything honours `prefers-reduced-motion` (no animation, nothing hidden). New copy lives in `src/content-home.ts`; the existing copy in `src/content.ts` is unchanged except the hero and the Dental/Radiology badge (now **Beta (pilot)**). The page still claims no price, certification, customer number, uptime or legal validity of electronic prescriptions (guarded by `test/site.test.ts`). CSP is unchanged (no inline script or style; the line and progress bar are set through the CSSOM). Checks: vitest, Playwright (axe in light and dark, both languages, 1280 and 360 px), Lighthouse on the local build (performance 100 en / 96 ar, accessibility 100).

## Landing chapters and motion (10 Dec 2026)

The page leads with a demo workspace, six verticals, surgical care coordination (PREVIEW: the platform flag is off), the connected network, shared operations,
a scripted assistant demo and a generic anatomy illustration. Copy: `src/content-landing.ts`. Behaviour: `src/scenes.ts`, a second deferred bundle; the page reads
without it. `src/marketing/` and `src/cards/` are vendored copies, never edited here:

```bash
node <workspace>/_marketing/scripts/vendor.cjs apps/kiorly-site/src/marketing
node <workspace>/_brand/scripts/vendor-cards.cjs static apps/kiorly-site/src/cards
```

## Language in the URL (founder decision, 29 Nov 2026)

`/ar/` and `/en/` are real pages (own canonical, og:url, og:locale, hreflang ar/en/x-default; the sitemap lists both with the same alternates). The default for a first-time visitor is Arabic. An explicit `/ar/` or `/en/` URL always wins and is remembered; the language link keeps the page, query string and hash (`src/lang-pref.ts`, unit tests in `test/lang.test.ts`, Playwright in `e2e/site.spec.ts`). `404.html` carries the same redirect script: an unprefixed legacy URL lands on `/{language}/{path}` (a prefixed path is never redirected, so no loop). Edge: no change needed; the CloudFront directory function already maps `/ar` and `/ar/` to `/ar/index.html`.

## French and Spanish (W2-AC-SITE, KIORLY_I18N_FR_ES)

`/fr/` and `/es/` exist for every page that `/ar/` and `/en/` have (45 each, 182 files with the root and the 404). Same URL convention: `/fr/pricing/` next to `/en/pricing/`.

- **Copy.** `t(ar, en)` (`src/i18n/t.ts`) now returns `{ ar, en, fr, es }`. French (vous) and Spanish (usted) come from `src/i18n/catalog.json`, one entry per English string, keyed by a hash of it. A missing entry falls back to English and `test/i18n-catalog.test.ts` requires none. Maintain it with `npx tsx apps/kiorly-site/tools/catalog.mts todo|import|sync|review`.
- **Status.** Every fr/es page is `MACHINE_DRAFT` (visible strip, `data-review`), `noindex,nofollow`, self-canonical, outside the sitemap, and listed in no other language's hreflang until native review. fr/es pages list ar, en, themselves and x-default. Test builds stay noindex.
- **Held (tier T3).** Pricing, legal, terms and consent wording (`held: true` in the catalogue, 77 entries) is NOT installed: the approved English shows, with a localized notice. The join and demo forms in fr/es cannot be sent (button disabled, links to the ar/en version of the same page). Plan names and features from the platform (ar/en only) show in English on fr/es.
- **Prices.** EGP stays EGP; only the number format is localized. `test/price01.test.ts` asserts 699 / 6,990 / 29,990 in identical minor units across 6 sectors x 2 terms x 4 languages.
- **Weight.** The browser gets `assets/i18n.<lang>.<hash>.js` on fr/es pages only (client-reachable strings); ar/en pages load no dictionary.
- **Language persistence (changed).** Only an explicit pick in the language menu is remembered (`kiorly-lang`); visiting a `/fr/` or `/en/` URL no longer stores anything, and the browser language is still never read. This supersedes the 29 Nov rule below for URL visits.
- **Edge.** `deploy/cloudfront-index-rewrite.js` redirects `?lang=ar|en|fr|es` on unprefixed paths; `test/edge-lang.test.ts` checks every generated route against a real build.
- fr/es payloads to the platform use `locale: 'en'` (`toLegacyLocale`) until the platform accepts them.

## SEO (1 Dec 2026)

Per-language title, description, canonical, hreflang (ar, en, x-default), Open Graph and Twitter card with a 1200x630 share image, `robots.txt` and `sitemap.xml` (indexable builds only), and one JSON-LD `@graph`: Organization, WebSite (no SearchAction, the site has no search), WebPage, SoftwareApplication for the products that are available (Clinic, Pharmacy, Lab, Nurse, the app; coming-soon products, prices, ratings and reviews are never marked up) and FAQPage. Validate with `node scripts/seo/validate-jsonld.mjs <dist>/ar/index.html` (workspace root). **Test hosts stay noindex**: `KIORLY_INDEXABLE` defaults to true only for `KIORLY_SITE_ENV=prod`; see `_docs/growth/SEO_PLAYBOOK.md` for the launch switch.

## Build

Every host comes from the registry (no host literal in code):

```
npm run env:emit -w @kiorly/kiorly-site -- --env test      # KIORLY_SITE_ENV, KIORLY_SITE_ORIGIN, KIORLY_HOME_URL, KIORLY_LEAD_ENDPOINT
npm run build -w @kiorly/kiorly-site -- --env test         # same values read from the registry, then builds dist/
KIORLY_SITE_ENV=test KIORLY_SITE_ORIGIN=... KIORLY_HOME_URL=... KIORLY_LEAD_ENDPOINT=... npm run build -w @kiorly/kiorly-site   # explicit values
```

| Variable | Meaning |
|---|---|
| `KIORLY_SITE_ENV` | `local`, `dev`, `test`, `staging`, `pilot`, `prod` (required) |
| `KIORLY_SITE_ORIGIN` | https origin of the site (canonical, hreflang and sitemap URLs) |
| `KIORLY_HOME_URL` | https origin of Kiorly Home; "Sign in" goes to `<origin>/signin` |
| `KIORLY_LEAD_ENDPOINT` | `https://<kiorly.api host>/api/v1/public/leads` (from the registry). **Unset = mock mode**: the form validates and says nothing was sent. `pilot` and `prod` refuse to build without it (`KIORLY_ALLOW_MOCK_LEADS=true` overrides) |
| `KIORLY_PLANS_ENDPOINT` | `https://<kiorly.api host>/api/v1/public/plans` (from the registry; `env:emit` prints it). The page reads the plans from it when it loads. **Unset = the neutral "plans are being finalised" text only.** The site holds no plan, price or feature of its own (the old `KIORLY_PLANS_FILE` is gone) |
| `KIORLY_SEO_SETTINGS_URL` | `https://<kiorly.api host>/api/v1/public/seo-settings/kiorly-site` (from the registry). Read ONCE at build time: Marketing's titles, share image, indexing narrowing, canonical overrides, structured-data toggles, robots additions and verification tags (ops console, SEO settings, surface Kiorly site). Unset, unreachable, unsigned (pilot/prod) or malformed = built-in values; the build log says which. Analytics ids are not emitted (no consent banner on this site yet); approved redirects are written to `dist/_seo/redirects.json` for the edge |
| `KIORLY_SEO_SETTINGS_KEY` | build-time secret (never committed) = the API's `SEO_SETTINGS_SIGNING_KEY`; with it (and always for pilot and prod) an unsigned or tampered answer is refused |
| `KIORLY_INDEXABLE` | `true`/`false`; default indexable only in `prod` |
| `KIORLY_CONTACT_EMAIL` | optional address shown in the footer and the no-JavaScript fallback |

Non-production builds show a "Preview build" strip and visible `TODO_NEEDS_HUMAN` notes; a production build drops those markers (the consent text keeps its draft mark until counsel signs).

## Plans (live)

The Plans section ships a **skeleton** of the same size as the live area (`aria-busy`, one screen-reader announcement) and, inside `<noscript>`, the honest text "Contact us to learn the available prices". In the browser `src/plans.ts` does `GET <KIORLY_PLANS_ENDPOINT>` (no credentials, no referrer, 6 s timeout), validates the answer strictly against `kiorly.public-plans.v1` and shows one of five states (`data-state` on `[data-plans]`): `loading`, `live`, `empty` (valid answer, no plans: an honest note), `failed` (error or timeout, `data-reason`, with a **Try again** button and a contact link) and `stale` (the platform failed but this tab holds an earlier answer: shown with its time and a retry; sessionStorage, public data only). It never shows an empty answer before the response and never a number the contract does not carry.

Six products always have a tab (Clinic, Pharmacy, Lab, Radiology, Dental, Nursing). A product the contract does not list, or lists without a published (subscribable) plan, is **quote-only**: the page does not ask the visitor to select a package. It offers “enter an estimated monthly cost”, “work out the maximum worthwhile subscription” (benefit − add-ons = max base; leftover after a fee; setup months to break even), and “request a quote”. A blank cost is unknown, never free. A plan with `quoteOnly` or no price still shows “request a quote”. A **monthly / annual** switch shows both periods; the effective monthly cost and the saving are **computed** from the two published prices in integer minor units (`computeSavings`), and nothing is claimed when a price is missing or the year is not cheaper. Costs outside the plan price (setup and migration, messages, support, training, trial, taxes, cancellation, renewal, downgrade, export, commission, payment fees, extra staff) are listed as "stated in the quote", never with a number.

The visitor's choice (`product`, `plan`, `cadence`, `country`, `channel`) lives in the query string (other parameters are kept) and in sessionStorage, so it survives a refresh, the language switch (the language link keeps the query) and a return from signing in. A plan that is no longer in the answer, or is quote-only, is dropped with a message; the page never invents one. The browser never sends a price: the platform stays the authority for every amount. Arabic counts use CLDR plural forms (`src/plural.ts`). Words come from `src/content.ts` `PLANS`; values from the platform are escaped.

## The join form

Five steps (how to join + provider type; the business, with fields that depend on the type; contact and location; licences and plan; preferences, review and consent). The two choices **Standalone** / **Standalone and connected to Kiorly** are in the page (cards) and as the first step. Picklists come from the live `GET <endpoint>/config` (edited in the admin Settings) with `src/form-defaults.json` as the offline default (regenerate from the platform: `scripts/emit-lead-form-defaults.ts`). Client validation mirrors the platform rules (`src/lead.ts`); the server stays the authority (400 `VALIDATION_FAILED { fields }` sends the visitor to the right step). Spam control on this side: a hidden honeypot; the platform adds strict validation, body limit, rate limits and idempotency (`Idempotency-Key`, one key per attempt, reused on retries). No CAPTCHA. Nothing the visitor types is stored in the browser or the URL. Success screen: reference number (`KL-XXXXXXXX`), copy button, what happens next.

Payload (JSON, no credentials, no referrer): see `buildPayload` in `src/lead.ts` and platform `apps/api/src/leads/lead-validation.ts`.

## Hosting

- Upload `dist/` to the private S3 bucket behind CloudFront (OAC) with `deploy/cloudfront-index-rewrite.js` (OpenTofu `envs/test`, service `kiorly.marketing`). HTML `max-age=300`, assets immutable.
- Headers by the response-headers policy (HSTS, nosniff, referrer policy, `frame-ancestors 'none'`); the page CSP allows only same-origin scripts, styles and fonts, and `connect-src` to the lead and plans endpoint origins (the same API origin). CORS: the platform allow-lists the site origin (registry `cors.kiorly.api`).

## Tests

`npx vitest run apps/kiorly-site` (config, the plans reader and renderer in jsdom, client validation, whole-site build checks: both languages, RTL, sections, SEO, brand parity, no localhost or hardcoded host, no price in the build, links and ids resolve, production variant) and `npx playwright test -c apps/kiorly-site/e2e/playwright.config.ts` (a mock-leads site and a live-endpoint site on ports 5496/5497 with the endpoint intercepted: language redirect and RTL, no horizontal scroll at 375/768/1280, tabs by keyboard, reduced motion, no-JavaScript, axe on the page, every tab and every form step in both languages, the full form flow, conditional fields, validation, idempotent retry, 400 to step mapping, live configuration, honeypot, and the live plans with the endpoint intercepted: tabs, prices only where set, Arabic digits, fallback on 503 / garbage / silence, join prefill, axe at 375px). The deployed end-to-end is `e2e/kx-test/tests/10-site-leads.spec.ts`.

## Trust pages (12 Dec 2026)

`/ar|en/privacy|terms|support|complaints|refunds|data-access|status/` (`src/pages/legal.ts`) are honest holding pages: what is true today, who to ask, and a plain "not published yet" for any official text that counsel has not approved. They carry no legal wording, service time, certification or number, are `noindex` and are not in the sitemap. They are linked from the footer, and the join form's consent links to `/privacy/`. Build tests fail on a dead internal link and on editorial wording ("under review", "being finalised", markers) in any page.

## Primary call to action (founder decision D-Y, 26 Dec 2026)

The primary button and the title of the short form come from ONE config, `src/cta-mode.ts`, selected by the build setting `KIORLY_CTA_MODE`:

| Mode | Wording | Use |
|---|---|---|
| `interest` (default) | Register your interest | Until commercial, renewal, cancellation, tax and legal terms are published |
| `quote` | Request a quote | The same form, worded as a quote request |
| `trial` | Request a trial | The previous wording; only once the trial terms are approved and published |

Unset gives `interest`; an unknown value fails the build. All modes use the same form, endpoint and lead intent, so switching changes words and target only (`test/cta-mode.test.ts` proves it, and that the default build has no trial wording and no unapproved free-period, discount, cancellation or tax promise in any of the four languages). To revert to the old wording: set `KIORLY_CTA_MODE=trial` in the build environment and redeploy. The site holds no commercial term: periods, percentages and prices belong to the platform's commercial configuration (Kiorly Control Center, owned by its dedicated session) and are not typed here.
