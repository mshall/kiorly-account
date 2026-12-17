---
guideId: fin-renewal
locale: en
dir: ltr
product: kiorly-clinic-web
area: owner-finance
device: web
riskTier: high
status: [AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Turn automatic renewal on or off (and what happens if a renewal fails)

## 1. Outcome, who and result

- **Who:** Owners, group admins and clinic admins.
- **Result:** Your plan renews on its own (on) or ends on the date shown and moves to the free plan (off).

Automatic renewal charges your saved card at the end of each period. Turning it off keeps your plan until the end date, then moves the organisation to the free plan. Nothing is deleted.

## 2. Where to start

- **Navigation:** **Plan and subscription** › **Automatic renewal**
- **Open directly:** `/plan`
- **On a phone:** Do this on the web page; the app does not manage plans.

## 3. Before you begin

- You are the owner, group admin or clinic admin. Otherwise you see **Only the organization owner or an admin can change renewal.**
- The switch is not locked. If support set it you see **Set to ON by Kiorly support. Contact support to change it.** or **Set to OFF by Kiorly support. Contact support to change it.**
- Read what changes on the free plan before you turn it off.

## 4. Steps

1. Open **Plan and subscription**.
2. Select **Automatic renewal** to turn it off (or on).
3. Select **I understand that my plan moves to the free plan on {{date}}.** to turn it on, to confirm you understand the plan moves to the free plan on the date shown. _(If you are turning renewal off)_
4. In the confirmation window, select **Turn off renewal**. _(If you are turning renewal off)_

## 5. When your screen differs

- **Turning it on?** Steps 3 and 4 do not apply. The switch changes at once and the saved card is charged at the next renewal.
- **Payment overdue?** The status shows **Payment overdue**. Kiorly retries and reminds you; after the grace days shown the organisation moves to the free plan and nothing is locked or deleted. Add or change the card to fix it (guide fin-plan-upgrade). Do not pay twice: check **Invoice history** first.
- **Plan already ended?** You see **You are on the free plan. Upgrade to bring back more features.** There is nothing to turn off.

## 6. What you should see

You see **Automatic renewal is off.** (off) or **Automatic renewal is on.** (on), and the line under the switch changes to say when the plan ends or renews.

## 7. Correct, cancel or reverse

- Turn renewal back on with the same switch before the end date.
- After the plan has moved to the free plan, upgrade again (guide fin-plan-upgrade); features you lost return in full.

## 8. Common problems

- **What you see:** **Set to ON by Kiorly support. Contact support to change it.**
  - **Likely reason:** Kiorly support fixed the setting.
  - **Safe next step:** Contact Kiorly support to change it.
- **What you see:** **Only the organization owner or an admin can change renewal.**
  - **Likely reason:** Your account is not the owner or an admin.
  - **Safe next step:** Ask the owner or an admin to change it.
- **What you see:** The invoice list shows Due after a renewal
  - **Likely reason:** The charge may still be processing or failed.
  - **Safe next step:** Wait for the status to settle and check **Invoice history**; contact Kiorly support before paying again.

## 9. Related, FAQ and feedback

- See your plan and upgrade (guide fin-plan-upgrade).
- Kiorly credit (guide fin-credit).

**Is there a refund button?**

Not on this page. Refunds and reconciliation are handled by Kiorly support; send them the invoice number.

**Last verified:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
