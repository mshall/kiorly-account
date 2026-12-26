# Passport identity: dev IdP contract, MFA policy, SCIM, sign-in limits and traceability

How sign-in, MFA and provisioning behave.

> Consolidated 1 Dec 2026 from 6 documents; the earlier files stay in git history. Status labels are unchanged.

## Contents

1. Dev IdP and identity API reference
2. Two-step verification (MFA) policy in Kiorly Passport
3. Kiorly Passport: SCIM 2.0 provider-directory sync (KA-11, second half)
4. Sign-in limits (one-time-code numbers as an audited setting)
5. Passport sign-in page: Create account, duplicates, Go back (28 Nov 2026)
6. KA requirement trace for Kiorly Passport (KX-04 §05)

---

## Dev IdP and identity API reference

_Former file: `Docs/IDENTITY.md`_

Moved out of the README to keep the landing page short. Dev-only values; production uses the managed IdP configured from `config/idp.json`. Dev secrets and seed values are in the workspace `INTEGRATION.md` and [TEST_DATA.md](TEST_DATA.md).

### Dev IdP contract
- Issuer `http://localhost:4400`, discovery `/.well-known/openid-configuration`, JWKS `/jwks`. Auth code + PKCE (S256 mandatory).
- Clients: `kiorly-web` (public, `http://localhost:5180/auth/callback`), `kiorly-ops` (public, `http://localhost:5181/auth/callback`),
  `kiorly-mobile` (public, `kiorly://auth/callback`, `http://localhost:8081/auth/callback`), `kiorly` (public, staff app, see below), `kiorly-team` (legacy, kept),
  `kiorly-clinic` (confidential, dev secret in the workspace `INTEGRATION.md`, `http://localhost:5174/auth/kiorex/callback`).
- `kiorly` (public PKCE, DEV ONLY, 23 Nov 2026): the final-named Kiorly staff app (bundle `com.kiorly.app`, scheme `kiorly`). Redirects `kiorly://auth/callback`, `exp+kiorly://auth/callback` (Expo dev client), `http://localhost:8082/auth/callback` (Expo web); post-logout `kiorly://auth/logout`, `exp+kiorly://auth/logout`, `http://localhost:8082/`. The app signs in with OIDC authorization code + PKCE and signs out with RP-initiated logout (`/session/end` + `id_token_hint`). No back-channel URI. Staging/production Cognito app client and final redirect URIs are NEEDS_HUMAN (`config/idp.json` holds `TODO_NEEDS_HUMAN`).
- `kiorly-team` (LEGACY, kept additive so older dev builds keep working): scheme `kiorlyteam`, redirects `kiorlyteam://auth/callback`, `exp+kiorly-team://auth/callback`, `http://localhost:8082/auth/callback`. The earlier `kiorly-work`/`kiorlywork` and `kiorly-app` names are retired.
- Access token: RS256 JWT, `aud=kiorly-api`, <= 15 min, claims `sub phone_number phone_number_verified name locale kx_roles` (+ `sid`). Refresh 30 d, rotating with reuse detection. No clinical data.
- Seed users: `+201000000001` Amira, `+201000000002` Hassan (patients), `+201000000099` ops (`ops_admin`, `super_admin`). OTP `000000` is accepted only for these numbers when `NODE_ENV!=production`; other codes are printed to the console.
- Back-channel logout to `http://localhost:4000/api/v1/auth/backchannel-logout` and `http://localhost:3010/api/v1/auth/kiorly/backchannel-logout`; events `session.revoked`, `subject.deleted` (logout token `events` carries the standard URI plus `https://schemas.kiorly.com/event/<event>`). Verify in products with `@kiorly/backchannel`.
- Session API (Bearer access token): `GET /api/sessions`, `DELETE /api/sessions/:id`, `DELETE /api/sessions` (all others), `GET /api/account/export`, `DELETE /api/account`, passkeys `/api/passkeys/register/{options,verify}` (flag `account.passkeys`). RP-initiated logout at `/session/end`.
- Pages are AR/EN with RTL, Kiorly brand tokens (`../_brand`, committed fallback in `apps/dev-idp/assets/brand`).
- OTP limits: 5 sends/phone/h, 20/IP/h, 5 attempts/challenge then 15 min lockout (HTTP 429).

### Identity APIs added for KA-06/08/09/10/11 (all Bearer access token unless noted)
All messaging is **mocked** (founder decision 19 Nov 2026): OTPs, invitations and notifications are logged and written to a DB dev inbox.
`GET /dev/inbox?to=&channel=&template=&after=` (and `DELETE /dev/inbox`) lists them for E2E tests (OTP code is in `data.code`);
`GET /dev/events?type=&after=` lists identity events (`guardian.link.changed`, `membership.changed`, `account.merged`).
- **Guardian (KA-06)**: `POST|GET /api/dependants`, `DELETE /api/dependants/:sub`, `POST /api/dependants/:sub/co-guardians`, `POST /api/guardian-links/:id/accept`,
  `POST /api/guardian/act-as {dependant_sub, scope?}` -> acting-as token (`sub`=dependant, `act.sub`=guardian, <= 10 min, never past the age-of-majority expiry).
- **Account linking (KA-08)**: `POST /api/links {phone}` (OTP to the OTHER number), `POST /api/links/:id/verify {code}`, `GET /api/links`, `DELETE /api/links/:id`;
  operator review (ops role + MFA step-up): `GET /api/ops/links[?status=]`, `POST /api/ops/links/:id/{approve,reject,reverse}`. Never automatic.
  MFA policy (ops role + MFA step-up; maker-checker; see `IDENTITY.md`): `GET /api/ops/mfa-policy`, `POST /api/ops/mfa-policy/preview`, `POST /api/ops/mfa-policy/changes`, `POST /api/ops/mfa-policy/changes/:id/{approve,reject,withdraw}`. `GET /api/account` adds `mfa_required_by` (`role` | `policy` | null).
- **Change my phone number (flag `account.phone_change`, default ON; `KX_FLAG_ACCOUNT_PHONE_CHANGE=false` switches it off)**: the phone is the identity KEY and the `sub` is the stable identity, so a person may move their own account to a new number without a new account. UI: `/account/phone` (button on Account). API: `POST /api/phone-changes {phone}`, `POST /api/phone-changes/:id/verify {code, current_code?}`, `DELETE /api/phone-changes/:id`; `GET /api/meta` carries `phone_change`.
  - **Proof on the CURRENT identity first** (`phoneChangeGate`, `alt-factor-policy.ts`): an account with TOTP or (when passkey step-up is on) a passkey, or with a required-MFA role, needs a FRESH step-up (`acr` mfa, passkey with user verification), checked on start AND again on verify (`403 step_up_required`). An account with no second factor and no MFA requirement proves it still holds the current number with a code sent to it (`current_code_required: true`). A required-MFA account without a factor must enrol one first: there is no bypass.
  - **Proof of the NEW number**: its own OTP (5 attempts per code, per-number lockout, 5 sends/number/h and 20/IP/h as for sign-in). A number that already belongs to an account is refused with `409 phone_unavailable` and the hint `account_linking`; whose number it is is never said (merging two accounts stays the operator-reviewed KA-08 path).
  - **Applied in one transaction** under row locks on the request and the account, relying on the UNIQUE constraint of `accounts.phone`, so concurrent changes to one number cannot both win. Only `accounts.phone` moves: `sub`, roles, memberships, guardian links, passkeys, TOTP and federated identities stay. Then every OTHER session and every grant (refresh tokens) is revoked (the session that made the change stays), the old number is told (WhatsApp mock, and a verified e-mail), an audit row (`account.phone_change.requested|failed|cancelled`, `account.phone.changed`, masked numbers only) and the event `account.phone.changed` are written.
  - **Limits, no calendar waits**: 5 starts per account per rolling hour, 5 wrong codes per request (then the request is dead), 3 dead requests per account per rolling hour (then `429 locked`), request expiry 10 minutes in-flow. A newer request replaces an older open one.
  - **Recovery is unchanged**: a person who lost the current number or the second factor uses the documented recovery path (`Docs/IDP_ADMIN_RECOVERY.md` for administrators; account linking KA-08 for a second account); this flow never replaces it. The old number is released on success and may be used by someone else to create a new account. Local dev reseeding (`seed()`, non-hosted) resets a seeded account to its seeded number on restart; a hosted deployment inserts missing rows only and keeps the changed number.
  - Messaging is mocked outside production (codes in `GET /dev/inbox`); table `phone_change_requests` (additive DDL in `db.ts`); tests `apps/dev-idp/test/phone-change.test.ts`, `apps/passport-ui/test/phone.test.tsx`, `apps/passport-ui/e2e/13-phone-change.spec.ts`.
- **Orgs (KA-09)**: `POST|GET /api/orgs`, `GET /api/orgs/:id/members`, `POST /api/orgs/:id/invitations`, `DELETE .../invitations/:iid`, `PATCH|DELETE /api/orgs/:id/members/:sub`, `POST /api/invitations/accept {token}`. Claim `kx_orgs` with scope `kx_org`.
- **Step-up (KA-10)**: login tokens carry `acr`/`amr`/`auth_time`; `GET /api/totp`, `POST /api/totp/{enroll,confirm}`, `GET /api/step-up/policy?action=`, `POST /api/step-up {method:'totp',code}` or `{method:'passkey',response}` (+ `POST /api/step-up/passkey/options`) -> fresh `acr=urn:kiorly:acr:mfa` token. Ops/privileged roles must pass TOTP at login (otplib; seeded ops secret in `config/seed-users.json`, dev only).
- **Passkey login (KA-03)**: login page button; `POST /interaction/:uid/passkey/login/{options,verify,finish}` (flag `account.passkeys`).
- **Federation (KA-11)**: flag `account.provider_sso`; second fake upstream IdP on port 4401 (`apps/dev-idp/src/fake-upstream.ts`); `GET /api/federation/identities`, `DELETE /api/federation/identities/:upstream/:sub`.
- **SCIM 2.0 (KA-11)**: `/scim/v2/Users` + `/Groups` with a per-organisation bearer token (`POST /api/orgs/:id/scim-tokens`); see `Docs/IDENTITY.md`.

### Passport web UI (`/account`)
`npm run dev`, then open <http://localhost:4400/account> (sign in with a seed number and OTP `000000`, or read the code in `GET /dev/inbox`; ops `+201000000099` also needs the TOTP from `config/seed-users.json`).
The React app in `apps/passport-ui/src` is bundled in memory by esbuild when the IdP serves it (no build step; it rebuilds when a source file changes). It signs in as the public client `kiorly-passport-web` (PKCE) and calls only the documented `/api` endpoints.
Pages: account home, security (passkeys, authenticator app, sessions, sign-in activity), family and guardians, linked accounts, organisations, data and privacy (export / delete), connected apps, step-up, and the ops link-review queue. Wording that needs legal/clinical review is marked "Draft wording" in the UI and listed in `Docs/NEEDS_HUMAN.md` (#19-22).
```bash
npm test               # includes UI unit/component tests (jsdom, axe) and the dev-IdP API tests
npm run test:e2e       # Playwright on the SYSTEM Chrome (no browser download); starts its own IdP on :4450 with a throwaway schema
```


Back to the [README](../README.md) · [Docs index](INDEX.md)

---

## Two-step verification (MFA) policy in Kiorly Passport

_Former file: `Docs/IDENTITY.md`_

Founder decision, 27 Nov 2026: two-step verification stays **optional by default**. A Kiorly Passport admin or ops user can make it **mandatory** from the Passport web (Ops, MFA policy) for the roles, organisation types and organisations they choose, and can switch it off again. Nothing in this policy weakens an existing rule: it can only add requirements.

### What a real owner experiences

| Situation | Sign-in | Pharmacy / Lab privileged areas |
|---|---|---|
| Policy OFF (default), owner has no authenticator | Phone code only. Passport issues a basic session (`acr` = basic). | **Works** (changed 28 Nov 2026, see "Pharmacy and Lab follow the policy" below): the product asks Passport and sees that the factor is not mandatory for the organisation type. |
| Policy OFF, owner enrolled voluntarily (Passport, Security, Authenticator app) | Phone code, then Passport OFFERS the authenticator code with a "Skip for now" button. Entering it issues the MFA mark (`acr` = mfa, `amr` has `totp` and `mfa`). Skipping keeps the basic level. | Works either way. |
| Policy ON and the owner matches a rule | Phone code, then the authenticator page. A person without an authenticator is walked through setting one up (setup key, 6-digit code) and cannot skip. A passkey with user verification also satisfies it. The MFA mark is always issued. | Works. |
| Baseline roles (Passport roles `ops_admin`, `super_admin`, `owner`, `admin`, `finance`, and since 28 Nov 2026 the Kiorly-only roles `kiorly_ops` and `kiorly_admin`; `config/idp.json` `mfaPolicy.requiredForRoles`) | Always mandatory, as before. Not editable in the console. | n/a |

The policy applies at the NEXT sign-in of each person; an already signed-in session is not interrupted. Turning the policy off makes the factor optional again for everybody who is not in the baseline; people who enrolled keep their authenticator and are offered it (skippable) at sign-in.

### Pharmacy and Lab follow the policy (28 Nov 2026)

Founder decision: the policy for organisation types `pharmacy` and `lab` **stays OFF by default** and is turned on only by Passport admin/ops through the maker-checker page above. Before this change the Pharmacy and Lab APIs demanded the MFA claim from their privileged roles (Pharmacy OWNER, PHARMACIST, BRANCH_MANAGER, CHAIN_OPS; Lab OWNER, LAB_DIRECTOR, AUTHORIZED_SIGNATORY) in production on their own, so an owner without an authenticator got `403 MFA_REQUIRED` even though the policy was off. Now the product asks Passport:

- **Endpoint** `GET /.well-known/kiorly-mfa-policy` on the Passport host (no credentials; no person and no organisation id in the answer): `{ enabled, version, types: { clinic|nurse|pharmacy|lab: { mandatory: [role hints or "*"], partial: [...] } } }`. `mandatory` lists the role hints for which the factor is mandatory for the WHOLE organisation type (scope "organisations of one type" or "everyone"); `partial` lists the roles covered only for some organisations of that type (organisation-scoped rules). Pure function `coverageByType` (unit tested).
- **Product rule** (`src/auth/mfa-policy.ts` in Pharmacy and Lab, cached 15 s, 3 s timeout):
  - policy OFF, or the role not named by a rule for the type: a privileged owner/pharmacist/branch manager/lab director signs in with Passport (verified phone) **without an authenticator and works**; if they enrolled and entered the code the claim is simply present.
  - policy ON for the role: the privileged role needs the MFA claim. Passport already forces enrolment at the next sign-in; a session without the claim (for example one started before the policy was turned on) gets `403 MFA_REQUIRED` and the friendly screen.
  - **Fail closed**: Passport unreachable, malformed answer or no issuer configured = mandatory (exactly the old behaviour). `MFA_POLICY_SOURCE=always` pins "mandatory" regardless of Passport; `MFA_POLICY_URL` overrides the endpoint; `FORCE_PRIVILEGED_MFA=true` (Lab, tests) pins the hard rule.
  - **Passwords for privileged roles** (`AUTH_MODE=both` only, which is the only way a password route exists in a hosted process): allowed ONLY while the policy for the organisation type is OFF for that role. With the policy ON, only partly ON (some organisations covered: the password path takes the safe answer), or unreadable, the answer is `403 PASSPORT_REQUIRED_FOR_ROLE` and the person uses Passport. Other roles (cashier, technologist, ...) always may use a password. `AUTH_MODE=oidc` (pilot and production default) has no password route at all.
  - A password session never carries the MFA claim; when ops later turn the policy on, such a session is refused (`MFA_REQUIRED`) and the owner signs in again with Passport, where enrolment is forced.
- **Safety trade-off, accepted by the founder:** while the policy is OFF a pharmacy or lab owner can reach privileged areas (stock, dispensing sign-off, report sign-off) with a phone code alone (and, on environments with `both`, with a password). Turn the policy on for the types before real owners are onboarded if that is not wanted. The Passport baseline roles (`ops_admin`, `super_admin`, `owner`, `admin`, `finance` as Passport roles) are unaffected.

Note the two role vocabularies: the Pharmacy and Lab privileged roles live in their own staff tables; Passport only knows MEMBERSHIP role hints (`owner`, `admin`, `finance`, `doctor`, `pharmacist`, ... plus the extra names `branch_manager`, `chain_ops`, `lab_director`, `authorized_signatory` that a policy may name) and Passport roles. A policy rule matches when the person holds an ACTIVE membership of a matching organisation with a role in the rule (or a Passport role in an `all` rule). Choose the role `*` ("every member") to cover a whole organisation or organisation type regardless of the hint.

### How to turn it on (ops console)

1. Sign in to Passport as `ops_admin` or `super_admin` (these roles always use an authenticator). Open **MFA policy** in the top navigation (`/account/ops/mfa`).
2. In **Propose a change** tick "Make two-step verification mandatory for the rules below", press **Add a rule** and choose: scope (everyone / organisations of one type / one organisation), the organisation type (clinic, nurse, pharmacy, lab) or the organisation, and the roles. Optionally write the reason.
3. **Show who is affected** previews how many people are covered and how many have no authenticator yet. **Submit for approval**.
4. A DIFFERENT `ops_admin` or `super_admin` opens the same page, reviews the proposal under **Waiting for approval** and presses **Approve and apply** (or Reject). The proposer can only withdraw their own proposal. A proposal made on an older version of the policy cannot be applied ("stale"): propose again.
5. A `super_admin` may use **Apply now** (break-glass, one person). It is recorded as `mfa.policy.applied_direct` and marked "applied directly" in the history.
6. To go back to optional: untick the switch (rules stay saved) and apply the same way.

Every step writes the hash-chained audit log (`mfa.policy.proposed`, `.applied`, `.applied_direct`, `.rejected`, `.withdrawn`; the applied events carry the rules, the proposer and the new version). Reading and changing the policy needs the ops role AND a fresh MFA step-up (the console sends the operator to the step-up page). The page is bilingual (EN and AR with RTL) and axe-clean.

API (operator, not in the public OpenAPI): `GET /api/ops/mfa-policy`, `POST /api/ops/mfa-policy/preview`, `POST /api/ops/mfa-policy/changes` (`{ policy, note?, apply? }`), `POST /api/ops/mfa-policy/changes/:id/{approve,reject,withdraw}`. Policy document: `{ "enabled": false, "rules": [ { "scope": "all" | "org_type" | "org", "value": "<type or org id>", "roles": ["owner", "pharmacist"] } ] }`; `roles: ["*"]` = every member. Storage: tables `mfa_policy` (one row, versioned) and `mfa_policy_changes` (the maker-checker log).

### Voluntary enrolment

Any person can enrol at Passport, **Security**, **Authenticator app** (setup key or link, confirm with a code) and remove it again unless the policy or their role requires it. At sign-in an enrolled person is offered the code; the MFA mark is issued only when it is entered.

### Tests

Unit (`apps/dev-idp/test/mfa-policy.test.ts`: matching, public coverage and the endpoint, maker-checker, mandatory enrolment, skip rules, validation), UI (`apps/passport-ui/test/mfa-policy.test.tsx`), Playwright (`apps/passport-ui/e2e/09-mfa-policy.spec.ts`: maker proposes, checker approves, owner is walked through enrolment, switching off), kx-test live (`e2e/kx-test/08-mfa-policy.spec.ts`).


### Kiorly-only roles (28 Nov 2026, ADR-062)

`kiorly_ops` (read, review, onboarding actions in the Kiorly admin) and `kiorly_admin` (changes within the Kiorly scope) are Passport roles for people who work only on the Kiorly side. Two-step verification is **mandatory for both, exactly like `ops_admin`** (they are in the baseline `requiredForRoles`, not editable in the console, and a person without an authenticator is walked through setting one up at the first sign-in; there is no skip).

- **Who grants:** only a `super_admin` (with a fresh MFA step-up) at Passport, **Ops, Kiorly roles** (`/account/ops/kiorly-roles`): the person's phone number, the role, and a reason of 3 to 300 characters. API: `GET /api/ops/kiorly-roles`, `POST /api/ops/kiorly-roles` (`{ phone | sub, role, note }`), `POST /api/ops/kiorly-roles/:sub/revoke` (`{ note }`). Every grant and revoke is written to the hash-chained audit log (`kiorly.role.granted`, `kiorly.role.revoked`, with target, role, previous roles and the reason) and every session of the person ends at once.
- **Separate accounts:** the same sign-in never holds Kiorly roles and Kiorly roles. A grant is refused (`409 mixed_roles`) when the account holds any role other than `patient`; the grant replaces `patient` with the Kiorly role and a revoke puts `patient` back. Nobody grants themselves (`409 cannot_grant_self`). One Kiorly role per account (granting the other level switches it). The person must have signed in to Passport once (`404 account_not_found`).
- **Tokens:** `kx_roles` carries only the Kiorly role. The platform API refuses a token that mixes a Kiorly role with any other role (`403 FORBIDDEN_MIXED_ROLES`) and is deny-by-default for these roles (explicit allow-list, see the platform `Docs/KIORLY_ADMIN.md`).
- Tests: `apps/dev-idp/test/kiorly-roles.test.ts` (pure rules, super admin only, audit and reason, sessions ended, mandatory enrolment and claim, mixed roles refused, level switch, list and revoke).

---

## Kiorly Passport: SCIM 2.0 provider-directory sync (KA-11, second half)

_Former file: `Docs/IDENTITY.md`_

Status: built and tested in the Passport service (`apps/dev-idp/src/scim.ts`, tests `apps/dev-idp/test/ka11-scim.test.ts`). It lets an
organisation's directory (Microsoft Entra ID, Okta, Google Workspace, any SCIM 2.0 client) provision its staff into a Passport
organisation (KA-09). No external IdP product is needed: the endpoints are served by Passport itself. Whether a customer actually
uses it is a commercial decision (FD-12 now only covers enterprise SAML/OIDC federation product choice in the managed IdP).

### Endpoints

Base URL: `<issuer>/scim/v2` (dev `http://localhost:4400/scim/v2`, production `https://account.kiorly.com/scim/v2`). Content type
`application/scim+json`. Auth: `Authorization: Bearer kxscim_...` (one token per organisation).

| Endpoint | Support |
|---|---|
| `GET /ServiceProviderConfig`, `/ResourceTypes`, `/Schemas` | discovery (patch + filter supported; bulk/sort/etag/changePassword not) |
| `GET/POST /Users`, `GET/PUT/PATCH/DELETE /Users/{id}` | yes; list filter `userName eq`, `externalId eq`, `id eq`; `startIndex`/`count` |
| `GET /Groups`, `GET /Groups/{id}`, `PATCH`/`PUT /Groups/{id}` | the organisation's role-hint groups (`role-owner`, `role-admin`, `role-doctor`, ...) |
| `POST /Groups`, `DELETE /Groups/{id}` | refused (groups are fixed) |

### Token management (Passport API, org owner/admin, Bearer access token of a signed-in manager)

- `POST /api/orgs/{orgId}/scim-tokens {label}` -> `{token_id, token, scim_base_url}`; the token is shown once, stored as SHA-256 only.
- `GET /api/orgs/{orgId}/scim-tokens` (label, created, last used, revoked) and `DELETE /api/orgs/{orgId}/scim-tokens/{tokenId}` (revoke: the next SCIM call is 401).
- Audited: `scim.token.created|revoked`, `scim.user.created|activated|deactivated|deleted`.

### Mapping to Passport

| SCIM | Passport |
|---|---|
| User `phoneNumbers[0]` (E.164, required) | the identity key. Existing account with that phone (primary or merged contact) is reused; otherwise a person account is created with `phone_verified=false` (the person verifies by phone OTP at first sign-in) |
| User `userName`, `externalId` | stored per organisation in `scim_users` (unique per org, case-insensitive userName) |
| User `displayName` / `name` | sets the account name only when it is empty: a person's own name is never overwritten by the directory |
| User `locale` | `ar*` -> `ar`, else `en` (new accounts only) |
| User `active` | `true` -> active membership; `false` -> membership revoked (`status=revoked`, `kx_orgs` hint disappears from new tokens). Entra-style `"True"/"False"` strings accepted |
| Extension `urn:kiorly:params:scim:schemas:extension:passport:2.0:User` `roleHint` and Group membership | the membership `role_hint` (default `staff`); changes emit `membership.changed` like every other membership change |
| `DELETE /Users/{id}` | revokes the membership and removes the SCIM mapping. **The Passport identity is never deleted** (the person owns it) |

Guardrails (ADR-013): identity attributes only. Clinical/licence/profession attributes are ignored, never stored, never echoed
(profession and scope of practice live in Kiorly, ADR-029). SCIM never grants or removes `owner`, cannot deactivate an owner, only sees
users it provisioned for its own organisation, cannot change a phone number (identity key; only the person themself can, through the verified phone-change flow above), and a user's group membership removal is a
no-op (a user has exactly one role hint; deactivate to end the membership). A directory admin can attach any phone number to an
organisation they control; this only yields a hint (`org_id` + `role_hint`), exactly like an owner-created membership, and products
still decide permissions.

### Connecting an IdP

1. An organisation owner/admin creates a SCIM token (API above, or Passport > Organisations > Manage members > Directory sync tokens: the token is shown once).
2. Entra ID: Enterprise application -> Provisioning -> tenant URL = base URL, secret token = the token; map `userName`, `externalId`,
   `displayName`, `phoneNumbers[type eq "mobile"].value`, `active`. Okta: SCIM 2.0 app with the same unique identifier field `userName`.
3. Assign the groups `role-doctor`, `role-nurse`, ... (or set `roleHint`) to the users.

### Not done / needs a human

- Production hosting of the SCIM routes next to the managed IdP (AWS) follows the same deploy decision as the rest of Passport (FD-17).
- SCIM bulk, sort and ETag are intentionally unsupported. Rate limiting per token is a hardening follow-up.

---

## Sign-in limits (one-time-code numbers as an audited setting)

_Former file: `Docs/IDENTITY.md`_

Status: built and tested 28 Nov 2026 (`apps/dev-idp/src/signin-limits.ts`, Passport web `Ops, Sign-in limits`, `/account/ops/limits`, EN and AR).

The numbers that bound one-time codes used to be editable only in `config/idp.json` (`passwordless.otp`). Operations can now propose changes in the Passport web; a different ops admin or super admin approves (a super admin may apply directly as a break-glass, audited); the value is live within 5 seconds, no redeploy.

| Setting | Default (today's file value) | Hard range (code, not a setting) |
|---|---|---|
| `maxSendsPerPhonePerHour` | 5 | 1 to 10 |
| `maxSendsPerIpPerHour` | 20 | 5 to 60 |
| `maxAttemptsPerChallenge` | 5 | 3 to 8 |
| `ttlSeconds` | 300 | 60 to 600 |
| `lockoutMinutesAfterExhaustedChallenge` | 15 | 5 to 240 |

- Nothing stored means the file applies. Only values that differ from the file are stored.
- The ranges are enforced when a change is proposed, when it is applied and when a value is read (a row written by hand is clamped), so an abuse control can be tuned but never switched off or opened wide.
- Not configurable here on purpose: code length, channels, the development bypass (deployment facts), TOTP attempt limits, the baseline MFA roles.
- Storage: tables `signin_limits` (one row) and `signin_limits_changes` (the maker-checker log), created by the idempotent start-up migration. Audit events: `signin.limits.proposed`, `applied`, `applied_direct`, `rejected`, `withdrawn`.
- API (ops role plus a fresh MFA step-up): `GET /api/ops/signin-limits`, `POST /api/ops/signin-limits/changes` (`{ limits, note?, apply? }`), `POST /api/ops/signin-limits/changes/{id}/approve|reject|withdraw`.
- Remember the shared-address caveat of CloudFront: the per-address limit counts the real client address behind the CDN (hardening release of 27 Nov 2026).

---

## Passport sign-in page: Create account, duplicates, Go back (28 Nov 2026)

_Former file: `Docs/IDENTITY.md`_

Code: `apps/dev-idp/src/views.ts` (pages), `interactions.ts` (steps), `provider.ts` (`extraParams`). Tests: `apps/dev-idp/test/register-and-back.test.ts`, `apps/passport-ui/e2e/10-register-back.spec.ts`, live `e2e/kx-test/tests/19-passport-register.spec.ts`.

### What a product sends on the authorize request

| Parameter | Values | Effect |
|---|---|---|
| `intent` | `register` or `login` (`signin` is read as `login`; anything else is `login`) | which tab opens: **Create account** or **Sign in**. Not security relevant: the person can switch tabs. `kiorly-ops` has no Create account tab (ops staff are provisioned by administrators). |
| `return_to` | an absolute http(s) URL | where **Go back** from the FIRST step returns. Followed only when its origin equals the origin of one of the client's registered redirect or post-logout URIs and it carries no credentials; otherwise ignored. Never an open redirect. |
| `ui_locales` | `ar` or `en` | language |

Without a valid `return_to`, Go back from the first step answers the product the OAuth way (`error=access_denied` plus `state` at the registered redirect URI) for `kiorly-web` (its documented entry contract), the booking widget popup and native apps; every other web product is sent to the home (`/`) of the origin of the redirect URI of this very request (Passport self-service: `/account`).

### Steps and Go back (decided from server state, never from what the page claims)

phone -> code -> second factor (TOTP) / notice -> passkey offer -> done.
Go back: first step -> the app; code -> phone (the pending code is abandoned, nothing typed is kept, no number in the address); any step after the verified code -> the code step (the same still-valid code is entered again; attempt limits and lockouts are unchanged). The browser Back button on those steps does the same (a `popstate` hook posts the Go back form); OIDC state lives in the interaction cookie and the database, so Back never breaks it.

### Create account and duplicates

- The Create account tab needs the **terms and privacy consent** (server-enforced: no code is sent without it). Links come from `KX_TERMS_URL` and `KX_PRIVACY_URL` (https only; unset: the words are shown without a link). The consent version recorded today is `draft-1`: the wording is the founder's/counsel's to approve. Audit event `account.registered` holds client, consent kind and version.
- Nothing about an account is revealed before the one-time code: after the verified code, a number that already has an account on the **Create account** tab is told "You already have an account" with a Sign in button; a number without an account on the **Sign in** tab is offered "Create account" (name, consent). Requests that send no tab (older clients, API tests) keep the former behaviour: the account is created on the first verified number.
- New accounts get the `patient` role only. Provider staff are never granted anything here: product binding stays the products' (ADR-061: verified phone). Staff products show a note on the Create tab.
- The code length, limits (sign-in limits setting), MFA policy and passkey offer are unchanged.

### Hosted builds

No development note on a public deployment (`DEV_IDP_PUBLIC` or a non-loopback issuer). Selectors kept for the e2e helpers: `#phone`, `#code`, `#totp`, `#totp-skip`, `#finish button`, `form[action$="/phone|/verify|/totp"]`; new: `#consent`, `#create-account`, `#dup-signin`.

---

## KA requirement trace for Kiorly Passport (KX-04 §05)

_Former file: `Docs/IDENTITY.md`_

KX-04 prints IDs as `KA01`; this repo writes them `KA-01`. "Dev IdP" = `apps/dev-idp`; "Prod" = managed IdP configured from `config/`.
Status: **Done** (implemented + tested in this repo), **Config** (expressed as config-as-code for the managed IdP; verified by the spike),
**Later** (not built).

| ID | Pri | Requirement (short) | Dev IdP / repo implementation | Tests | Prod path | Status |
|---|---|---|---|---|---|---|
| KA-01 | M | OIDC code + PKCE, confidential clients, exact redirect URIs | `src/provider.ts` (PKCE S256 required for all clients, exact redirects, 4 clients from `config/idp.json`) | `flow.test.ts` (4 clients, PKCE, redirect, plain rejected, confidential auth) | Cognito app clients from same JSON | Done |
| KA-02 | M | Phone OTP (WhatsApp, SMS fallback); 5 sends/phone/h, 20/IP/h, 5 attempts/challenge | `src/otp.ts`, `packages/otp-sender` (channels incl. fallback), lockout, hashed codes | `ratelimit.test.ts`, `otp-sender.test.ts` | Cognito CUSTOM_AUTH triggers = `otp-sender` `lambda.ts`; limits in WAF + DynamoDB | Done (dev) / Config (prod) |
| KA-03 | M | Passkeys optional; TOTP for privileged roles | Passkey registration AND login (WebAuthn assertion: signature/origin/RP ID/counter, single-use challenge, UV => `acr=mfa`) behind flag `account.passkeys` (`src/passkeys.ts`, `src/interactions.ts`); TOTP via otplib enforced at login for `mfaPolicy.requiredForRoles` (`src/totp.ts`: enrolment, replay + 5-attempt lock) | `flow.test.ts`, `ka03-passkey-login.test.ts`, `ka10-stepup.test.ts` | IdP-native passkeys + MFA; `mfaPolicy` in config | Done (dev) / Config (prod) |
| KA-04 | M | Access <= 15 min; refresh 30 d with rotation + reuse detection; audience-specific | `tokenLifetimes` (config schema rejects > 900 s), `rotateRefreshToken`, JWT `aud=kiorly-api` | `flow.test.ts` (claims, lifetime, rotation + reuse) | pre-token-generation + app client validity | Done (dev) / Config (prod) |
| KA-05 | M | Session list + remote revoke; back-channel logout to all clients | `src/api.ts` (`/api/sessions`), `src/logout.ts`, `packages/backchannel`; RP-initiated logout routed through the same dispatcher | `sessions-logout.test.ts`, `backchannel.test.ts` | Revoke service + KMS-signed tokens (see scorecard gap 1) | Done (dev) / Config (prod) |
| KA-06 | M | Guardian <-> dependant links | Dependants = credential-less patient subjects (`accounts.kind='dependant'`), evidence-validated links (no national IDs), expiry at age of majority (`config guardianship`), co-guardian accept, `POST /api/guardian/act-as` scoped token (`act` claim, <= 10 min, sid-bound), events `guardian.link.changed` (`src/guardian.ts`) | `ka06-guardian.test.ts`, `events-contract.test.ts` | Kiorly API / account service with the same contract | Done (dev); age + evidence types NEEDS_HUMAN |
| KA-07 | M | Account deletion + export; `subject.deleted` propagation | `DELETE /api/account`, `GET /api/account/export`, tombstone, fan-out | `sessions-logout.test.ts` | Same API contract on prod revoke service | Done |
| KA-08 | P2 | Account linking, dual verification | Primary session + OTP to the other number, conflict detection, ops review (role + MFA step-up), approve/reject/reverse with snapshot; never auto-merge; `account.merged` event (`src/links.ts`) | `ka08-linking.test.ts`, `events-contract.test.ts` | Same API on the production account service | Done (dev) |
| KA-09 | P2 | Org / membership API | Orgs, memberships (role HINTS), single-use 7-day invitations bound to the invitee phone (mock WhatsApp), `kx_orgs` claim only with scope `kx_org`, `membership.changed`, `GET /api/orgs/:id/invitations` lists the invitations the org sent (status, masked phone, never the token; managers only) (`src/orgs.ts`) | `ka09-orgs.test.ts`, `events-contract.test.ts` | Same API on the production account service | Done (dev) |
| KA-10 | P2 | Step-up signal (acr/amr) | `acr`/`amr`/`auth_time` in access + ID tokens; `POST /api/step-up` (TOTP or UV passkey) issues a fresh `acr=mfa` token; `GET /api/step-up/policy`; RFC 9470 challenge on ops endpoints; ops MFA enforced locally (`src/totp.ts`, `src/routes.ts`) | `ka10-stepup.test.ts`, `ka03-passkey-login.test.ts` | IdP MFA + pre-token-generation trigger | Done (dev) / Config (prod) |
| KA-11 | P3 | Enterprise federation, SCIM | Federation (OIDC RP) to a second fake upstream IdP (`src/fake-upstream.ts`, `src/federation.ts`), flag `account.provider_sso`, first login links via phone OTP, `amr=fed` never implies MFA | `ka11-federation.test.ts`, `ka11-scim.test.ts` | Enterprise SAML/OIDC federation in the managed IdP (phase 4). **SCIM 2.0 provisioning built** (`src/scim.ts`, `Docs/IDENTITY.md`, per-org bearer token, /Users + /Groups mapped to Passport identities and org memberships) | Done (dev: OIDC federation + SCIM) |
| KA-12 | M | Tamper-evident auth audit, 2-year retention | Hash-chained `audit_events` (dev analogue; no raw phone numbers) | `sessions-logout.test.ts` (chain) | CloudTrail + IdP logs -> immutable bucket, 2 y (infra) | Done (dev) / Config (prod) |
| KA-UI | M | Passport self-service web UI (KX-04 §03/§05 account UX: profile, security, family, linking, orgs, privacy, apps, step-up) | `apps/passport-ui` (React 19, esbuild-bundled in memory by `apps/dev-idp/src/account-ui.ts`, served at `/account`; own CSP; AR default + EN, RTL, dark mode, WCAG 2.1 AA). OIDC client `kiorly-passport-web` (PKCE). Pages: home/profile (`GET|PATCH /api/account`), security (passkeys add/remove, TOTP enrol/disable with step-up, sessions list/revoke, sign-in events `GET /api/security/events`), family (dependants, evidence, age-of-majority notices, co-guardian accept/decline, act-as), linked accounts (request + OTP + status + conflicts), ops link review (approve/reject/reverse behind MFA step-up), orgs (memberships, invitations by id or code, role hints, member management), data and privacy (JSON export, deletion with consequences), connected apps (`/api/connected-apps`), step-up page/dialog. Server-rendered sign-in/OTP/passkey/TOTP/logout pages polished (dark mode, 44 px targets, working sign-out buttons). Copy keys flagged NEEDS_HUMAN (`draft.*`, Docs/NEEDS_HUMAN.md #19-22) | Vitest + jsdom: `apps/passport-ui/test/{i18n,util,auth-api,components,pages}.test.ts(x)` (AR/EN key parity, every server error code translated, PKCE/refresh, step-up retry, axe, RTL); API: `apps/dev-idp/test/ka13-self-service.test.ts`; Playwright E2E on system Chrome (`npm run test:e2e`): `apps/passport-ui/e2e/01..06-*.spec.ts` (sign-in -> security -> passkey via virtual authenticator, guardian add + act-as + co-guardian, linking + reviewer approve/reverse, org invite accept, export/delete, RTL + axe in AR/EN light/dark + mobile) | Static hosting at account.kiorex.com (token storage / BFF = NEEDS_HUMAN #20) | Done (dev); copy and hosting NEEDS_HUMAN |
| KA-09 (Rev 2.3) | P2 | Role hints + nurse client | Hints now owner, admin, finance, doctor, physiotherapist, nurse, dispatcher, assistant, front_desk (legacy receptionist/pharmacist/lab_technician/staff kept); strings only (`config/idp.json` orgs.roleHints). `kiorly-clinic` stays ONE client for both editions (aud=kiorly-clinic); production nurse.kiorly.com URIs `TODO_NEEDS_HUMAN`; local shares :5174 | `ka14-editions.test.ts`, `04-orgs.spec.ts` | Cognito app client from the same JSON (TODO entries skipped) | Done (dev) / NEEDS_HUMAN 23-24 |
| KA-13 | P2 | Patient address book never in tokens/claims (negative) | Nothing in Passport stores addresses; `forbiddenClaims` extended (address, home_address, visit_address, district, profession, licence, scope_of_practice, edition); org creation ignores such fields | `ka14-editions.test.ts` (KA-13 negative: access/ID tokens, stored org row) | Same claim allow-list in the pre-token-generation trigger | Done (negative test; address book itself = kiorly-marketplace) |
| KA-14 | P2 | Multi-edition memberships | `organizations.edition` CLINIC/NURSE = display hint (default CLINIC, `/api/orgs`, `/api/meta`, Passport Orgs page badge + create selector, AR/EN); token `kx_orgs` stays `{org_id, role_hint}` only; one subject can be in Clinic and Nurse orgs | `ka14-editions.test.ts`, `pages.test.tsx`, `04-orgs.spec.ts` (e2e, EN + AR) | Org attribute in the managed IdP / org service | Done (dev) |

### Cross-cutting rules
- **Passport web UI** (KA-UI): `/account` is served by the dev IdP; the SPA only calls the documented `/api` with its own access token. `sid` is only issued for clients with a back-channel logout URI, so the dev IdP gives `kiorly-passport-web` a self-hosted ignoring endpoint (`/account/backchannel-logout`); a revoked session shows up as a 401 on the next call. New small APIs for the UI are listed in `INTEGRATION.md` and covered by `ka13-self-service.test.ts`.
- **ADR-013 / BR40** (no clinical data in identity): token claim allowlist `accessTokenClaims`; `forbiddenClaims` list; test asserts no unexpected claim in access/ID tokens (`flow.test.ts`).
- **KX-10 identity row** (refresh rotation, revoke, OTP rate limits - Kiorly Passport parity): covered by KA-02/04/05 above.
- **No custom crypto in production**: dev IdP = `oidc-provider` (certified), `jose`, `@simplewebauthn/server`; `crypto` only for CSPRNG codes, salted HMAC of OTPs, constant-time compare and the audit hash chain. Production uses a managed IdP; `apps/dev-idp` refuses to start when `NODE_ENV=production`.
- **New token claims (additive, none clinical)**: `acr`, `amr`, `auth_time` (KA-10); `kx_orgs` only with scope `kx_org` (KA-09); `act` on guardian tokens (KA-06). All are in `accessTokenClaims`; `ka06`/`ka09`/`ka10` tests assert the allow-list and `forbiddenClaims` for every token type.
- **Messaging is mocked** (CLAUDE.md founder decision): OTP/invitation/notification messages go to the log and the DB dev inbox `GET /dev/inbox` (`src/notify.ts`, `dev-inbox.test.ts`). Real WhatsApp/SMS wiring = NEEDS_HUMAN provider go-live.
- **No tax-authority reporting**: `test/no-tax-authority.node.test.ts` fails if source/config/infra references ETA / e-invoice / e-receipt / ZATCA submission.
- **Events** `guardian.link.changed`, `membership.changed`, `account.merged` are defined additively in `kiorex-contracts` 1.2.0 and conformance-checked by `events-contract.test.ts` (skipped when the sibling repo is absent). Dev transport = `event_outbox` + `GET /dev/events`; production delivery transport (back-channel-style push vs. polling) is an open integration decision.
- **ADR-023/025**: `account.provider_sso` is a flag (capability, ships ON); `account.passkeys` is now the launch-locked umbrella of three surface flags (`account.passkey_signin`, `account.stepup_alt_factors`, `account.totp_first_factor`), all OFF everywhere until the founder records the gate; OTP rate limits/lockout are safety controls, never flags.
