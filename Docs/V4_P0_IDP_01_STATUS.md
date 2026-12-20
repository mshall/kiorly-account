# V4-P0-IDP-01 — Cognito default vs Keycloak cutover (kiorly-account)

**Verdict:** Cognito remains the operating default. Keycloak cutover is **OFF**. Hosted TEST Passport discovery is live and Passport-branded (not Keycloak). Reversible TEST Keycloak rollout is **BLOCKED** (not a fake PASS). No production identity change in this engagement. Messaging Hub (MH) out of scope.

**Probed:** 15 Dec 2026, 08:39 Asia/Dubai (04:39 UTC). Synthetic / public metadata only. No secrets.

Evidence JSON: [`Docs/evidence/v4-p0-idp-01/`](evidence/v4-p0-idp-01/).

---

## 1) Config / flag keys and defaults (from code)

| Key / surface | Location | Default / observed value | Meaning |
|---|---|---|---|
| `identityProvider.defaultForNewInstalls` | `config/idp.json` | `"cognito"` | New installs stay on Cognito |
| `identityProvider.legacyManaged` | `config/idp.json` | `"cognito"` | Legacy managed IdP |
| `identityProvider.keycloakCutover` | `config/idp.json` | `"admin_opt_in"` | Live switch requires admin enablement; not default |
| `multiProvider.defaultOperatingMode` | `config/idp.json` | `"COGNITO_ONLY"` | Wave-1 operating default |
| `multiProvider.scopes[*].operatingMode` | `config/idp.json` (`local`, `production`, `consumer`) | `"COGNITO_ONLY"` | Scope overrides do not flip Keycloak on |
| Cognito provider `enabled` | same scopes | `true` | Cognito routable |
| Keycloak provider `enabled` | same scopes | `false` | Keycloak registered but disabled |
| `multiProvider.persistence.allowRealUsers` | `config/idp.json` | `false` | Real-user migration gate closed |
| `multiProvider.persistence.realUserMigrationGate` | `config/idp.json` | `"BLOCKED_FOUNDER"` | Explicit founder gate |
| `multiProvider.isolatedEnvAdminApis.enabled` | `config/idp.json` | `false` | Isolated admin HTTP off |
| `multiProvider.adminRecovery.cognitoDefaultPreserved` | `config/idp.json` | `true` | Recovery policy requires Cognito default |
| `multiProvider.adminRecovery.keycloakCutover` | `config/idp.json` | `"off"` | Recovery policy forbids cutover ON |
| `multiProvider.adminRecovery.liveRealUserMigration` | `config/idp.json` | `false` | No live real-user migration |
| `DEFAULT_IDP_OPERATING_MODE` | `packages/idp-provider/src/types.ts` | `'COGNITO_ONLY'` | Code default when mode unset |
| `parseOperatingMode(undefined)` | `packages/idp-provider/src/modes.ts` | `COGNITO_ONLY` | Undefined env → Cognito |
| Direct `COGNITO_ONLY` → `KEYCLOAK_ONLY` | `ALLOWED_MODE_TRANSITIONS` | **rejected** | No direct cutover |
| `KEYCLOAK_PHONE_OTP_BRIDGE` | `apps/dev-idp/src/app.ts` | unset / not `"1"` → bridge OFF | Passport-mediated KC phone OTP bridge |
| `PASSPORT_ACTIVITY_LIVE_CUTOVER` | `apps/dev-idp/src/activity/service.ts` | unset / not `"true"` → synthetic only | FA-18 activity cutover (orthogonal; Cognito still default) |
| `KX_COEXISTENCE_MAX_ACCESS_AGE` | coexistence verifier | default `3600` | Bound only; does not enable Keycloak |

Lock test: `test/identity-clients.test.ts` (Cognito default + `admin_opt_in` + `COGNITO_ONLY`). Additional evidence lock: `test/v4-p0-idp-01-evidence.node.test.ts`.

Issuer registry notes (not Keycloak live):

- Passport / Cognito-continuation issuers in `config/idp.json`: `local` `http://localhost:4400`, `staging` `https://account.staging.kiorly.com`, `production` `https://account.kiorly.com`.
- Keycloak **candidates** in `keycloakIssuer`: local compose, `https://account.test.kiorly.com/realms/kiorly-consumer` (TEST), `https://account.eg.kiorly.com/realms/kiorly-consumer` (EG prod candidate). Candidates ≠ live cutover.

---

## 2) Hosted TEST probe — `passport.test.kiorly.com`

| Probe | Result |
|---|---|
| `GET https://passport.test.kiorly.com/.well-known/openid-configuration` | **HTTP 200** JSON |
| `GET https://passport.test.kiorly.com/.well-known/oauth-authorization-server` | **HTTP 200** (same document shape) |
| `GET https://passport.test.kiorly.com/idp/.well-known/openid-configuration` | **HTTP 404** |
| `GET https://account.test.kiorly.com/realms/kiorly-consumer/.well-known/openid-configuration` | **DNS NXDOMAIN** (host unresolved) |

Discovery `issuer`: `https://passport.test.kiorly.com` (byte-for-byte self). Fingerprints:

- **Not** Cognito AWS path (`cognito-idp.*.amazonaws.com` absent).
- **Not** Keycloak (`/realms/` absent; candidate Keycloak TEST host does not resolve).
- Passport / node-oidc-provider shape: PAR, back-channel logout supported, JWKS kid `dev-6ce8b3b5`.

Full public discovery JSON: [`evidence/v4-p0-idp-01/passport-test-openid-configuration.json`](evidence/v4-p0-idp-01/passport-test-openid-configuration.json). JWKS summary (no modulus dump): [`passport-test-jwks-summary.json`](evidence/v4-p0-idp-01/passport-test-jwks-summary.json).

---

## 3) Remaining Cognito dependencies (inventory)

Still in-tree / operating assumptions (do **not** delete):

1. **OpenTofu identity modules** — `infra/tofu/modules/aws/identity` and `identity-privileged` (Cognito user pools, clients, domain, Lambda permissions, pre-token triggers).
2. **OTP / Cognito adapter path** — `packages/otp-sender/src/cognito.ts`; Cognito custom-auth / phone OTP remains the native consumer capability in the matrix.
3. **IdP provider Cognito adapters** — `packages/idp-provider/src/adapters/cognito.ts`, `adapters/admin/cognito-admin.ts`, `cognito-sdk-admin.ts`.
4. **Seed / ops scripts** — `scripts/seed-cognito-demo.mjs`, `scripts/adapters/cognito-adapter.mjs` (+ tests).
5. **Config issuers + claims mapping** — `config/idp.json` `issuer.*`, `claimsMapping.*.cognito`, Cognito-enabled `multiProvider` providers, secret refs `aws-sm:/kiorly/.../cognito-client`.
6. **Passport as Cognito-shaped stand-in** — local `apps/dev-idp` and hosted TEST `passport.test.kiorly.com` continue Cognito-continuation semantics under `COGNITO_ONLY`.
7. **Back-channel compensation** — Cognito lacks native OIDC back-channel logout; Passport / `@kiorly/backchannel` compensation remains required while Cognito is default (`Docs/NEEDS_HUMAN.md` S5).
8. **Product client id wiring** — Cognito-generated app client ids still need env injection for products (`Docs/NEEDS_HUMAN.md` S6 / D6).
9. **Migration / coexistence machinery** — IDP-08 engine and coexistence verifier can speak Cognito↔Keycloak in fixtures only; live migration remains `BLOCKED_FOUNDER`.

---

## 4) BLOCKED next step (not PASS)

| Claim | Status |
|---|---|
| Cognito default in repo config + code | **PROVEN** |
| Keycloak cutover OFF (`admin_opt_in` / recovery `off` / `COGNITO_ONLY`) | **PROVEN** |
| Hosted TEST Passport OIDC discovery | **PROVEN** (200) |
| Reversible hosted TEST Keycloak rollout | **BLOCKED** |
| Production Keycloak / identity cutover | **BLOCKED_FOUNDER** (out of scope; must stay OFF) |

**BLOCKED next step (TEST, reversible, still not cutover):**

1. Authorized AWS TEST role for account `990597228737` / `eu-central-1` (identity CLI deploy remains blocked without it — see `Docs/KEYCLOAK_ADOPTION.md` / `identity/overlays/aws-test/`).
2. Publish a **non-default** Keycloak TEST release whose public origin is a verified host (today `account.test.kiorly.com` does not resolve). Do **not** steal `passport.test.kiorly.com`.
3. Run `npm run identity -- verify --env test --market EG` against that release with synthetic fixtures only.
4. Keep `multiProvider.defaultOperatingMode = COGNITO_ONLY` and `identityProvider.keycloakCutover = admin_opt_in` until a separate founder-approved mode transition (`COGNITO_ONLY` → `COEXISTENCE` first; never direct to `KEYCLOAK_ONLY`).

Until steps 1–3 land, do **not** label Keycloak TEST rollout PASS. Packaging + fixture tests ≠ hosted Keycloak issuer.

---

## 5) Adjacent brand debt — `business.test.kiorly.com` → legacy `api.test.kiorly.com`

Documented here so IdP status work does not pretend the TEST surface is fully Kiorly-branded. **Deploy/env / registry debt** — do not invent `api.test.kiorly.com` as a code default (host **does not resolve** as of this probe).

### HTML embeds (public)

From `GET https://business.test.kiorly.com/en/` (HTTP 200):

| Attribute | Value |
|---|---|
| `data-endpoint` (plans) | `https://api.test.kiorly.com/api/v1/public/plans` |
| `data-endpoint` (leads, ×2) | `https://api.test.kiorly.com/api/v1/public/leads` |
| `data-apply-flags` | `https://api.test.kiorly.com/api/v1/flags/effective?market=EG` |
| `data-apply-flag` | `kiorly.provider_applicant_portal` |
| CSP `connect-src` | `'self' https://api.test.kiorly.com` |

JSON: [`evidence/v4-p0-idp-01/business-test-html-endpoints.json`](evidence/v4-p0-idp-01/business-test-html-endpoints.json).

Build source: `apps/kiorly-site` takes `KIORLY_PLANS_ENDPOINT` / `KIORLY_LEAD_ENDPOINT` from registry service `kiorly.api` (`apps/kiorly-site/src/registry-env.ts`). Safe remediation = registry/deploy host rename when DNS + CDN exist; leave unset plans endpoint as neutral copy rather than hardcoding a non-existent host.

### Plans payload still correct

Clinic monthly EGP **699 / 1599 / 2999** (Solo / Team / Center) returned identically from:

- `https://api.test.kiorly.com/api/v1/public/plans`
- `https://test.kiorly.com/api/v1/public/plans`

JSON: [`evidence/v4-p0-idp-01/clinic-plans-probe.json`](evidence/v4-p0-idp-01/clinic-plans-probe.json).

`https://api.test.kiorly.com/...` → DNS fail. Do not switch the site build to that host until it resolves and is registered.

---

## What this ticket did **not** do

- Did not set `KEYCLOAK_PHONE_OTP_BRIDGE=1`.
- Did not change `defaultOperatingMode` or enable Keycloak providers.
- Did not apply tofu / Huawei / production DNS.
- Did not touch Messaging Hub.
- Did not rewrite business site endpoints to invented hosts.
