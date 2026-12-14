# IdP control-plane S2S API (Passport)

Evidence: **BUILT** (dev IdP routes + unit/integration tests). **Not** production cutover.

Passport (`apps/dev-idp`) is the **system of record** for:

- Versioned Cognito / Keycloak provider configuration revisions (secret refs only)
- Operating mode per scope (`COGNITO_ONLY` default)
- Trusted maker-checker approvals (`IDPAPR-*`)
- Synthetic cohort migration rehearsal (`IDPCOH-*`, `MIGJ-*` jobs)

Marketplace Control Center must call these APIs with the operator's Passport bearer token (actor derived server-side). Optional service attestation: `X-Kiorly-Idp-Service` + `X-Kiorly-Idp-Service-Key` from `KX_IDP_SERVICE_KEYS` when configured.

Base path: `/api/v1/idp/*`

| Area | Methods |
|---|---|
| Health / summary / capabilities / modes | `GET …/health`, `summary`, `capabilities`, `modes` |
| Provider management (FINAL-GAP-09) | `GET …/provider-management` — active provider/scope, mode, config versions, issuer/client (secret refs), capability differences, MFA policy summary, migration readiness, pending approvals, previous config, recovery |
| Config lifecycle | `GET …/configs`, `POST …/configs/drafts`, `PATCH …/configs/{id}/draft`, `POST …/validate`, `…/connectivity`, `…/activate` |
| Approvals | `GET|POST …/approvals`, `GET …/approvals/{id}`, `POST …/approvals/{id}/approve` |
| Synthetic migration | `POST …/cohorts/synthetic`, `GET|POST …/migration/jobs`, `GET …/migration/jobs/{id}`, `POST …/migration/jobs/{id}/preview|execute|resume|retry|reconcile|rollback`, `GET …/migration/jobs/{id}/history|evidence`, `GET …/migration/readiness` |
| Recovery (FINAL-GAP-07 / FINAL-SEC-01 / R10-21 / IDP-10 / IDP-L) | `POST …/modes/transition-execute` (gated by recovery preflight), `GET …/recovery/config`, `POST …/recovery/validate\|preflight\|probes\|drill\|infra-attest\|execute`, `POST …/recovery/break-glass` — see [IDP_ADMIN_RECOVERY.md](IDP_ADMIN_RECOVERY.md) |

Responses never include passwords, OTP secrets, signing keys, refresh tokens or recovery codes. Real-user migration remains `BLOCKED_FOUNDER`. There is no immediate switch toggle.

Client bodies must **not** include maker/checker/approval/role fields, nor recovery trust claims such as `assertedAuthenticator`, `stepUpFresh`, or readiness booleans (`CLIENT_SUPPLIED_TRUST_FIELD`). See `Docs/IDP_ADMIN_RECOVERY.md` (FINAL-SEC-01).

Persistence: `createPassportIdpPersistence()` wired at Passport boot (`apps/dev-idp/src/app.ts`).

Real-user migration remains `BLOCKED_FOUNDER`. Cognito continuation preserved; no Account #64 mandatory Keycloak cutover.