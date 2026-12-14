# Identity runbooks (Keycloak)

No PHI. No OTP values in tickets.

| Event | Action |
|---|---|
| Provider outage | Fail closed. Do not fall back to another market or TEST issuer. Status page + Messaging Hub pause. |
| Failed OTP delivery | Preserve one challenge; fallback WhatsApp→SMS per market policy; spend ceiling. Isolated sink in TEST. |
| Signing key rotation | Overlap JWKS; products cache with bounded refresh. Prove overlap in TEST before prod. |
| Lost privileged TOTP | Independent recovery; re-enrol. Passkeys do not replace required TOTP. |
| Privileged lockout | Time-limited emergency access in Kiorly, not a Keycloak master-realm bypass. |
| IdP transition lockout (FINAL-GAP-07) | Preflight recovery checks before mode transition; approved recovery principals with hardware WebAuthn or authorized infra console session; OOB boundary = existing infrastructure management (tofu / cloud console / Passport DB restore). Never a standing IdP master key. Drill + administrative recovery in isolated env only — see `Docs/IDP_ADMIN_RECOVERY.md`. |
| Database failover | Restore from dedicated identity backup; measured RTO/RPO UNVERIFIED. |
| Rollback TEST | `npm run identity -- rollback --env test --market EG --release sha256:<digest>` |
| Rollback EG prod | Forbidden onto AWS. Restore last authorized Huawei release after delta reconcile. |

On-call: identity_provider_steward → platform owner. Escalation: founder for DNS, Huawei apply, Cognito retirement.
