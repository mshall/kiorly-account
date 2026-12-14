# Keycloak phone OTP SPI (FINAL-GAP-08)

Evidence: **BUILT** (TypeScript contract + Passport bridge + unit/fixture tests). Java SPI **not compiled** in this drop (`KEYCLOAK_PHONE_OTP_SPI_PACKAGING.javaSpiCompiledInThisDrop = false`). Live OTP against a running Keycloak remains **NOT RUN** (K04).

## Design (Passport-mediated)

```
Keycloak auth flow
  → thin HTTP Authenticator SPI (optional packaging)
    → POST Passport /api/v1/idp/keycloak/phone-otp/{request|resend|verify}
      → @kiorly/otp-sender KeycloakPhoneOtpEngine (KA-02)
        → Synthetic channel (default) | Messaging Hub when account.otp_via_hub + allowLiveMessaging
```

Passport owns: phone normalization (+20 Egypt), challenge TTL, single-use codes, resend cooldown, attempt limits, phone/IP rate limits, abuse lockout, enumeration-safe responses, HMAC session tokens, ownership proofs for explicit canonical linking, AR/EN errors, audit without OTP values.

## Cutover / activation

| Gate | Default |
|---|---|
| `multiProvider.defaultOperatingMode` | `COGNITO_ONLY` |
| `KEYCLOAK_PHONE_OTP_BRIDGE` | unset / off |
| Live messaging | synthetic only; hub flag separate |

Do **not** activate Keycloak for shared-env consumers. Do **not** weaken `kiorly-workforce` / `kiorly-privileged` MFA — those realms are refused for passwordless phone OTP.

## SPI HTTP contract

Protocol id: `kiorly.passport.phone-otp.v1`  
Header: `X-Kiorly-Keycloak-Otp-Key` (shared attestation; secret via env ref)  
Paths: see `packages/otp-sender/src/keycloak-spi-contract.ts`.

## Java packaging note

`authenticator/` holds a **stub** layout for a future Keycloak 26.8.2 Authenticator SPI that only HTTP-calls Passport. It is not built or shipped as a jar in this change. Prefer Passport mediation until an isolated Keycloak local-verify PASSes.
