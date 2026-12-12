# Control Center Passport holders (founder-approved 12 Dec 2026)

**Evidence:** founder named emails in chat; applied to Passport `config/seed-users.json` + `config/idp.json` allow-list + staging `test_phone_numbers`.  
**Sign-in:** phone OTP; **MFA mandatory** for every seat role (`mfaPolicy.requiredForRoles`).  
**Environments:**  
- **Local:** APPLIED (`npm run db:seed:demo` — roles + work emails; MFA enrol on first login).  
- **Test / staging Cognito:** `npm run passport:apply-cc-holders -- --user-pool-id <pool>` (`DEMO_SEED_ALLOWED=true KIORLY_ENV=staging`).  
- **Pilot / prod Cognito:** same script with `--update-existing-only` (updates `custom:kx_roles` + email on existing users; never creates synthetic demo phones).  
Control Center shell is **ENABLED** for test/pilot/prod (`CONTROL_CENTER_ENABLED=true` default + deploy env).

## MFA (founder: verified)

- MFA is **required** for all Control Center seat roles (not optional).
- **First login:** the person may complete phone OTP, then **must enrol** TOTP (authenticator). Enrolment is **not skippable** when the role is in `requiredForRoles`.
- Seed holders intentionally have **no** pre-seeded TOTP secret so the first-login enrol path is what operators see (local + Cognito). Legacy e2e `+201000000099` still has a local TOTP seed for fixtures.
- After enrolment, every later sign-in and privileged step-up needs the authenticator code.

## Seats are transferable (founder: verified)

Work emails (`admin.*@kiorly.com`) are **job seats**, not permanently tied to one human.

When someone leaves:

1. Passport: `POST /api/ops/control-center-seats/reassign` `{ seatEmail, phone|sub, note }` as `platform_owner` / `super_admin` with fresh MFA.  
   - Strips seat roles from the previous holder, clears their TOTP, ends sessions.  
   - Grants seat roles (+ seat e-mail) to the replacement.  
   - Replacement enrols MFA on first sign-in if not already enrolled.
2. Marketplace directory (optional mirror): `POST /api/v1/admin/internal/staff/:id/reassign` keeps the same `workEmail`, updates `displayName` / `passportSub`.

`GET /api/ops/control-center-seats` lists the catalog and current holders.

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

# Staging / test Cognito (full demo seed including CC seats + emails)
DEMO_SEED_ALLOWED=true KIORLY_ENV=staging npm run passport:apply-cc-holders -- --user-pool-id <pool>

# Pilot / prod: update roles on existing Cognito users only (no synthetic creates)
KIORLY_ENV=pilot npm run passport:apply-cc-holders -- --user-pool-id <pool> --update-existing-only
KIORLY_ENV=prod  npm run passport:apply-cc-holders -- --user-pool-id <pool> --update-existing-only
```

Legacy demo `Ops Super Admin` (`+201000000099`, `ops_admin`+`super_admin`) remains for e2e fixtures; day-to-day operators use the emails above.

## Production / pilot

Use `--update-existing-only` against the real Cognito pool after the seat phones/emails exist. Demo seed **refuses** production pools. First Cognito sign-in still forces software-token MFA enrolment for these roles.
