# Docs index (kiorex-account)

Start with the [README](../README.md), then pick a document.

| Document | What it covers |
|---|---|
| [IDENTITY.md](IDENTITY.md) | Dev IdP contract, clients, tokens, session API, guardian, linking, orgs, step-up, federation, SCIM, Passport UI |
| [IDENTITY_VERIFY.md](IDENTITY_VERIFY.md) | V5 P0 identity verification: required-case manifest, evidence, placement, retired Kiorex aliases |
| [CLIENT_COVERAGE.md](CLIENT_COVERAGE.md) | Generated OIDC client × environment inventory (not verify evidence) |
| [IDENTITY.md](IDENTITY.md) | KX-04 requirement trace (KA-01 to KA-14) with tests and prod path |
| [IDP_SCORECARD.md](IDP_SCORECARD.md) | Managed IdP comparison; historical scores (see MULTI_PROVIDER_IDENTITY for current dual-support decision) |
| [MULTI_PROVIDER_IDENTITY.md](MULTI_PROVIDER_IDENTITY.md) | Wave 1 Cognito+Keycloak abstraction: modes, capability matrix, FINAL-R9-01 session revocation latency, no forced cutover |
| [V4_P0_IDP_01_STATUS.md](V4_P0_IDP_01_STATUS.md) | V4-P0-IDP-01: Cognito default PROVEN, Keycloak cutover OFF, passport.test discovery evidence, Cognito deps, BLOCKED TEST Keycloak rollout; business.test → api.test.kiorex.com brand debt |
| [KEYCLOAK_ADOPTION.md](KEYCLOAK_ADOPTION.md) | Self-hosted Keycloak packaging; FINAL-SEC-04 Passport-mediated phone OTP authoritative path (bridge OFF by default) |
| [IDP_MIGRATION_ENGINE.md](IDP_MIGRATION_ENGINE.md) | IDP-08 bidirectional Cognito↔Keycloak migration engine (synthetic / FIXTURE_TESTED) |
| [IDP_CONTROL_PLANE_API.md](IDP_CONTROL_PLANE_API.md) | Passport `/api/v1/idp/*` S2S control plane (CLOSE-009/010) |
| [ACTIVITY_SIGNAL_API.md](ACTIVITY_SIGNAL_API.md) | R11-04 signed internal Activity API (HMAC capture + batch read; synthetic until FA-18) |
| [WORKFORCE_ASSIGNMENTS.md](WORKFORCE_ASSIGNMENTS.md) | FINAL-GAP-04 / CLOSE-008: Passport SoR for structured workforce seats; marketplace projection is not authz |
| [IDP_ADMIN_RECOVERY.md](IDP_ADMIN_RECOVERY.md) | FINAL-GAP-07 / FINAL-SEC-01 / R9-02/03 / R10-21 / IDP-10 / IDP-L administrative lockout prevention, recovery trust boundary, actual readiness probes |
| [IDP_REGIONAL_QUALIFICATION.md](IDP_REGIONAL_QUALIFICATION.md) | Isolated Keycloak/Cognito qualification packaging (CLOSE-016) |
| [IDENTITY.md](IDENTITY.md) | Optional-by-default two-step verification, the ops console policy (roles, organisation type, organisation, maker-checker), what a real owner sees, Pharmacy and Lab interplay |
| [IDENTITY.md](IDENTITY.md) | SCIM 2.0 provisioning per organisation |
| [TESTING.md](TESTING.md) | Toolchain/dependency versions, breaking changes handled, pinned items, how to verify |
| [PROVIDERS.md](PROVIDERS.md) | SMS / WhatsApp provider contract for OTP and notifications: env, payloads, webhooks, mock inbox and simulators |
| [NEEDS_HUMAN.md](NEEDS_HUMAN.md) | Open decisions (legal wording, vendor, hosting, tokens) |
| [TEST_DATA.md](TEST_DATA.md) | Synthetic QA data (DEV ONLY) |
| [DEPLOY_DEV.md](DEPLOY_DEV.md) | Docker image, health route, public DEV mode, client URI overrides, Kiorly Home dev tier |
| [TRY_SANDBOX.md](TRY_SANDBOX.md) | V4-P1-CONV Business /try/ sandbox tenant depth (LOCALLY_PROVEN) |

Per-folder READMEs: [apps/dev-idp](../apps/dev-idp/README.md) · [apps/passport-ui](../apps/passport-ui/README.md) · [infra](../infra/README.md) · [infra/tofu](../infra/tofu/README.md).

Images used by the README live in [assets/](assets/).
