# Identity verification (V5 P0)

This is **verification of required cases with runner evidence**, not a Keycloak production cutover (open PR #64 stays unmerged).

## Sources of truth

| File | Role |
|---|---|
| `config/identity-required-cases.json` | Versioned required-case **manifest** per gate (`local`, `aws-test`, `post-deploy`, `pilot`, `production`). Independent of test output. Production gate is **locked**. |
| `config/identity-scope-rules.json` | Reviewed **non-applicability** only. A result row cannot mark a case N/A. |
| `config/placement.json` | **One** placement contract. TEST (all markets) = AWS `eu-central-1` / `990597228737`. EG prod = Huawei Cairo `af-north-1` disabled. AE = AWS `me-central-1` disabled. SA = deny until approved. |
| `config/kiorly-aliases.json` | Kiorly host inventory (owner, reason, retirement). `passport.test.kiorly.com` is **retired** — no new users. |
| `Docs/KEYCLOAK_ACCEPTANCE.json` | Historical **output** (5 PASS / 13 NOT RUN / 2 BLOCKED). Must **fail** `identity verify`. |
| `config/identity-k-suite.json` | Canonical **K01–K20** map onto existing local identity/OIDC/OTP/passkey/placement tests. `LOCAL_FIXTURE_MAPPED` or `NOT_APPLICABLE_LOCAL`. **Never** AWS TEST PASS. Not runner evidence. |
| `Docs/CLIENT_COVERAGE.md` | Generated client × env inventory (`npm run identity:clients`). Not evidence. |

## Commands

```bash
npx tsx scripts/identity.ts status --env aws-test --market EG --report Docs/KEYCLOAK_ACCEPTANCE.json
npx tsx scripts/identity.ts verify --env aws-test --market EG --report <evidence.json> --digest <pin> --sha <git> --run-id <id>
```

- `status` is read-only (exit 0 after a valid parse of flags / placement).
- `verify` requires **exactly one valid PASS** per required case whose evidence matches digest, git SHA, env, market, and run ID. Missing, stale, malformed, duplicate PASS, NOT RUN, BLOCKED, or FAIL → incomplete, **exit 1**.
- Isolated AWS TEST verify does not consult production apply (production apply stays locked and must not block TEST verify).
- `deploy` is TEST-only and does **not** apply. A BLOCKED deploy is not a verify PASS.

No AI. No real OTP. No secrets printed. No production apply.

The K-suite map is a **pointer** to existing fixtures. A `LOCAL_FIXTURE_MAPPED` row is not `identity verify` PASS. `npm run test:identity` does not execute the mapped vitest harnesses (OTP/passkey/OIDC stay in `npm test`).

## Tests

```bash
npm run test:identity
```
