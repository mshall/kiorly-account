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
| Coexistence token verification | `packages/idp-provider/src/token-verification.ts` (`verifyCoexistenceToken`) — **wired** into Passport live OIDC bearer acceptance (`apps/dev-idp/src/api.ts` → `coexistence-token-auth.ts`). Cognito default / cutover OFF; coexistence not production-activated. |
| Regional / Keycloak qualification (docs) | [IDP_REGIONAL_QUALIFICATION.md](IDP_REGIONAL_QUALIFICATION.md) |

## Operating modes

`COGNITO_ONLY` (default) · `KEYCLOAK_ONLY` · `COEXISTENCE` · `MIGRATION_IN_PROGRESS` · `ROLLBACK_IN_PROGRESS`

- Default keeps **Cognito continuation**.
- Invalid jumps (e.g. `COGNITO_ONLY` → `KEYCLOAK_ONLY`) are **rejected**.
- **No silent failover** on auth failure in any mode.

## Capability matrix (honest)

Cognito is **native** for phone OTP custom auth; **unsupported** for native OIDC back-channel logout (Passport compensates via `@kiorly/backchannel`).

Keycloak is **native** for sessions / back-channel logout; **partial** for phone OTP until a custom authenticator SPI exists.

Do not cite either column as full parity.

## Rollback notes

1. Stay on / return to `COGNITO_ONLY` or `COEXISTENCE` via allowed transitions only.
2. `ROLLBACK_IN_PROGRESS` keeps Cognito primary; drain Keycloak cohorts explicitly via IDP-08 job + IDP-11 rollback snapshots (planning only; no live cutover claim).
3. Never delete Cognito user pools as part of an incomplete migration.
4. Trusted issuer allow-lists must be narrowed carefully so already-issued Cognito tokens keep validating during rollback.

## CLOSE-013 / FINAL-GAP-02 (coexistence verifier in live OIDC)

Evidence: **BUILT / FIXTURE_TESTED** (`packages/idp-provider/test/token-verification.test.ts`, `apps/dev-idp/test/coexistence-token-auth.test.ts`).

- `verifyCoexistenceToken` is the sole crypto + trust gate for Passport API bearer tokens (issuer, audience, client, env, market, population, realm/pool, mode routing, algs, signature, exp, auth_time, MFA acr, assignment version, revocation, canonical binding, workforce status). Failures never fall back to a weaker `jwtVerify`.
- Default operating mode remains **`COGNITO_ONLY`**. Live coexistence / Keycloak cutover are **not** activated by this wiring.
- Residual: external Cognito/Keycloak remote JWKS fetch for non-Passport issuers stays unwired while cutover is OFF (tokens from those issuers are denied by mode/disabled-provider policy). Marketplace docs may still list CLOSE-013 until that repo’s residual table is refreshed.

## What Wave 1 + IDP-08 do **not** deliver

- **IDP-05** full Marketplace Control Center wiring (Passport APIs are BUILT; Marketplace must consume them — see IDP_CONTROL_PLANE_API.md).
- Live migration of real users, production IdP activation, or transparent password/MFA transfer (**BLOCKED_FOUNDER** / not claimed).
- **K01–K20** Keycloak acceptance cases from packaging work — remain NOT RUN / BLOCKED until a non-cutover Keycloak track is approved separately.
- Live DNS, tofu apply, or production issuer changes.
- Live dual-issuer JWKS acceptance under `COEXISTENCE` (engineering gate is wired; founder cutover remains OFF).

## Tests

```bash
npm run typecheck
npx vitest run packages/idp-provider
```
