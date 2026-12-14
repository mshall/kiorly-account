# FINAL-GAP-07 / FINAL-SEC-01 / R9-02 / R9-03 / R10-21 / IDP-10 / IDP-L — Administrative lockout prevention

Evidence: **BUILT** / **FIXTURE_TESTED** (`packages/idp-provider/test/admin-recovery.test.ts`, `admin-recovery-sec01.test.ts`, `recovery-r9-isolation-evidence.test.ts`, `recovery-r10-probes.test.ts`, `apps/dev-idp/test/idp-control-plane.test.ts`).  
**Not** production IdP cutover. **Not** live real-user migration. Cognito remains default; Keycloak cutover **OFF**. No AI. No invented hosted PASS.

## Intent

Operators must not lock themselves out of IdP administration when changing providers or modes. Before an approved transition, recovery readiness is proven. After a failed synthetic transition in an isolated environment, approved recovery principals can restore a Cognito-primary safe mode.

## FINAL-SEC-01 trust boundary (P0)

Client request-body booleans/strings **must not** prove authentication or recovery readiness.

| Client must NOT supply | Server derives / verifies |
|---|---|
| `assertedAuthenticator`, `stepUpFresh`, `infra_console_session` | Access-token `acr` / `amr` / `auth_time`; optional consumed `infraAttestationId`; optional verified `webauthnAssertion` |
| `previousConfigRecoverable`, `identityMappingsIntact`, `signingKeysAndClientsReady`, `sessionInvalidationReady`, `rollbackFeasible` | **R10-21 actual probes** (not config-shaped `kid&&issuer`, clients JSON presence, or row counts alone) — missing/failed probe evidence = fail |
| Optimistic / historical drill timestamp | Durable `idp_recovery_drill_evidence` rows bound to env/market/population/mode/config digest/policy/principal/auth method/transition/timestamp/expiry/audit — invalidated on material security change |

`CLIENT_SUPPLIED_TRUST_FIELD` refuses the fields above. Infra console recovery requires a **server-minted, single-use** attestation (`POST …/recovery/infra-attest` after fresh MFA) — never an arbitrary body string. WebAuthn recovery uses server-issued challenge, expiry, single-use consume, credential ownership, RP ID, origin, signature, UV.

## R9-02 strict synthetic recovery isolation

`local` / `test` / `dev` deployment labels alone are **insufficient**. Synthetic recovery, drills, and infra-attest minting require:

| Control | Requirement |
|---|---|
| `KX_IDP_ISOLATED_ENV=1` | Explicit isolation flag |
| `KX_IDP_SYNTHETIC_DATASET=1` | Synthetic-only population |
| `KX_IDP_ISOLATION_VERIFIED=1` | Required for non-`local` candidate envs |
| Candidate env | `local` \| `test` \| `rehearsal` \| `dev` |
| Forbidden env | `prod` / `production` / `staging` / `pilot` / `aws-test` / `kx-test` / `shared-test` |
| Real accounts | `KX_IDP_ALLOW_REAL_ACCOUNTS` must stay unset |
| Cutover / live migration | Keycloak cutover OFF; real-user migration flags OFF |

Deterministic attestation fallback material (`isolated-recovery-attest:…`) is allowed **only** when isolation evaluates OK. Shared envs refuse it at startup (`assertRecoveryEnvSafeAtStartup`).

## Recovery principals (not a permanent backdoor)

- Listed under `config/idp.json` → `multiProvider.adminRecovery.principals`.
- Each principal has **independent strong auth**: `hardware_webauthn` and/or `infra_console_session` (TOTP alone is refused for administrative recovery).
- Grants are approval-bound (`IDPAPR-*` / `MAPR-*` / `RECAPR-*`) and may expire.
- `outOfBandBoundary.kind = authorized_infrastructure_management` — OpenTofu state, cloud console break-glass seats already in HOLDERS, Passport DB restore. **No standing IdP master credential.**

## R10-21 actual recovery readiness probes

Config-shaped checks such as `jwksReady = Boolean(key?.kid && issuer)` or “clients JSON present” are **insufficient**. Control-plane readiness runs non-destructive probes and binds evidence to configuration revision/digest, policy revision, provider, environment, market, population, scope, recovery principal, transition, timestamp, and expiration.

| Probe | What “pass” requires |
|---|---|
| `previous_provider_availability` | Prior provider revision answers OIDC discovery (not mere SUPERSEDED row existence); Cognito-primary isolated bootstrap may skip |
| `oidc_discovery` | HTTP discovery document; issuer byte-for-byte match; auth/token/jwks endpoints present |
| `trusted_jwks_availability` | JWKS reachable with usable keys (`kid` + `kty`); optional expected kid |
| `signing_key_usability` | Non-destructive sign→verify of a short-lived probe JWT |
| `client_registration_validity` | Real clientId + env redirect URIs (not config blob presence) |
| `authorized_callback_configuration` | Every redirect / post-logout / back-channel URI authorized for the env |
| `canonical_identity_mapping_consistency` | No orphans / duplicate issuer+subject / active-binding→inactive-canonical; empty registry OK only when not dual-home-required |
| `rollback_snapshot_integrity` | Field-level snapshot integrity + rollback plan (`liveCutoverClaimed=false`); not `COUNT(*)` |
| `session_invalidation` | Synthetic revoke path exercised — **isolated/synthetic only**; blocked outside isolation |
| `recovery_principal_access` / `authenticator_readiness` / `workflow_viability` | Fixture grant + independent auth + authority path viable; **FA-12 production seating remains BLOCKED_FOUNDER** |

`POST /api/v1/idp/recovery/probes` returns the bound probe report. Mere record existence is never classified as recovery success. Synthetic bootstrap stays refused in production / shared-test with real accounts.

## Preflight checks (mandatory before mode transition execute)

| Check | Meaning |
|---|---|
| `recovery_principals_accessible` | ≥ `minLivePrincipals` non-expired live principals |
| `authenticators_usable` | IdP-independent authenticators declared |
| `authority_valid` | steward/platform_owner roles + approval refs |
| `recovery_drill_fresh` | successful **durable** drill within `maxDrillAgeDays` (when leaving Cognito-only) |
| `previous_config_recoverable` | prior provider **availability probe** passed or Cognito-primary skip (server-derived) |
| `identity_mappings_intact` | canonical mapping **consistency probe** passed (server-derived) |
| `signing_keys_and_clients` | discovery + JWKS + signing-key usability + clients/callbacks probes passed |
| `session_invalidation_ready` | synthetic session invalidation probe passed (isolated) |
| `rollback_feasible` | scoped rollback snapshot **integrity** probe passed or Cognito-primary skip |

`POST /api/v1/idp/modes/transition-execute` **refuses** with `RECOVERY_PREFLIGHT_FAILED` when any check fails. Concurrent transitions use optimistic `row_version` / mode match (`CONCURRENT_MODE_TRANSITION`).

## Control-plane API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/idp/recovery/config` | Non-secret recovery config summary |
| POST | `/api/v1/idp/recovery/validate` | Validate recovery configuration |
| POST | `/api/v1/idp/recovery/preflight` | Run preflight for a planned transition (probe-backed server readiness) |
| POST | `/api/v1/idp/recovery/probes` | R10-21 actual recovery readiness probes + evidence binding |
| POST | `/api/v1/idp/recovery/drill` | Isolated recovery drill (local/test only); persists durable evidence |
| POST | `/api/v1/idp/recovery/infra-attest` | Mint single-use infra console attestation after fresh MFA (isolated) |
| POST | `/api/v1/idp/recovery/execute` | Administrative recovery after failed synthetic transition |
| POST | `/api/v1/idp/recovery/break-glass` | Break-glass rollback (recovery principal + verified proof) |

Permission: `identity.provider.recovery` (steward / platform_owner path; Marketplace/Business supers do **not** auto-get it).

## Isolated failed-transition drill (IDP-L)

1. Set `KX_IDP_ISOLATED_ENV=1` + `KX_IDP_SYNTHETIC_DATASET=1` (and `KX_IDP_ISOLATION_VERIFIED=1` when not local). Env label alone is not enough.
2. Run `POST …/recovery/drill` — persists binding-valid durable evidence (digest/policy/principal/auth/transition/expiry).
3. Simulate a failed synthetic migration (mode `MIGRATION_IN_PROGRESS`).
4. `POST …/recovery/infra-attest` (fresh MFA) → `infraAttestationId`.
5. `POST …/recovery/execute` with `{ infraAttestationId, failedMode, restoreMode }` → `ROLLBACK_IN_PROGRESS`.
6. Second recovery / mode transition → `COGNITO_ONLY`.
7. Audit: `idp.recovery.drill`, `idp.recovery.infra_attestation_minted`, `idp.recovery.administrative`, `idp.recovery.break_glass`, `idp.recovery.preflight(_blocked)`.

Package fixture: `simulateFailedTransitionAndRecover()` in `@kiorly/idp-provider` (unit-level; HTTP path uses server-derived proofs). Unqualified `config/idp.json` `lastSuccessfulDrillAt` is **not** used as readiness evidence.

## What this does **not** claim

- Live Cognito↔Keycloak cutover or production MFA UAT (**BLOCKED_FOUNDER** / HIST-IDP-10).
- Physical hardware MFA enrollment for every live recovery principal (**BLOCKED_FOUNDER**).
- Real recovery principals seated in production (**BLOCKED_FOUNDER** / **FA-12** seating).
- Physical hardware MFA enrollment proven for every live recovery principal seat (**BLOCKED_FOUNDER** / **FA-12**).
- A permanent IdP master password or standing break-glass secret.
- Real-user migration (gate remains `BLOCKED_FOUNDER`).
- Hosted / production probe PASS invented from fixtures (**forbidden**; evidence labels only).

## Package pointer

| Concern | Location |
|---|---|
| Types / policy | `packages/idp-provider/src/recovery/` |
| Isolation (R9-02) | `packages/idp-provider/src/recovery/isolation.ts` |
| Server evidence / attestations (R9-03) | `packages/idp-provider/src/recovery/evidence.ts`, `drill-store.ts` |
| Actual readiness probes (R10-21) | `packages/idp-provider/src/recovery/probes.ts` |
| Config | `config/idp.json` → `multiProvider.adminRecovery` |
| Control plane | `apps/dev-idp/src/idp-control-plane.ts` + `idp-routes.ts` |
| Tests | `packages/idp-provider/test/admin-recovery*.test.ts`, `recovery-r9-isolation-evidence.test.ts`, `recovery-r10-probes.test.ts`, `apps/dev-idp/test/idp-control-plane.test.ts` |
