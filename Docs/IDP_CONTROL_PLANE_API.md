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
| Config lifecycle | `GET …/configs`, `POST …/configs/drafts`, `PATCH …/configs/{id}/draft`, `POST …/validate`, `…/connectivity`, `…/activate` |
| Approvals | `GET|POST …/approvals`, `GET …/approvals/{id}`, `POST …/approvals/{id}/approve` |
| Synthetic migration | `POST …/cohorts/synthetic`, `POST …/migration/jobs`, `POST …/migration/jobs/{id}/preview|execute|rollback` |
| Recovery | `POST …/modes/transition-execute`, `POST …/recovery/break-glass` |

Client bodies must **not** include maker/checker/approval/role fields (`CLIENT_SUPPLIED_TRUST_FIELD`).

Persistence: `createPassportIdpPersistence()` wired at Passport boot (`apps/dev-idp/src/app.ts`).

Real-user migration remains `BLOCKED_FOUNDER`. Cognito continuation preserved; no Account #64 mandatory Keycloak cutover.