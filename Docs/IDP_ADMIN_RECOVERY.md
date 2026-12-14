# FINAL-GAP-07 / IDP-10 / IDP-L — Administrative lockout prevention

Evidence: **BUILT** / **FIXTURE_TESTED** (`packages/idp-provider/test/admin-recovery.test.ts`).  
**Not** production IdP cutover. **Not** live real-user migration. Cognito remains default; Keycloak cutover **OFF**. No AI.

## Intent

Operators must not lock themselves out of IdP administration when changing providers or modes. Before an approved transition, recovery readiness is proven. After a failed synthetic transition in an isolated environment, approved recovery principals can restore a Cognito-primary safe mode.

## Recovery principals (not a permanent backdoor)

- Listed under `config/idp.json` → `multiProvider.adminRecovery.principals`.
- Each principal has **independent strong auth**: `hardware_webauthn` and/or `infra_console_session` (TOTP alone is refused).
- Grants are approval-bound (`IDPAPR-*` / `MAPR-*` / `RECAPR-*`) and may expire.
- `outOfBandBoundary.kind = authorized_infrastructure_management` — OpenTofu state, cloud console break-glass seats already in HOLDERS, Passport DB restore. **No standing IdP master credential.**

## Preflight checks (mandatory before mode transition execute)

| Check | Meaning |
|---|---|
| `recovery_principals_accessible` | ≥ `minLivePrincipals` non-expired live principals |
| `authenticators_usable` | IdP-independent authenticators declared |
| `authority_valid` | steward/platform_owner roles + approval refs |
| `recovery_drill_fresh` | successful drill within `maxDrillAgeDays` (when leaving Cognito-only) |
| `previous_config_recoverable` | prior config revision/digest restorable |
| `identity_mappings_intact` | canonical bindings dual-home/rollback ready |
| `signing_keys_and_clients` | JWKS / client registry snapshot ready |
| `session_invalidation_ready` | revoke / back-channel path ready |
| `rollback_feasible` | allowed mode edge + IDP-11 planning feasible |

`POST /api/v1/idp/modes/transition-execute` **refuses** with `RECOVERY_PREFLIGHT_FAILED` when any check fails.

## Control-plane API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/idp/recovery/config` | Non-secret recovery config summary |
| POST | `/api/v1/idp/recovery/validate` | Validate recovery configuration |
| POST | `/api/v1/idp/recovery/preflight` | Run preflight for a planned transition |
| POST | `/api/v1/idp/recovery/drill` | Isolated recovery drill (local/test only) |
| POST | `/api/v1/idp/recovery/execute` | Administrative recovery after failed synthetic transition |
| POST | `/api/v1/idp/recovery/break-glass` | Break-glass rollback (recovery principal + independent auth) |

Permission: `identity.provider.recovery` (steward / platform_owner path; Marketplace/Business supers do **not** auto-get it).

## Isolated failed-transition drill (IDP-L)

1. Run `POST …/recovery/drill` in local/test (`KX_IDP_ISOLATED_ENV=1` or deployment env local/test/dev).
2. Simulate a failed synthetic migration (mode `MIGRATION_IN_PROGRESS`).
3. `POST …/recovery/execute` with `assertedAuthenticator=infra_console_session|hardware_webauthn` → `ROLLBACK_IN_PROGRESS`.
4. Second recovery / mode transition → `COGNITO_ONLY`.
5. Audit: `idp.recovery.drill`, `idp.recovery.administrative`, `idp.recovery.break_glass`, `idp.recovery.preflight(_blocked)`.

Package fixture: `simulateFailedTransitionAndRecover()` in `@kiorly/idp-provider`.

## What this does **not** claim

- Live Cognito↔Keycloak cutover or production MFA UAT (**BLOCKED_FOUNDER** / HIST-IDP-10).
- A permanent IdP master password or standing break-glass secret.
- Real-user migration (gate remains `BLOCKED_FOUNDER`).

## Package pointer

| Concern | Location |
|---|---|
| Types / policy | `packages/idp-provider/src/recovery/` |
| Config | `config/idp.json` → `multiProvider.adminRecovery` |
| Control plane | `apps/dev-idp/src/idp-control-plane.ts` + `idp-routes.ts` |
| Tests | `packages/idp-provider/test/admin-recovery.test.ts` |
