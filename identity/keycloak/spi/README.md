# Keycloak phone OTP — Passport-mediated (FINAL-SEC-04)

**Authoritative runtime path:** Passport-mediated phone OTP via `@kiorly/otp-sender`
(`KeycloakPhoneOtpEngine` + `KeycloakPhoneOtpCompletion`) and Passport bridge
`/api/v1/idp/keycloak/phone-otp/*`.

**Supported SPI surface:** TypeScript `PassportPhoneOtpSpiClient` (HTTP contract
`kiorly.passport.phone-otp.v1`). A future Keycloak Authenticator JAR may call the
same contract; **uncompiled Java stubs do not provide runtime auth and are not
shipped**.

Evidence: **BUILT** / **FIXTURE_TESTED** / **LOCAL_ISOLATED_RUN** (synthetic delivery).
Live messaging activation and production Keycloak infra remain **BLOCKED_FOUNDER**.
Hosted Keycloak consumer OTP against a live issuer is still not claimed as PASS —
**in-memory / synthetic Passport-mediated runs must not be labelled hosted K04 PASS.**

### What remains for hosted K04 PASS (founder / ops)

| Residual | Why |
|---|---|
| Hosted Keycloak consumer realm + issuer | Production/shared KC infra approval (`BLOCKED_FOUNDER`) |
| Live SMS / Messaging Hub | Independently gated (`account.otp_via_hub` + real provider credentials) |
| Compiled Keycloak Authenticator JAR calling the SPI | Optional; TypeScript SPI client is the supported surface today |
| Hosted end-to-end against live KC tokens | Not proven by `LOCAL_ISOLATED_RUN` / in-memory fixtures |

### R9-04 authoritative linking

`/complete` resolves `canonicalSub` / Keycloak subject via Passport SoR (account by verified phone + identity bindings). Client-supplied `canonicalSub` / `keycloakSubject` are **not** ownership proof. Completion is single-use (replay protected). OTP challenge state is durable across instances when Passport DB is wired.

## Design

```
Keycloak auth flow (when activated) OR isolated TypeScript SPI client
  → POST Passport /api/v1/idp/keycloak/phone-otp/{request|resend|verify|complete}
    → KeycloakPhoneOtpEngine (KA-02) + KeycloakPhoneOtpCompletion
      → Synthetic channel (default) | Messaging Hub when account.otp_via_hub + allowLiveMessaging
    → verified ownership → canonical identity (explicit link only)
    → Keycloak-backed auth assertion (isolated JWT) → Passport session → product access
```

Passport owns: phone normalization (+20 Egypt; international E.164 accepted),
challenge TTL, single-use codes, resend cooldown, attempt limits, phone/IP rate
limits, abuse lockout, enumeration-safe responses, HMAC session tokens, ownership
proofs, Passport session tickets, explicit canonical linking (no auto-link by phone),
AR/EN errors, audit without OTP values.

## Cutover / activation

| Gate | Default |
|---|---|
| `multiProvider.defaultOperatingMode` | `COGNITO_ONLY` |
| `KEYCLOAK_PHONE_OTP_BRIDGE` | unset / off |
| Live messaging | synthetic only; hub flag separate |
| Java Authenticator JAR | **not** runtime; not compiled in this repo |

Do **not** activate Keycloak for shared-env consumers. Do **not** weaken
`kiorly-workforce` / `kiorly-privileged` MFA — those realms are refused for
passwordless phone OTP.

## SPI HTTP contract

Protocol id: `kiorly.passport.phone-otp.v1`  
Header: `X-Kiorly-Keycloak-Otp-Key` (shared attestation; secret via env ref)  
Paths: see `packages/otp-sender/src/keycloak-spi-contract.ts`
(`request`, `resend`, `verify`, `ownership`, `complete`).

## Isolated evidence

```bash
npm run test:k04-phone-otp
# or:
npx vitest run packages/idp-provider/test/keycloak-phone-otp-e2e.test.ts
npx tsx scripts/k04-phone-otp-isolated.ts
```

Sample LOCAL_ISOLATED_RUN artifact (synthetic; no OTP values):
`identity/keycloak/evidence/k04-phone-otp-isolated.LOCAL_ISOLATED_RUN.json`.

Capability matrix: Keycloak `phone_otp_custom_auth` = **compensating** (Passport-mediated, not native).
