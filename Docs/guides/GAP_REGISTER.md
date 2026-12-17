# Gap register: planned, disabled or not shipped (never written as instructions)

Status: no guide in this folder tells a reader to use anything listed here. A public repository cannot hold a truly private register, so entries are limited to "feature not found in the shipped UI at the commit named in the matrix"; no findings or internal URLs.

| Area | Item | What the code shows at the pinned commit | Owner for a future guide |
|---|---|---|---|
| Provider acquisition | Branch configuration | No branch-configuration step in the `/apply` flow | KFB-ACCOUNT-MOBILE after product ships |
| Provider acquisition | Appeal of a rejection, first operational day, agreement signing, payment tasks | Status page lists needs/resubmit/withdraw only | same |
| Provider acquisition | Marketplace provider surfaces (listings, availability sync, bookings, referrals) | Not in the application feature folder | marketplace programme |
| Provider acquisition | fr/es labels for `/apply` | Only ar and en are shipped; guides fall back to English labels with a localized note | product team (see requests.md) |
| Passport | Account recovery beyond e-mail verification | No dedicated recovery journey page | product team |
| Passport | Family, linked accounts, privacy, connected apps pages | Rows exist in the action inventory; no guide written yet (listed as uncovered in `matrix/coverage.json`) | KFB-ACCOUNT-MOBILE next wave |
| Passport | Internal review screens | Excluded by rule; never in provider articles | n/a |
| Owner / finance | Pause, cancel plan | No shipped button on the plan page | KFB-CLINIC / billing |
| Owner / finance | Top-up, balance sufficiency, trials, pricing page, refunds UI, reconciliation | Not in plan-billing or credit pages | billing |
| Owner / finance | Branded invoice creation | Clinic area | KFB-CLINIC |
| Owner / finance | Kiorly Pay terminals, Tap to Pay, NearPay | Not verified enabled; only the mobile desk-pay link/QR/cash flow is guided, with its flag | KFB-LAB-RAD / KFB-DENTAL-PHARM |
| Owner / finance | Messaging templates and delivery-failure views, reports/exports, Digital Twin navigation | Not found in the scoped surfaces | respective product siblings |
| Migration Hub | Mapping, duplicate review, preview, exceptions, reconciliation, recovery/rollback UI | The `/migration` wizard is a planning intake only; real import lives in the Clinic import wizard. The guide says so and promises no source support | KFB-CLINIC |
| Business mobile | Onboarding (credential capture, accept invite) screens | Behind the staff-onboarding feature flag (off unless the build sets it); no guide until enabled | KFB-ACCOUNT-MOBILE |
| Business mobile | Vertical module routes (clinic, dental, lab, pharmacy, radiology, surgery, agency, pro) | Counted in `bm-verticals` inventory and handed off to sibling programmes | KFB-CLINIC / DENTAL-PHARM / LAB-RAD |

## Capture blockers (exact)

1. Passport web: the local dev IdP does not start in this checkout; `@kiorly/locale` (a workspace package from the private monorepo) is not installed (`ERR_MODULE_NOT_FOUND`). The capture spec `tools/guides/capture/capture.spec.ts` is committed but UNRUN. A private Docker Postgres was started for the attempt and removed afterwards.
2. Marketplace `/apply` and Clinic `/plan`, `/credit`, `/migration`: need their API plus database; not attempted in this worktree.
3. Business mobile native: no `ios/` project, no installed `node_modules`, no `.app` build in this worktree, so `xcrun simctl` has nothing to install. Resized web screenshots would not count and none are included.

Every guide therefore carries `lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN`. No screenshot is claimed.
