# Domains and URLs per environment (ADR-038)

ONE table: `config/domains.json` (typed accessor `config/domains.ts`). Go-live is configuration only.

| Role | local | staging (placeholders) | production |
|---|---|---|---|
| Passport | http://localhost:4400 | https://account.staging.kiorex.com | https://account.kiorex.com |
| Kiorly Home (sign-in) | http://localhost:5194/signin | https://www.staging.kiorly.com/signin | https://www.kiorly.com/signin (kiorly.com redirects) |
| Clinic | http://localhost:5174 | https://clinic.staging.kiorly.com | https://clinic.kiorly.com (alias https://app.kiorly.com) |
| Nurse (edition of Clinic) | http://localhost:5174 | https://nurse.staging.kiorly.com | https://nurse.kiorly.com |
| Pharmacy | http://localhost:5192 | https://pharmacy.staging.kiorly.com | https://pharmacy.kiorly.com |
| Lab | http://localhost:5193 | https://lab.staging.kiorly.com | https://lab.kiorly.com |
| APIs | :3010 :3100 :3200 | api.clinic/pharmacy/lab.staging.kiorly.com | api.clinic/pharmacy/lab.kiorly.com (to confirm) |

## Who consumes it
- **Passport**: `GET /api/workspaces` product URLs (override `KX_WORKSPACE_URL_CLINIC|NURSE|PHARMACY|LAB`, tier from `KX_ENV`); the client registrations in `config/idp.json` (`kiorly-home`, `kiorly-clinic`, `kiorly-pharmacy-web`, `kiorly-lab-web`, staging and production blocks) are asserted equal to the table by `test/domains.test.ts`.
- **Kiorly Home**: `vite.config.ts` bakes only the selected environment (`KX_ENV=local|staging|production`) into the bundle, so a production build has no localhost (checked by `npm run check:bundle -w @kiorly/kiorly-home`).
- **Products** (separate repos, never import this file): carry the same hosts in their own env: web CORS allow-list and API `CORS_ORIGINS`, OIDC redirect and post-logout URIs (`<product>/auth/callback` or `/auth/kiorex/callback`, post-logout `<product>/` and `<home>/signin`), `PUBLIC_BASE_URL`, secure-cookie flags. Cookies are host-only, Secure, HttpOnly, SameSite=Lax; never `Domain=.kiorly.com`.
- **Product webs, Kiorly Home hand-off (24 Nov 2026)**: each web has a header link "Switch workspace" -> `<home>/signin?switch=1` (AR/EN). The Home origin is `VITE_KIORLY_HOME_URL` at build time (value = `home` of the table); `vite dev` falls back to http://localhost:5194, a production build without it shows no link. Each web login page starts "Sign in with Kiorly Passport" by itself when opened with `?sso=passport` (what Home sends; skipped on Back navigation so there is no loop).
- **Infra**: `infra/tofu/modules/kiorly-domains` reads the same JSON (ACM SANs, Route 53 records, CloudFront and App Runner custom-domain mapping per environment). `tofu validate` only; never applied here.
- **Mobile**: `config/app-links/` templates for the staff app (com.kiorly.app), served by Kiorly Home at `/.well-known/` on the Home host of the environment (`app.<env>.kiorly.com` per the ADR-059 registry; `www.kiorly.com` is superseded; rendered at Home build time by `apps/kiorly-home/app-links.ts`) and, since GRW-P1-H, `apple-app-site-association.kiorex.json` / `assetlinks.kiorex.json` for `https://kiorex.com/.well-known/` (com.kiorex.app, patient app; paths in `appLinks.patient`). The patient files are rendered by the Kiorly API from `APPLE_TEAM_ID` and `ANDROID_SHA256_CERT_FINGERPRINTS` (`GET /.well-known/*`); Team ID and fingerprints stay NEEDS_HUMAN.
- **Patient-facing hosts (GRW-P1-H)**: each environment now carries `patient` (`kiorex.com`; staging `www.staging.kiorex.com` is a placeholder), `link` (`kiorly.link`; the founder decision on whether it serves the clinic page or redirects is open, work-packages section 7 item 24) and `widget` (`book.kiorex.com`, NEEDS_HUMAN host name). Staging hosts are placeholders until confirmed.

## Hard-coded host audit (23 Nov 2026)
Searched Clinic, Pharmacy, Lab, Passport, staff app and Kiorly platform for `kiorly.com`, `app.kiorly.com`, `kiorly.link`: no host is hard-coded in runtime code. Findings are all documentation strings in OpenTofu variable descriptions (`app.kiorly.com`, `mail.kiorly.com` examples), the Clinic stacks' `nurse_domain` default `nurse.kiorly.com` (matches the table), a marketing link in the Kiorly landing page, store-copy text in the staff app, and mocked URLs in provider unit tests. CSP is `frame-ancestors 'none'` and CORS/redirect lists come from env. Nothing to fix in code; product env must be set from this table at go-live (NEEDS_HUMAN D10).

## Password handoff configuration (ADR-038, 24 Nov 2026)
Each product API (Clinic, Pharmacy, Lab) exposes `POST /auth/handoff/login` and `/auth/handoff/exchange` for Kiorly Home's Password method. Set per environment, derived from this table: `KIORLY_HOME_ORIGINS` = `home` + `aliases.home` (comma list; without it production refuses every handoff, the local default `http://localhost:5194` is dev only), and the product web URL for the redirect (`APP_WEB_URL` Clinic, `WEB_APP_URL` Pharmacy, `PUBLIC_BASE_URL` Lab). Pharmacy and Lab add the Home origins to their CORS list automatically; Clinic's CORS is already open and the endpoint checks `Origin` itself. Home calls the hosts in `api` (api.clinic / api.pharmacy / api.lab). A Passport-only deployment (Pharmacy AUTH_MODE=oidc, Lab AUTH_MODE=oidc) answers 404 `LOCAL_LOGIN_DISABLED` and Home switches to Passport.
