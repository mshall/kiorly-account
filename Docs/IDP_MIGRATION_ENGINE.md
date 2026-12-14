# IDP-08 — Bidirectional migration engine (Cognito ↔ Keycloak)

Evidence labels:

| Claim | Label |
|---|---|
| Compatibility matrix, dry-run, eligibility, conflicts, batch/checkpoint/idempotency/resume, audit, re-enroll workflow, rollback planning hooks | **FIXTURE_TESTED** (`packages/idp-provider/test/migration-engine.test.ts`) |
| Live provider cutover / real-user migration / production IdP activation | **BLOCKED_FOUNDER** |
| Transparent password or MFA-secret migration | **Not claimed** (explicitly refused by matrix) |

## Founder constraints

- Support **both** Cognito and Keycloak; **no forced cutover**. Default remains Cognito continuation.
- Do **not** merge Account #64 as mandatory Keycloak cutover.
- Preserve trusted **MAPR** MigrationApproval (Account #59) for Control Center role migration — this engine does not rebuild it.
- Preserve evidence-gated identity verification (Account #66).
- Synthetic accounts only; engine refuses `isRealUser`.
- No secrets in git; no plaintext passwords; no hash/MFA export assumptions.

## Package pointer

| Concern | Location |
|---|---|
| Engine + jobs + audit | `packages/idp-provider/src/migration/` |
| Compatibility matrix | `packages/idp-provider/src/migration/compatibility-matrix.ts` |
| Eligibility / conflicts | `eligibility.ts`, `conflicts.ts` |
| Re-enrollment | `reenroll.ts` |
| IDP-11 rollback planning hooks | `rollback-hooks.ts` (records previous mode / config schema / trusted issuers; `liveCutoverClaimed: false`) |
| Provider abstraction (IDP-01..04/06) | rest of `@kiorly/idp-provider` (from Account #67) |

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

## Async jobs

`MigrationEngine` scaffolds `MIGJ-*` jobs with batch size, checkpoint cursor, idempotency keys, pause/resume, per-item error isolation, progress %, and an append-only audit log. It does **not** call live Cognito or Keycloak Admin APIs against real users.

Optional `maprApprovalId` (`MAPR-<ulid>`) links a job to an existing trusted role-migration approval without replacing MAPR.

## Tests

```bash
npx vitest run packages/idp-provider
```
