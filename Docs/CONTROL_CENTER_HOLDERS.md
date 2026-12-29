# Control Center Passport holders (founder-approved 12 Dec 2026)

**Evidence:** founder named emails in chat; applied to Passport `config/seed-users.json` + `config/idp.json` allow-list + staging `test_phone_numbers`.  
**Sign-in:** phone OTP; **MFA mandatory** for every seat role (`mfaPolicy.requiredForRoles`).  
**Environments (13 Dec 2026, evidence labels):**  
- **Local:** APPLIED (`npm run db:seed:demo` — roles + work emails; MFA enrol on first login).  
- **kx-test Passport** (`passport.test.kiorly.com`; `passport.test.kiorly.com` is retired — no new users; the dev-idp container image): tip **`87627625`** (#54 ← #53) **DEPLOYED_TEST** (Deploy `49061022400`) — MFA gate at mint + offboarding live on the image. Runbook below.  
- **Staging Cognito** (`kiorly-passport-staging` prefix domain): UNVERIFIED — needs AWS credentials; runbook below.  
- **Pilot / prod Cognito:** UNVERIFIED — `--update-existing-only` with a holders file, dry-run first; runbook below.  
Control Center shell is **ENABLED** for test/pilot/prod (`CONTROL_CENTER_ENABLED=true` default + deploy env).

## MFA (founder: verified)

- MFA is **required** for all Control Center seat roles (not optional).
- **First login:** the person may complete phone OTP, then **must enrol** TOTP (authenticator). Enrolment is **not skippable** when the role is in `requiredForRoles`.
- Seed holders intentionally have **no** pre-seeded TOTP secret so the first-login enrol path is what operators see (local + Cognito). Legacy e2e `+201000000099` still has a local TOTP seed for fixtures.
- After enrolment, every later sign-in and privileged step-up needs the authenticator code.
- **Server-side gate at token mint (dev-idp / kx-test, 13 Dec 2026):** an access or refresh token minted for a session whose `acr` is not
  `urn:kiorly:acr:mfa` carries **no** `mfaPolicy.requiredForRoles` role in `kx_roles` (falls back to `patient` when nothing is left) and has
  `kx_mfa_required: true`. This covers a role added *after* a basic sign-in (seat reassign, role grant, SCIM, DB edit): the next refresh
  cannot carry it; the person signs in again and passes TOTP. Products should treat `kx_mfa_required` as "send the user back to Passport".
- **Step-up:** privileged actions (`/api/ops/*` seat routes, Marketplace `@StepUp()` routes such as JIT approve/activate/revoke) also need
  `acr = urn:kiorly:acr:mfa` with a fresh `auth_time` (`stepUp.maxAgeSeconds` in `config/idp.json`). Request it with
  `acr_values=urn:kiorly:acr:mfa&max_age=<seconds>`; Passport re-asks the authenticator code. A stale or non-MFA token gets
  `step_up_required`.
- **Cognito caveat:** the main Cognito pool runs `mfa_configuration = OPTIONAL` and its pre-token Lambda emits no `acr`, so Cognito tokens
  from the main pool **fail** step-up (fail closed). The MFA path for staff on Cognito is the privileged pool
  (`infra/tofu/modules/aws/identity-privileged`, `mfa_configuration = ON`), which is behind `privileged_pool_enabled` (default `false`).

## Structured workforce assignments (FINAL-GAP-04 / CLOSE-008)

Passport owns durable structured seats in `workforce_role_assignments` (see [WORKFORCE_ASSIGNMENTS.md](WORKFORCE_ASSIGNMENTS.md)). Token claim `kx_role_assignments` is minted from that SoR after MFA gating — not from a live flat-role Cartesian. Marketplace durable seat rows remain a MAPR-gated **projection** only.

## Per-seat countries / `kx_role_assignments` (R-06)

- Each catalog seat may carry optional `countries` (ISO). **Fixtures default to EG only.**
- Governance seat (`shall@kiorly.com`) uses `['*']` so Marketplace may expand to deployment-supported markets — that is **not** an invented SA/AE seat assignment.
- Local / kx-test Passport (dev-idp) materialises catalog-shaped rows into the SoR (EG-only department seats; governance `['*']`), then mints optional access-token claim `kx_role_assignments` from ACTIVE durable rows (atomic role × product × countries × vertical `*`; includes assignment version + permission refs).
- Marketplace prefers that claim over flat `kx_roles` for country ABAC. **Cognito pre-token emission / Cognito-apply is NOT part of this change** (founder AWS).

## Seats are transferable (founder: verified)

Work emails (`admin.*@kiorly.com`) are **job seats**, not permanently tied to one human.

When someone leaves:

1. Passport: `POST /api/ops/control-center-seats/reassign` `{ seatEmail, phone|sub, note }` as `platform_owner` / `super_admin` with fresh MFA.  
   - Strips seat roles from the previous holder, clears their TOTP, ends sessions.  
   - Grants seat roles (+ seat e-mail) to the replacement.  
   - Replacement enrols MFA on first sign-in if not already enrolled.
   - The previous holder also loses the seat work e-mail.
2. Marketplace directory (optional mirror): `POST /api/v1/admin/internal/staff/:id/reassign` keeps the same `workEmail`, updates `displayName` / `passportSub`.

`GET /api/ops/control-center-seats` lists the catalog and current holders.

### Legacy role migration apply (R-17)

Marketplace dry-run: `GET /api/v1/admin/internal/control-center/migration-preview` (no Passport writes).

Passport apply (SoR) needs a **trusted server-side approval record** (CC-SUP-001, 13 Dec 2026). A SHA-256 digest only binds payload integrity: anyone who can submit mappings can recompute it, so **a digest or `FOUNDER-<digest>` ref on its own authorises nothing** (`TRUSTED_APPROVAL_REQUIRED`). Every route below is under `/api/ops/control-center-migration`, needs **`platform_owner`** (or legacy `super_admin`) with **fresh MFA StepUp**, and refuses `ops_admin`-only.

| Step | Route | Rule |
|---|---|---|
| Request (maker) | `POST /approvals` `{ mappings[], migrationRequestId?, note? }` | Mappings must match the dry-run proposal (`super_admin` → `platform_owner` only, no product supers, no no-op or duplicate rows, ≤ 200). Every target's **current** roles must equal `fromRoles`. Stores a `migration_approvals` row: approval id `MAPR-<ulid>`, request id, requester, exact target accounts, original + proposed assignments, permission diffs, full canonical SHA-256 digest, environment, identity realm (`passport:<issuer>`), policy version `cc-mig-approval-v1`, created / expires (24 h), status `pending`. |
| Approve (checker) | `POST /approvals/:id/approve` `{ mappingsDigest, note? }` | A **different** account holding **`platform_owner`** itself (legacy `super_admin` alone cannot approve). Re-submits the full 64-hex digest it reviewed. Self-approval is refused in code and by a table CHECK. Must be in the same environment and realm, before expiry. |
| Revoke | `POST /approvals/:id/revoke` `{ reason }` | Pending or approved, not yet executed. |
| Read | `GET /approvals`, `GET /approvals/:id` | Includes policy and this Passport's environment/realm. |
| Apply | `POST /apply` `{ approvalId, mappingsDigest, mappings[] }` | Loads the record under a row lock and refuses: unknown or caller-made ids (`APPROVAL_UNKNOWN`), mappings or a recomputed digest that differ from the record (`MAPPINGS_NOT_APPROVED` / `APPROVAL_DIGEST_MISMATCH`), other environment / realm / policy (`APPROVAL_ENVIRONMENT_MISMATCH` / `APPROVAL_REALM_MISMATCH` / `APPROVAL_POLICY_STALE`), expired, revoked, pending, an approver who is not (or no longer) a `platform_owner` (`APPROVER_UNAUTHORIZED`), replay (`APPROVAL_CONSUMED`), current roles that drifted from the approved `fromRoles` (`CURRENT_ASSIGNMENTS_CHANGED`), and a stored row that no longer re-validates (`APPROVAL_RECORD_INTEGRITY`). Writes exactly the approved `toRoles`, consumes the record with a conditional update in the same transaction (a concurrent second call gets `APPROVAL_CONSUMED`), then revokes sessions. |

**Founder path:** in `pilot` / `prod` / `production` the approver **and** the executor must be listed in `KX_MIGRATION_FOUNDER_APPROVER_SUBS` (empty by default, so nothing executes there without the founder). The dev IdP still refuses to start in production. **Do not** run against live Cognito holders without founder review — kx-test/dev-idp first; no live R-17 execution was done.

Audited (each event's seq is appended to the record's `audit_refs`): `control_center.migration.approval.requested` / `.approved` / `.revoked`, `control_center.migration.applied`, `control_center.migration.apply_batch` (approval id, request id, digest, requester, approver, environment), and `control_center.migration.apply_refused` (code). Storage: additive `CREATE TABLE IF NOT EXISTS migration_approvals` in `apps/dev-idp/src/db.ts` (this repo has no Prisma; the idempotent SQL is its migration path).

**Evidence:** BUILT + FIXTURE_TESTED + LOCAL_E2E_TESTED (`apps/dev-idp/test/control-center-migration.test.ts`: CC-SUP-SEC-001..005, founder environment, concurrent consume, drift, StepUp, over HTTP against Postgres 16). Not DEPLOYED.

### Offboarding without a replacement

`POST /api/ops/control-center-seats/offboard` `{ phone|sub, note }` as `platform_owner` / `super_admin` with fresh MFA (`note` 3–300 chars).
Strips **every** seat role, deletes the person's TOTP, clears the seat work e-mail, revokes all sessions **and** refresh-token grants
(back-channel logout to products). Refuses `cannot_offboard_self`, `not_a_seat_holder` and `last_platform_owner`. Audited as
`control_center.seat.offboarded`. Marketplace side: `POST /api/v1/admin/internal/staff/:id/offboard` also revokes the person's JIT grants and
Marketplace sessions (kiorly-marketplace #139).

## Top roles

| Email | Roles | Seed phone (demo) | Notes |
|---|---|---|---|
| `shall@kiorly.com` | `platform_owner`, `super_admin` (compat) | `+201000009100` | Break-glass + overview of everything |
| `admin.marketplace@kiorly.com` | `marketplace_super_admin` | `+201000009101` | Marketplace top |
| `admin.business@kiorly.com` | `business_super_admin` | `+201000009102` | Kiorly for Business top |
| `admin.ops@kiorly.com` | `ops_admin` | `+201000009103` | Operations |

## Marketplace department (same `admin.<role>@kiorly.com` convention)

| Email | Role | Phone |
|---|---|---|
| `admin.finance@kiorly.com` | `finance` | `+201000009104` |
| `admin.support@kiorly.com` | `support` | `+201000009105` |
| `admin.growth@kiorly.com` | `growth_admin` | `+201000009106` |
| `admin.marketing@kiorly.com` | `marketing` | `+201000009107` |
| `admin.sales@kiorly.com` | `sales` | `+201000009108` |
| `admin.legal@kiorly.com` | `legal` | `+201000009109` |
| `admin.hr@kiorly.com` | `hr` | `+201000009110` |
| `admin.pricing@kiorly.com` | `pricing_publisher` | `+201000009111` |

## Business department (`admin.business.<role>@kiorly.com`)

| Email | Role(s) | Phone |
|---|---|---|
| `admin.business.ops@kiorly.com` | `kiorly_ops` | `+201000009120` |
| `admin.business.admin@kiorly.com` | `kiorly_admin` | `+201000009127` |
| `admin.business.marketing@kiorly.com` | `kiorly_marketing` | `+201000009121` |
| `admin.business.sales@kiorly.com` | `kiorly_sales` | `+201000009122` |
| `admin.business.finance@kiorly.com` | `kiorly_finance` | `+201000009123` |
| `admin.business.legal@kiorly.com` | `kiorly_legal` | `+201000009124` |
| `admin.business.hr@kiorly.com` | `kiorly_hr` | `+201000009125` |
| `admin.business.support@kiorly.com` | `kiorly_support` | `+201000009126` |

## Apply

```bash
# Local Passport DB (APPLIED in agent environments)
cd kiorly-account && npm run db:seed:demo
# restart local IdP so OTP allow-list includes +2010000091xx
```

### kx-test Passport (dev-idp container) — runbook

Nothing to run against Cognito: kx-test Passport is the `kx-test/passport` image (ECR `990597228737.dkr.ecr.eu-central-1.amazonaws.com`),
released by the workspace `kx-test-release.yml` workflow when `main` moves.

1. Merge the account PR to `main` (deploys kx-test unless `[skip ci]`), then smoke
   `curl -fsS https://passport.test.kiorly.com/.well-known/openid-configuration`.
2. Boot inserts any missing seat holder (phone + roles + work e-mail, **no** TOTP). Existing rows are left alone (insert-if-missing).
3. Sign-in code: the fixed code `000000` is **not** accepted for seat numbers (bypass is narrowed to demo patients). Messaging is mocked, so
   the operator reads the code from the Passport container log on the kx-test host, or from `GET /dev/inbox` only if the secret bag
   `/kx/test/passport` sets `KX_DEV_ENDPOINTS=true` (keep it off by default).
4. First sign-in forces TOTP enrolment; check `kx_roles` holds the seat role only after the MFA sign-in (`kx_mfa_required` absent).
5. Moves: use `reassign` / `offboard` above (needs a `platform_owner` with fresh MFA, e.g. `shall@kiorly.com`).

### Staging Cognito — runbook (needs AWS credentials)

```bash
export AWS_PROFILE=<staging-operator>   # account 990597228737 (TEST), eu-central-1
aws cognito-idp list-user-pools --max-results 60 --region eu-central-1   # find <STAGING_POOL_ID> (prefix domain kiorly-passport-staging)
# full demo seed incl. seats (refuses a production-looking pool)
DEMO_SEED_ALLOWED=true KIORLY_ENV=staging npm run passport:apply-cc-holders -- --user-pool-id <STAGING_POOL_ID> --region eu-central-1 --dry-run
DEMO_SEED_ALLOWED=true KIORLY_ENV=staging npm run passport:apply-cc-holders -- --user-pool-id <STAGING_POOL_ID> --region eu-central-1
# or only update existing staging users
KIORLY_ENV=staging npm run passport:apply-cc-holders -- --user-pool-id <STAGING_POOL_ID> --update-existing-only --dry-run
```

### Pilot / prod Cognito — runbook (needs AWS credentials + founder go)

1. The real holder signs in once (creates the Cognito user with their **real** phone).
2. Write a holders file **outside git**, e.g. `~/cc-holders.json`: `{ "admin.support@kiorly.com": "+2010XXXXXXXX", ... }`
   (known seat e-mails, E.164 phones). The synthetic `+2010000091xx` seed numbers are never used here: in a real pool they may belong to strangers.
3. Dry-run (default) and review: `KIORLY_ENV=pilot npm run passport:apply-cc-holders -- --user-pool-id <POOL_ID> --update-existing-only --holders-file ~/cc-holders.json`
4. Apply: same command plus `--apply`. Exit code 3 = some seats missing or skipped (re-run after the person signs in / fix the mix).

`--update-existing-only` never creates users and is additive: `custom:kx_roles` is **merged** (existing roles kept; Marketplace + Business
mix without break-glass is skipped), an existing `name` is never overwritten, an existing different e-mail is kept unless `--force-email`
(then `email_verified=false`), and production never marks an e-mail verified. Without `KIORLY_ENV` the script refuses to run; pilot/prod
refuse anything but `--update-existing-only`. The demo seed refuses production pools.

### Blockers needing AWS / founder

| # | Blocker | Owner |
|---|---|---|
| 1 | AWS credentials for the staging / pilot / prod Cognito accounts (agents have none) | ops |
| 2 | Pool ids unknown in git (`<STAGING_POOL_ID>`, `<POOL_ID>` placeholders) | ops |
| 3 | Main Cognito pool: MFA `OPTIONAL`, no `acr` claim → step-up refuses Cognito tokens; staff MFA needs `privileged_pool_enabled=true` + tofu apply | founder + ops |
| 4 | Real holder phones for the pilot/prod holders file | founder |
