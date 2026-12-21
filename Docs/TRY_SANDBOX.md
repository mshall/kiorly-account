# Business /try/ sandbox depth (V4-P1-CONV)

Evidence label: **LOCALLY_PROVEN** (unit + jsdom mount; no money movement, no external delivery, no production).

| Claim | Label | Pointer |
|---|---|---|
| Isolated synthetic sandbox tenant per prospect (`SYN-TENANT-…`) | **LOCALLY_PROVEN** | `apps/kiorly-site/src/guided-sandbox.ts` |
| Resumable sector picks in `sessionStorage` with 24h TTL + cleanup/reset hooks | **LOCALLY_PROVEN** | `restoreTenant` / `cleanupExpired` / `resetSector` / `resetTenant` |
| Role switching restricted to demo personas | **LOCALLY_PROVEN** | `DEMO_PERSONAS` + `switchPersona` |
| Quotas (48 steps / 24 resets) enforced locally | **LOCALLY_PROVEN** | `SANDBOX_MAX_STEPS` / `SANDBOX_MAX_RESETS` |
| External delivery and real payments hard-off | **LOCALLY_PROVEN** | `SANDBOX_FLAGS`, `canDispatchExternalDelivery`, `canChargeRealPayment` |
| Conversion copies only allowlisted `module` / `type` / `product` | **LOCALLY_PROVEN** | `conversionConfig` / `filterConversionPayload` |
| Live courier / PSP / paid trial | **Not claimed** | Disabled in sandbox; requires real services |
| Hosted multi-prospect server-side tenants | **Not claimed** | Browser-local fixture only |

## Already present before this slice

- Six-sector guided state machine (`guided.ts` / `guided-ops.ts`) with fictitious people and amounts.
- Sector isolation of picks (`validPicks` / `switchTask`).
- Preview labelling, clinic receipt (T25), payment choose idempotency.
- Conversion CTA already pointed at `/request-demo/?module&type&product` via `TASK_JOIN`.
- No network from the interactive preview (e2e asserts non-GET empty).

## Added in this slice

- Prospect sandbox tenant module with resume, TTL, quotas, demo personas, guards, conversion allowlist filter.
- UI chrome on `/ar|en/try/` (tenant id, persona select, guard copy, wipe).
- Regression tests in `apps/kiorly-site/test/guided-sandbox.test.ts`; e2e resume + guard attributes.

## Constraints

- Synthetic only. No MH. No invented catalogue prices (money figures stay the existing task fixtures).
- Brand host debt (`kiorly` in connect-src / endpoints) is out of scope here (see Business plans-host work).

## How to verify

```bash
npx vitest run apps/kiorly-site/test/guided-sandbox.test.ts apps/kiorly-site/test/guided.test.ts apps/kiorly-site/test/guided-mount.test.ts
```
