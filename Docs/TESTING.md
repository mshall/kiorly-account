# Testing guide

How to run, seed and test. Synthetic data index: TEST_DATA.md.

> Consolidated 1 Dec 2026 from 2 documents; the earlier files stay in git history. Status labels are unchanged.

## Contents

1. Kiorly Passport test guide (DEV ONLY)
2. Upgrade notes (kiorex-account)

---

## Kiorly Passport test guide (DEV ONLY)

_Former file: `Docs/TESTING.md`_

> **DEV ONLY / synthetic.** All names, phones, e-mails, passwords, OTPs and TOTP seeds below are fake values for the local stack; they are refused when `NODE_ENV=production` and the sign-in pages never render any of them (no quick-pick panel, in any build); they are not in production builds. Providers are mocked (dev inbox / logs, PSP `sandbox-fake`, video `mock`). No tax-authority integration.
> This guide is the repo's slice of the workspace guide `TESTING.md` (parent folder `kiorex-v2/`, not part of this repository). Facts verified against the seeds and dev databases on 23 Nov 2026.

### Run the stack and seed it

```bash
# from the workspace root (kiorex-v2/): Postgres :5433 + the five APIs (Passport :4400, Kiorly :3010, Kiorly :4000, Pharmacy :3100, Lab :3200)
e2e/scripts/up.sh --build --seed      # first time; later just e2e/scripts/up.sh (stop: e2e/scripts/down.sh)
scripts/seed-all.sh                   # idempotent demo data in dependency order (--reset re-creates demo rows only)
```
One service only: `e2e/scripts/up.sh --restart --only=passport|kiorly|kiorex|pharmacy|lab > /tmp/up.log 2>&1`. Never touch ports 3000 / 5173 / 5175. Tests you run change data (a cancel stays cancelled): re-seed for the starting state.

```bash
cd kiorex-account
npm run db:seed:demo                 # 40 accounts, families, orgs, invitations, ops TOTP rows (idempotent)
npx tsx scripts/seed-demo.ts --reset # re-create demo records
npm test                             # vitest (incl. dev-test-users.test.ts)
```

URLs: sign-in and account pages http://localhost:4400/account, dev inbox http://localhost:4400/dev/inbox (OTP messages), OIDC discovery http://localhost:4400/.well-known/openid-configuration; clients: patient web :5180, ops console :5181, patient app :8081, Kiorly Clinic / Pharmacy / Lab web, staff app.

### No on-screen test users

No sign-in page (Passport phone, code and ops authenticator pages, Kiorly Home) renders test users, demo credentials, OTP hints or TOTP seeds, in any build (founder decision 27 Nov 2026). Sign in by typing the seeded values below; the fixed dev code and the ops TOTP are accepted server-side only, and the ops TOTP is derived from the seed with an authenticator or the test helpers.

Dev-only secrets: Passport OTP for every seeded phone **`000000`**; staff password **`Demo@12345`** (older Clinic accounts `admin@kiorly.com`, `superadmin@kiorly.com`, `admin@drahmedshall.com`: **`demo`**); Lab dev-login has no password; Postgres `postgres` / `postgres`.

### Test users: 3.1 Passport phones (OTP `000000`)

| Phone | Name | Use it for |
|---|---|---|
| `+201000001001` | Hoda Mahmoud / هدى محمود | richest history: completed visits, expired hold, 2 dependants (Yassin 8y, Laila 4y), 4 addresses, home bookings with Mona, an OFFERED waitlist entry, telemedicine ENDED, pharmacy order PENDING_PAYMENT |
| `+201000001002` | Samir Ali Nassar | co-guardian of Yassin; `mk03` CONFIRMED with deposit PAID (cancel/refund test); telemedicine WAITING; pharmacy PAID |
| `+201000001003` | Karim Mostafa | guardian of Salma (15y, court order); pharmacy REJECTED; physio |
| `+201000001004` | Nourhan Fathy / نورهان فتحي | pharmacy order `kx_ph_demo_4` READY; `mk26` pending clinic; lab `kx_lb_demo_1` PENDING_PAYMENT |
| `+201000001005` | Mahmoud El-Sayed / محمود السيد | cardiology, guardian of Adam (2y), uploaded ECG, 10-session physio series, care-plan request |
| `+201000001006` | Mariam Adel | `mk05` CONFIRMED (reschedule), telemedicine SCHEDULED, pharmacy DISPENSED, lab SUBMITTED |
| `+201000001007` | Omar Hegazy | lab `kx_lb_demo_4` COLLECTED (release it in Lab), pharmacy REJECTED |
| `+201000001008` | Dalia Ibrahim | **no-show with forfeited deposit** (`mk06`), lab result released, pharmacy CANCELLED |
| `+201000001009` | Tarek Zaki | **checked-in** today (`mk09`), lab result released; Passport link request `pending_review` |
| `+201000001010` | Heba Salah | cancelled and refunded (`mk12`); pending Nile Care nurse invitation |
| `+201000001011` / `…1012` / `…1013` | Youssef Ramadan / Rana Khaled / Nabila Hamdy | dentistry + lab cancelled / refunded, agency client / home-care plan `kx_cp_demo_1` (10 visits, 4 done) |
| `+201000000001` / `…0002` | Amira (ar) / Hassan (en) | plain patients |
| `+201000002001` .. `…2010` | Ahmed Fawzy (Nile Care owner), Sara, Dr Amr Salem, Mostafa Reda (pharmacist), Dina Wagdy (lab tech), Dr Nadia Fouad, Demo Pharmacy Owner, Omar Cashier, Dr Salma (lab signatory), Demo Lab Owner | provider-side people with a Passport identity (organisations, invitations, Sign in with Kiorly Passport on Kiorly) |
| `+201000003001` .. `…3011` | Mona (solo nurse), Agency Owner, Dina Dispatcher, Heba / Salma / Aya / Nadine / Rawan / Yara, Dr Mai Hassan (physio), Noha (pending invite) | Nurse edition personas; `…3004` Heba is the verified agency nurse |

#### 3.2 Ops console (Passport phone + `000000` + authenticator code)

| Phone | Role | TOTP seed (Base32, DEV ONLY) |
|---|---|---|
| `+201000000099` | Ops **super admin** (flags, gates, two-person approvals) | `<local seed +201000000099>` |
| `+201000009001` | Ops admin (everything except changing flags) | `<local seed +201000009001>` |
| `+201000009002` | Ops finance (role claim only; API treats it as `ops_admin`) | `<local seed +201000009002>` |
| `+201000009003` | Ops support (claim only) | none seeded: it enrols a new authenticator on first sign-in (the page shows the setup key) |

TOTP seeds are LOCAL and random (never committed): `cd kiorex-account && npm run dev:totp-secrets` prints them (file `kiorex-account/.local/totp-secrets.json`, git-ignored; `-- --rotate` makes new ones). Any authenticator app with the seed works, or `cd kiorex-account && node -e "console.log(require('otplib').generateSync({secret:'<paste the seed>',strategy:'totp'}))"`. A code can be used once: if "wrong code" appears right after a quick sign-in, wait for the next 30-second code.

### Flows

#### 4.1 Passport sign-in, sign-out and account pages (P1-P9)

1. **Sign in (patient).** Open http://localhost:5180 and press Sign in (or open http://localhost:4400/account). On Passport tap the chip **Hoda Mahmoud**. *Expected:* you land back signed in as Hoda; the code is also in http://localhost:4400/dev/inbox.
2. **By hand.** Enter `+201000001001`, continue, enter `000000`, choose "Not now" for the passkey. Same result. A wrong code shows an inline error with the attempts left; asking for a code six times for one phone is refused (5 per hour; `npm run db:reset` in `kiorex-account` clears it).
3. **Sign out.** In the patient web account menu choose Sign out. *Expected:* back signed out, and the Passport session ends too (pressing Sign in shows the phone page again, not an automatic sign-in).
4. **Family.** Chip Hoda, http://localhost:4400/account/family: Yassin and Laila active with "act as"; chip Samir shows Yassin as co-guardian; Karim shows Salma (court-order evidence); Tarek shows Zeina ended; dependants have no phone, so nothing to sign in with.
5. **Organisations.** Chip Ahmed Fawzy (`+201000002001`): `/account/orgs` lists Nile Care with members and invitations (pending, consumed, expired, with masked phones). Chip Heba Salah (`+201000001010`): accept the pending nurse invitation (token `demo-invite-nile-nurse`) and she becomes a nurse member (re-seed to repeat). Chip Mona (`+201000003001`): two organisations (solo and agency).
6. **Security.** Chip Hoda, `/account/security`: two synthetic passkeys, sessions (revoke one), events; revoking all sessions asks for step-up.
7. **Ops link review.** Chip Ops super admin, `/account/ops/links`: one pending request (secondary `+201000001009`). Do not approve unless you intend to change data.

More: `DEMO_DATA.md` (P1-P9), `Docs/TEST_DATA.md`.

---

## Upgrade notes (kiorex-account)

_Former file: `Docs/TESTING.md`_

Toolchain and dependency refresh of 20 Nov 2026. Runtime: **Node 26.13.1 (Lithium, Active LTS)**, pinned in `.nvmrc` and used by CI (`node-version-file`).

### Versions

| Tool | Before | After |
|---|---|---|
| Node.js (`.nvmrc`, CI, `engines`) | 22 in CI, `>=20` | 26.13.1, `>=26.13.0` |
| npm (bundled) | 11.12 | 11.20 |
| TypeScript | 5.9.3 | 7.0.2 (native compiler; `tsc -b` unchanged) |
| @types/node | 22.20 | 26.6 |
| Vitest | 2.1.9 | 5.1.1 (explicit `vite` 8.3.8 peer) |
| jsdom / testing-library/react / user-event | 31 / 16.3 / 14.6 | unchanged (latest); jest-dom 6.9 -> 8.0 |
| Playwright / axe | 1.65.1 / 4.14 | unchanged (already latest) |
| tsx / esbuild / oidc-provider / pg / otplib | 4.19 / 0.28 / 9.15 / 8.23 / 13.6 | tsx 4.23, others already latest |
| React / react-dom / @types/react | 18.3.1 | 19.3.1 |
| jose | 5.10 | 6.2 |
| zod | 3.25 | 4.6 |
| ulid | 2.4 | 3.0 |
| @simplewebauthn/server and browser | 13.3 | 14 |
| @types/oidc-provider | 8.8 | 9.13 |
| GitHub Actions | checkout v4/v6, setup-node v4, setup-opentofu v1, setup-tflint v4, trivy 0.28.0, github-script v7 | checkout v7, setup-node v7, setup-opentofu v2, setup-tflint v6, trivy-action 0.36.0, github-script v9; configure-aws-credentials v6 (latest) |
| OpenTofu | 1.13.9 | 1.13.9 (latest); providers aws 6.73 / archive 2.8 / random 3.9 already latest within constraints |
| Lambda runtime (IaC) | nodejs22.x | **nodejs24.x** (see below) |

No ESLint/Prettier/Jest/Prisma/Vite app/Tailwind/Dockerfiles exist in this repo. CI Postgres stays `postgres:16` (workspace rule: PostgreSQL 16 for the products).

### Pinned / deliberate

- **Lambda `nodejs26.x` is public preview** in AWS (no SLA, not for production). The IaC uses `nodejs24.x` (latest GA). Switch both `modules/aws/identity/main.tf` and `modules/product-stack/jobs.tf` to `nodejs26.x` once AWS announces GA. Nothing was applied.
- `npm` stays at the version bundled with Node 26.13.1 (11.20); npm 12 is not bundled with the LTS yet.

### Breaking changes handled

- **jose 6**: `KeyLike` removed, replaced by `CryptoKey` (keys.ts, fake-upstream.ts, packages/backchannel).
- **zod 4**: `z.record` needs an explicit key schema; `.passthrough()` migrated to `z.looseObject`.
- **@simplewebauthn 14**: `AuthenticatorTransportFuture` renamed `AuthenticatorTransport`.
- **oidc-provider 9 types**: `pkce.methods` no longer exists (S256 is the only method in v9, behaviour unchanged).
- **React 19**: no source changes required; root `react`/`react-dom` devDependencies added so `@testing-library/react` resolves the same React copy as the app.
- **Vitest 5**: requires `vite` as an explicit peer (added). jsdom logs harmless "HTMLCanvasElement getContext not implemented" notices from axe.
- **setup-opentofu v2** runs on the Node 24 action runtime, no input changes; **github-script v9** only affects scripts using `require('@actions/github')` (none here).

### Verify

```bash
nvm use                                   # 26.13.1
rm -rf node_modules && npm ci
npm run typecheck && npm test             # needs Postgres on 127.0.0.1:5433 (isolated schemas)
npm run test:e2e                          # Playwright on system Chrome
npm audit
cd infra/tofu/live/staging/frankfurt/kiorex-account && tofu init -backend=false -upgrade && tofu validate   # also prod; never apply
tofu fmt -check -recursive infra/tofu
```

Results at upgrade time: typecheck clean, 206/206 unit and integration tests, 19/19 Playwright tests, `npm audit` 0 vulnerabilities, `tofu validate` OK for staging and prod, lock files unchanged (already latest).
