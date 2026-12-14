# Regional / Keycloak qualification (isolated env — not live cutover)

Evidence: **BUILT** (packaging + SSRF-guarded probes + synthetic admin adapters). **K01–K20** human MFA cases remain **BLOCKED_FOUNDER** until founder schedules isolated rehearsal.

## Isolated Keycloak (harvest from Account #64 packaging only)

- Image pin: see `identity/keycloak-isolated/` (compose + realm import) — **not** wired to production DNS.
- Service-account client `idp-migration-admin` with `clientSecretRef` (`env:` / `aws-sm:`) only.
- Realm attributes: `kiorly_canonical_sub`, `kiorly_synthetic=true` on synthetic users.

## Isolated Cognito rehearsal

- Official admin path: `@aws-sdk/client-cognito-identity-provider` (`CognitoSdkAdminClient`) using task IAM role — **no** stored admin password.
- Pool must define custom attributes `custom:kiorly_canonical_sub`, `custom:kiorly_synthetic`.

## Outbound safety (CLOSE-011)

All discovery/connectivity and Keycloak Admin HTTP (without test `fetchImpl`) uses `safeFetch` / SSRF policy in `@kiorly/idp-provider`.

## What this does **not** claim

- Live regional cutover, production issuer flip, or real-user migration
- Forced Keycloak-only mode in `pilot` / `prod` / `production` (refused by control-plane gates)
- K01–K20 checklist completion without founder-led human enrollment evidence