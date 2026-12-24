# Self-hosted Keycloak for Kiorly Passport (13 Dec 2026)

Evidence labels only. A compose file or a passing unit test is not a running hosted issuer.

## Cutover gate (founder 14 Dec 2026)

Keycloak packaging may land on `main`, but **live migration / switching to Keycloak is DISABLED by default**.
`config/idp.json` keeps `multiProvider.defaultOperatingMode = COGNITO_ONLY` and `identityProvider.defaultForNewInstalls = cognito`.
An admin (or an explicit founder instruction to an agent) must enable Keycloak operating mode / cutover before traffic moves.

## Placement (binding)

| Environment | Market | Target | Apply |
|---|---|---|---|
| local | any | workstation compose / existing `:4400` dev-idp | never hosted |
| hosted TEST | any fixture (EG/AE/SA) | AWS `990597228737` `eu-central-1` | identity CLI `deploy --env test` after authorized role |
| production | EG | Huawei `af-north-1` | gated `promote --approval-ref`; `enabled: false` |
| production | AE | AWS `me-central-1` overlay | disabled; never inherit TEST account |
| production | SA / other | unset | deny |

Registry: `config/placement.json`. Tests: `test/identity-placement.test.ts`. Operators cannot choose placement from a request header.

Cutover OFF by default: Cognito remains the operating default until an admin enables Keycloak. Not superseded yet: Cognito `eu-central-1` as Egypt production identity region; sending new traffic to `account.kiorly.com` / `passport.test.kiorly.com`.

## Hosts (candidates vs live)

| Role | URL | Status |
|---|---|---|
| Local Keycloak consumer issuer | `http://127.0.0.1:8088/realms/kiorly-consumer` | BUILT compose; LOCAL_E2E NOT RUN without Docker |
| Local Passport / historical dev-idp | `http://localhost:4400` | existing; keep until Keycloak local-verify PASSes |
| TEST Passport UI (current registry) | `https://passport.test.kiorly.com` | preserve; do not steal for Keycloak admin |
| TEST Keycloak public origin (candidate) | `https://account.test.kiorly.com` | DNS/ownership UNVERIFIED in this session |
| Egypt production issuer (candidate) | `https://account.eg.kiorly.com/realms/kiorly-consumer` | not live; gated |
| Legacy Cognito issuers | `https://account.staging.kiorly.com`, `https://account.kiorly.com` | retired-brand hostnames; do not send **new** traffic |

Byte-for-byte `iss` must equal discovery `issuer`. Proxies must not rewrite `iss`.

## Pin

Checked 25 Dec 2026 (W245): https://www.keycloak.org/downloads → **26.8.4**. Image digest in `identity/keycloak/PIN.json`. PostgreSQL 18 in the local dev compose (W226; RDS offers up to 18.7, TEST and production follow the upgrade runbook). Start mode in shared env: `start`, never `start-dev`.

## Commands

From `kiorly-account` root (no implicit cloud defaults):

```
npm run identity -- doctor
npm run identity -- local-up
npm run identity -- local-verify
npm run identity -- local-down
npm run identity -- plan --env test --market EG
npm run identity -- deploy --env test --market EG
npm run identity -- verify --env test --market EG
npm run identity -- migration-rehearsal --env test --market EG --synthetic
npm run identity -- plan --env production --market EG
npm run identity -- promote --env production --market EG --release sha256:<digest> --approval-ref <founder-ref>
npm run identity -- rollback --env test --market EG --release sha256:<digest>
```

`promote` without `--env/--market/--release/--approval-ref` exits 3. Egypt production cannot roll back onto AWS.

## AWS TEST overlay

`identity/overlays/aws-test/` — reuse existing kx-test account/region. Do not create a new paid cluster in this engagement. Deploy is **BLOCKED** until an authorized TEST role is present. Rollback restores the previous TEST identity release without pointing `test.kiorly.com` at Huawei.

## Huawei Egypt packaging

`identity/overlays/huawei-eg/` — plan only. Offline validate. Never create a Huawei TEST site. Never apply from this prompt.

## Cognito

Kept: tofu identity module, OTP Lambda triggers, seed scripts, MFA privileged pool runbooks. **Do not delete pools.** New Egypt installs must authenticate without Cognito, Lambda, or AWS IAM for sign-in (K14). TEST may still sit on AWS infrastructure.

## Realms

`kiorly-consumer`, `kiorly-workforce`, `kiorly-privileged`. No realm per facility. Privileged TOTP required; passkeys do not replace it.

## OTP (FINAL-SEC-04 — authoritative: Passport-mediated)

KA-02 numbers unchanged in `config/idp.json`. Delivery: Messaging Hub WhatsApp then SMS when `account.otp_via_hub` is on; Egypt must not take a new AWS messaging dependency.

**Authoritative path (BUILT / FIXTURE_TESTED / LOCAL_ISOLATED_RUN):** Passport-mediated phone OTP — `@kiorly/otp-sender` `KeycloakPhoneOtpEngine` + `KeycloakPhoneOtpCompletion` + TypeScript `PassportPhoneOtpSpiClient` + Passport bridge `/api/v1/idp/keycloak/phone-otp/*` (including `/complete`). Journey: phone → normalize → OTP request → synthetic delivery → verify → ownership → canonical identity (explicit link only) → Keycloak-backed auth assertion → Passport session → product access. Controls: Egypt phone normalization (+20) and international E.164, TTL, single-use, resend cooldown, attempt limits, phone/IP rate limits, lockout, enumeration-safe responses, HMAC session, recovery/ownership proofs, no auto-link by phone, AR/EN errors, audit without OTP values. Synthetic delivery is the default; live messaging stays gated. Bridge is **OFF** unless `KEYCLOAK_PHONE_OTP_BRIDGE=1`. Privileged/workforce realms are refused (MFA not weakened). Cognito remains the default consumer path.

**Not runtime auth:** uncompiled Java Authenticator stubs are removed / not shipped (`javaSpiProvidesRuntimeAuth = false`). A future Keycloak JAR may call the same HTTP contract; it is optional packaging, not the authoritative path before consumer activation.

**K04 / IDP-B:** isolated synthetic runner `scripts/k04-phone-otp-isolated.ts` advances local evidence. **BLOCKED_FOUNDER:** live messaging activation; production Keycloak infra approval. Capability matrix: Keycloak `phone_otp_custom_auth` = **compensating** (not native).
