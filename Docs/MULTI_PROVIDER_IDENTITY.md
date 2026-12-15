# Multi-provider identity (Wave 1) — Cognito + Keycloak

Evidence labels: **BUILT** (contracts + unit tests in `@kiorly/idp-provider`). **Not** a live cutover. **No** AWS/Huawei apply. **No** real-user migration.

## Founder decision (supersedes Keycloak-only cutover)

- Officially support **both** AWS Cognito and self-hosted Keycloak.
- **No forced migration.** Cognito remains working until a separately approved migration.
- **Kiorly Passport** stays the branded identity product and governance layer.
- Canonical Kiorly identities stay **independent** of provider subject IDs.
- Account PR #64 (Keycloak-as-default cutover) must **not** be force-merged; useful packaging may be harvested later without adopting global cutover.

## Package pointer

| Concern | Location |
|---|---|
| Provider contracts + adapters | `packages/idp-provider/` (`CognitoAdapter`, `KeycloakAdapter`) |
| Capability matrix | `packages/idp-provider/src/capabilities.ts` + tests |
| Operating modes (IDP-04) | `packages/idp-provider/src/modes.ts` |
| Config model (IDP-03) | `packages/idp-provider/src/config.ts` + `config/idp.json` → `multiProvider` |
| Canonical mapping (IDP-02) | `packages/idp-provider/src/identity-mapping.ts` + Passport `provider_identity_bindings` |
| Permissions (IDP-06) | `packages/idp-provider/src/permissions.ts` |
| Migration engine (IDP-08) | `packages/idp-provider/src/migration/` — see [IDP_MIGRATION_ENGINE.md](IDP_MIGRATION_ENGINE.md) |
| Durable persistence (FINAL-002..010) | `packages/idp-provider/src/persistence/` + `apps/dev-idp/prisma/` |
| Isolated Admin APIs (synthetic) | `packages/idp-provider/src/adapters/admin/` |
| Control-plane S2S API | `apps/dev-idp/src/idp-control-plane.ts` — [IDP_CONTROL_PLANE_API.md](IDP_CONTROL_PLANE_API.md) |
| Coexistence token verification | `packages/idp-provider/src/token-verification.ts` + `verifyCoexistenceToken` / `buildCoexistenceVerifier` in `coexistence-verifier-factory.ts` |
| Effective config precedence (FINAL-SEC-02) | `packages/idp-provider/src/effective-config.ts` — bootstrap → env → market → region → population → client → approved durable revision → emergency (narrow-only). Cache invalidation on activate/mode change. Fail closed. |
| Live Passport bearer wiring (FINAL-GAP-02 / CLOSE-013 / FINAL-SEC-02/03 / FINAL-R9-01) | `apps/dev-idp/src/coexistence-auth.ts` + `authenticate()` in `apps/dev-idp/src/api.ts` + `session-revocation.ts` — **BUILT** / **FIXTURE_TESTED** / **INTEGRATION_TESTED** (harness); Cognito default; Keycloak cutover still OFF; durable ACTIVE revisions govern runtime; wired `SessionRevocationLookup.assertActive`; no synthesized provider session ids |
| Keycloak phone OTP (FINAL-SEC-04 / R9-04 authoritative) | Passport-mediated: `KeycloakPhoneOtpEngine` + `KeycloakPhoneOtpCompletion` + durable store + `PassportPhoneOtpSpiClient` + bridge `/complete` (SoR-resolved subjects; no client ownership proof) + isolated E2E journey — **BUILT** / **FIXTURE_TESTED** / **LOCAL_ISOLATED_RUN**; **not** hosted K04 PASS; Java stubs are NOT runtime auth; bridge OFF by default; synthetic delivery; Cognito default; live messaging + prod KC infra **BLOCKED_FOUNDER** |
| Admin lockout prevention / recovery (FINAL-GAP-07 / FINAL-SEC-01 / R9-02 / R9-03 / R10-21 / IDP-10 / IDP-L / CLOSE-014) | `packages/idp-provider/src/recovery/` + control-plane recovery routes — **BUILT** / **FIXTURE_TESTED**; strict synthetic isolation; binding-valid drill evidence; **actual non-destructive readiness probes** (not config-shaped kid/issuer/row-count checks); infra attestation (no client trust booleans). FA-12 production principal seating **BLOCKED_FOUNDER**. See [IDP_ADMIN_RECOVERY.md](IDP_ADMIN_RECOVERY.md). Cognito default; cutover OFF; no live real-user migration |
| Regional / Keycloak qualification (docs) | [IDP_REGIONAL_QUALIFICATION.md](IDP_REGIONAL_QUALIFICATION.md) |

## Operating modes

`COGNITO_ONLY` (default) · `KEYCLOAK_ONLY` · `COEXISTENCE` · `MIGRATION_IN_PROGRESS` · `ROLLBACK_IN_PROGRESS`

- Default keeps **Cognito continuation**.
- Invalid jumps (e.g. `COGNITO_ONLY` → `KEYCLOAK_ONLY`) are **rejected**.
- **No silent failover** on auth failure in any mode.

## Effective configuration precedence (FINAL-SEC-02)

Authentication runtime resolves config in this order (later overrides earlier; **emergency may only narrow**):

1. **bootstrap** — static `config/idp.json` / `MultiProviderIdpConfig`
2. **env** — environment scope (`local` / `test` / …)
3. **market** — market scope when set
4. **region** — optional region filter
5. **population** — consumer / workforce / privileged
6. **client** — optional client-scoped audience narrowing
7. **approved durable revision** — Passport DB `idp_provider_configs` in `ACTIVE` / `PAUSED` (governs issuer, audiences, client binding, enablement for that provider)
8. **emergency restrictions** — break-glass / pause / allow-list intersection only

Static bootstrap may fill gaps when no ACTIVE revision exists. It must **not** silently override an approved effective revision. Validation failure **fails closed** (no less-restrictive fallback). `EffectiveConfigCache` is generation-keyed and invalidated on config activation and mode transitions.

## Token validation + session bounds (FINAL-SEC-03 / FINAL-R9-01)

- Cognito and Keycloak claim semantics are enforced **separately** (`token_use` vs `typ` / `azp`).
- Resource **audience** (`aud`) and OAuth **client** (`client_id` / `azp`) are **not interchangeable**.
- ID tokens cannot be used as access tokens.
- Access tokens are bound by short-lived `iat` max age; missing `sid` is **not** synthesized as proof of an active provider session.
- External role/admin claims are stripped / rejected for elevation markers and must not authorize Kiorly admin — Passport + domain SoR only.
- Live bearer path wires `SessionRevocationLookup.assertActive` (`apps/dev-idp/src/session-revocation.ts`): jti/sid/subject/issuer+subject denylist (`idp_coexistence_revocations`), account tombstone/suspension, durable lifecycle suspend, workforce assignment-version / revoked-assignment checks. Privileged MFA / fresh step-up remains the existing Passport `stepUpChallenge` model (acr/amr/auth_time) — external tokens without a fresh step-up cannot satisfy ops routes.

### Revocation latency / max exposure window (documented, not fabricated)

| Path | When access stops | Bound |
|---|---|---|
| Passport-issued bearer (local session/grant) | On next request after session/grant destroy | Immediate at Passport API |
| Binding inactive / identity inactive | On next `verifyCoexistenceToken` | Immediate (registry read) |
| Account deleted / seat offboard / subject denylist / jti·sid denylist | On next coexistence verify after Passport writes `idp_coexistence_revocations` (and related SoR rows) | Immediate at Passport API once recorded |
| Lifecycle `suspend` | On next coexistence verify via `assertActive` | Immediate at Passport API |
| Assignment revoked / version bumped | On next verify when token carries `kx_assignment_version` / `kx_role_assignments` | Immediate at Passport API |
| External access token with **no** Passport denylist hit and **no** sid introspection | Until `exp` **or** coexistence max age, whichever first | `config/idp.json` `tokenLifetimes.accessTokenSeconds` = **900 s** for Passport-minted tokens; coexistence verifier `KX_COEXISTENCE_MAX_ACCESS_AGE` default **3600 s** (overridable). Cognito `AdminUserGlobalSignOut` invalidates refresh tokens; Cognito access JWTs can remain cryptographically valid until expiry — Passport denylist + max-age are the compensating bound (capability matrix: Cognito `session_revocation` = compensating). |
| Keycloak native session revoke | Provider-native when cutover enabled; Passport denylist still authoritative for Passport API | Cutover remains **OFF**; not claimed live |

**Max exposure for an external coexistence access token that Passport has not yet denylisted:** ≤ `min(token.exp − now, KX_COEXISTENCE_MAX_ACCESS_AGE)` (default ceiling **3600 s**). After Passport records a denylist / suspend / binding revoke / assignment revoke, exposure at the Passport API is **next-request** (no added cache TTL on `assertActive`).

## Capability matrix (honest)

Cognito is **native** for phone OTP custom auth; **unsupported** for native OIDC back-channel logout (Passport compensates via `@kiorly/backchannel`).

Keycloak is **native** for sessions / back-channel logout; **compensating** for phone OTP via Passport-mediated `KeycloakPhoneOtpEngine` + TypeScript SPI client (FINAL-SEC-04 authoritative) — not native Keycloak OTP; Java stubs do not provide runtime auth. Synthetic delivery default; Cognito remains operating default.

Do not cite either column as full parity.

## Rollback notes

1. Stay on / return to `COGNITO_ONLY` or `COEXISTENCE` via allowed transitions only.
2. `ROLLBACK_IN_PROGRESS` keeps Cognito primary; drain Keycloak cohorts explicitly via IDP-08 job + IDP-11 rollback snapshots (planning only; no live cutover claim).
3. Never delete Cognito user pools as part of an incomplete migration.
4. Trusted issuer allow-lists must be narrowed carefully so already-issued Cognito tokens keep validating during rollback.

## What Wave 1 + IDP-08 do **not** deliver

- **IDP-05** full Marketplace Control Center wiring (Passport APIs are BUILT; Marketplace must consume them — see IDP_CONTROL_PLANE_API.md).
- Live migration of real users, production IdP activation, or transparent password/MFA transfer (**BLOCKED_FOUNDER** / not claimed).
- **K01–K20** Keycloak acceptance cases from packaging work — remain NOT RUN / BLOCKED until a non-cutover Keycloak track is approved separately.
- Live DNS, tofu apply, or production issuer changes.

## Tests

```bash
npm run typecheck
npx vitest run packages/idp-provider
npx vitest run apps/dev-idp/test/coexistence-token-auth.test.ts
npx vitest run apps/dev-idp/test/coexistence-session-revocation.test.ts
```

Evidence: **BUILT** / **FIXTURE_TESTED** for FINAL-SEC-02 and FINAL-SEC-03 unit suites; **INTEGRATION_TESTED** harness for FINAL-R9-01 (stale token, revoked assignment, suspended account/lifecycle, revoked binding, jti denylist, external admin claims). Cognito remains default; Keycloak cutover OFF; no live real-user migration.
