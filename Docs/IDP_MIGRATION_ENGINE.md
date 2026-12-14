# IDP-08 — Bidirectional migration engine (Cognito ↔ Keycloak)

Evidence labels:

| Claim | Label |
|---|---|
| Compatibility matrix, dry-run, eligibility, conflicts, batch/checkpoint/idempotency/resume, audit, re-enroll workflow, rollback planning hooks | **FIXTURE_TESTED** (`packages/idp-provider/test/migration-engine.test.ts`) |
| Passport DB persistence for registry / lifecycle / migration jobs | **FIXTURE_TESTED** (`packages/idp-provider/test/persistence-durable.test.ts`) |
| Isolated-env Cognito/Keycloak Admin API paths for synthetic identities | **FIXTURE_TESTED** (`packages/idp-provider/test/isolated-admin.test.ts`) |
| Live provider cutover / real-user migration / production IdP activation | **BLOCKED_FOUNDER** |
| Transparent password or MFA-secret migration | **Not claimed** (explicitly refused by matrix) |
| Control Center migration job console APIs (list/get/resume/retry/reconcile/evidence) | **FIXTURE_TESTED** (`apps/dev-idp/test/idp-control-plane.test.ts`, FINAL-GAP-09) |

## Founder constraints

- Support **both** Cognito and Keycloak; **no forced cutover**. Default remains Cognito continuation (`COGNITO_ONLY`).
- Do **not** merge Account #64 as mandatory Keycloak cutover (harvest Admin/realm packaging only).
- Preserve trusted **MAPR** MigrationApproval (Account #59) for Control Center role migration — this engine does not rebuild it.
- Preserve evidence-gated identity verification (Account #66).
- Synthetic accounts only; engine refuses `isRealUser` (**BLOCKED_FOUNDER**).
- No secrets in git; no plaintext passwords; no hash/MFA export assumptions; Admin tokens are secret refs only.

## Package pointer

| Concern | Location |
|---|---|
| Engine + jobs + audit | `packages/idp-provider/src/migration/` |
| Durable Passport persistence | `packages/idp-provider/src/persistence/` + `apps/dev-idp/prisma/` |
| Lifecycle (activate/suspend/recover) | `packages/idp-provider/src/lifecycle/` |
| Compatibility matrix | `packages/idp-provider/src/migration/compatibility-matrix.ts` |
| Isolated Admin APIs (synthetic) | `packages/idp-provider/src/adapters/admin/` |
| IDP-11 rollback planning hooks | `rollback-hooks.ts` (`liveCutoverClaimed: false`) |
| Config | `config/idp.json` → `multiProvider.persistence` / `isolatedEnvAdminApis` |

## Compatibility matrix (summary)

| Aspect | Transferability |
|---|---|
| Canonical Passport `sub` | **preserved** (never rewritten) |
| External issuer+subject binding | **transferable** (dual-home during migration) |
| Password hash | **not_transferable** (no transparent password migration) |
| TOTP / passkey | **re_enroll_required** (verified ownership + re-enrollment) |
| Phone OTP passwordless | **re_enroll_required** |
| Email / phone / display name | **transferable** metadata only (never auto-link) |
| IdP groups | **not_transferable** |
| Passport roles | **passport_owned** (MAPR / Control Center) |
| Sessions / refresh tokens | **revoke_only** / **not_transferable** |

Both directions (`cognito->keycloak` and `keycloak->cognito`) share these honesty rules.

## Async jobs + durability

`MigrationEngine` runs `MIGJ-*` jobs with batch size, checkpoint cursor, idempotency keys, pause/resume, per-item error isolation, progress %, and append-only audit. Stores are injectable: in-memory for unit tests, Passport Postgres via `createPassportIdpPersistence` for durable rehearsal.

Optional `targetAdminClient` (isolated env only) provisions synthetic subjects through Cognito `AdminCreateUser` / Keycloak Admin REST shapes — never with password/MFA material.

Optional `maprApprovalId` (`MAPR-<ulid>`) links a job to an existing trusted role-migration approval without replacing MAPR.

## Tests

```bash
npx vitest run packages/idp-provider
```
