# Passport structured workforce assignments (FINAL-GAP-04 / CLOSE-008)

Evidence: **BUILT** / **FIXTURE_TESTED** in `apps/dev-idp` (unit + harness). Cognito remains default. **No** Keycloak cutover. **No** AI.

## Authority

| Layer | Role |
|---|---|
| **Passport `workforce_role_assignments`** | System of record for structured Kiorly workforce seats |
| **JWT `kx_role_assignments`** | Derived from ACTIVE Passport rows at token mint (after MFA gate) |
| **Marketplace `ControlCenterSeatAssignment`** | Durable **projection** under a Passport-executed MAPR — **not** an authorization authority |

Flat `accounts.roles` remain a compatibility summary. Structured seats are **not** re-derived from flat roles on every authz decision: catalog proposals may bootstrap the SoR once; thereafter tokens and projections read durable rows.

## Row fields (Passport SoR)

Assignment identity (`WAS-…`), role, permission refs, product scope, countries, verticals, organizations, tenants, facilities, branches, resources, effective from/until, approval ref (MAPR), assignment version, status (`ACTIVE` / `SUPERSEDED` / `REVOKED` / …), revocation audit, granted-by, source, policy version.

## APIs

| Route | Notes |
|---|---|
| `GET /api/ops/workforce-assignments?passportSub=` | List ACTIVE Passport seats (`authority: PASSPORT`, `projection: false`) |
| `POST /api/ops/workforce-assignments/reconcile` | Fail closed if Passport unavailable or projection expands / is ahead of Passport |
| `GET /api/ops/control-center-migration/approvals/:id` | After execution includes `structuredAssignments` + `structuredAssignmentsDigest` |

All ops routes require platform owner / break-glass + fresh MFA StepUp.

## Lifecycle writers

- MAPR apply → replace ACTIVE structured rows for each mapping subject; store digest on the approval
- Seat reassign / offboard → materialise or revoke structured rows with the flat role change
- Token mint → `WorkforceAssignments.ensureMaterialised` then claim emission

## Downstream projection rules

Marketplace must:

1. Prefer Passport-returned `structuredAssignments` when projecting (never invent authority locally)
2. Never authorize security-sensitive actions from projection rows alone
3. Fail closed when Passport sync is unavailable or projection expands beyond Passport (`reconcileProjectionAgainstPassport`)

## Tests

`apps/dev-idp/test/workforce-assignments.test.ts` — pure reconcile / digest / claims + harness mint / list / reconcile fail-closed.
