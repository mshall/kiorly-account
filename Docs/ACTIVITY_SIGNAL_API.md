# R11-04 — Passport Activity Signal API (signed internal)

Evidence: **BUILT / FIXTURE_TESTED** (capture + signed batch read + negative HMAC/replay).  
Production activation of **real customer** activity: **BLOCKED_FOUNDER (FA-18)** — Cognito default; Keycloak cutover OFF. Hosted PASS **not** claimed.

## Purpose

Authoritative, privacy-minimized org activity signals for Control Center / Marketplace Provider 360:

| Signal | Meaning |
|---|---|
| `lastSuccessfulAuthAt` | Last successful **interactive** authentication attributed to an **actual** org context |
| `lastInteractiveSessionAt` | Last interactive product session for that org |
| `lastMeaningfulUsageAt` | Last meaningful operational usage (excludes refresh / health / poll / M2M / passive sync / background) |

Capture never fans out to every org the user belongs to — only the **actual** organization + authorized product context (and verified workforce membership id when present).

## Endpoints (`/api/v1/internal/activity/*`)

Service authentication: HMAC headers (no end-user bearer required).

| Method | Path | Role |
|---|---|---|
| GET | `/health` | Liveness for the Activity door |
| POST | `/capture` | Record one privacy-minimized event |
| POST | `/orgs/batch` | Bounded batch read (max 50 orgRefs) |
| POST | `/retention/prune` | Audit retention hook (synthetic-safe) |

### HMAC

Canonical string:

```
${timestamp}\n${nonce}\n${METHOD}\n${path}\n${sha256Hex(body)}
```

Signature: `base64url(HMAC-SHA256(secret, canonical))`.

Headers: `x-kiorly-service`, `x-kiorly-timestamp`, `x-kiorly-nonce`, `x-kiorly-signature`.

Service keys: `KX_ACTIVITY_SERVICE_KEYS` JSON map (falls back to `KX_IDP_SERVICE_KEYS`). Replay: nonce cache + ±5 minute skew.

### kx-test injection (no committed values)

Hosted Test reads Passport env from the existing host render, not from GitHub Actions:

1. Founder/operator stores a **flat JSON bag** in Secrets Manager `/kx/test/passport` (same bag as `KX_COOKIE_KEYS` / `KX_CLIENT_OVERRIDES_JSON`).
2. `kx-render-env.sh` copies every string key into `/opt/kx/env/passport.env`.
3. Compose `passport` loads that file. After a bag change, re-render (deploy or host env refresh) so the container restarts.

Put **one** of these keys in the bag (JSON object of service id → HMAC secret). Prefer the dedicated activity map:

```json
{ "KX_ACTIVITY_SERVICE_KEYS": "{\"kiorly-marketplace\":\"<operator-generated HMAC secret>\"}" }
```

Fallback: `KX_IDP_SERVICE_KEYS` with the same shape. Marketplace must hold the matching secret as `KX_SECRET_PASSPORT_ACTIVITY_MARKETPLACE_SERVICE` in `/kx/test/platform`. Never commit either value. Missing both keys keeps `GET /api/v1/internal/activity/health` at **503** `ACTIVITY_SERVICE_KEYS_NOT_CONFIGURED`. FA-18 live cutover stays OFF; Cognito remains default.

Optional `Authorization: Bearer` → operator role check (`platform_owner` / `super_admin` / `identity_provider_steward` / `ops_admin`).

### Contract

Schema: `kiorly.activity-signal.v1` (aligned with Marketplace ActivitySignalPort DTO).

### Synthetic vs FA-18

- Until `PASSPORT_ACTIVITY_LIVE_CUTOVER=true`, only **synthetic** org refs (`synth-*`, `synthetic:`, `fixture-`) may be captured or returned as AVAILABLE.
- Non-synthetic org refs are refused on capture (`403 BLOCKED_FOUNDER_FA18_SYNTHETIC_ONLY`) and listed in batch `missing` (never fake zeros as inactive).

## Local capture hook

`workspace.selected` records `INTERACTIVE_SESSION` for that workspace’s **org_id + product only**.

## Residuals

| Residual | Evidence |
|---|---|
| FA-18 production cutover for real customer activity | **BLOCKED_FOUNDER** |
| Historical backfill | Out of scope |
| Multi-instance nonce store (Redis) | Residual (in-process cache today) |

## Tests

- `activity-contract.unit.test.ts` — coverage + meaningful-kind exclusions + synthetic org gate
- `activity-hmac.unit.test.ts` — sign/verify + skew + replay
- `activity-keys.unit.test.ts` — `KX_ACTIVITY_SERVICE_KEYS` parse + `KX_IDP_SERVICE_KEYS` fallback
- `activity-api.int.test.ts` — capture + batch + negative auth/replay + org-context isolation
