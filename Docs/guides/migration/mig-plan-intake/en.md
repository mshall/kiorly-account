---
guideId: mig-plan-intake
locale: en
dir: ltr
product: kiorly-migration-hub (entry point in Kiorly Clinic web)
area: migration
device: web
riskTier: high
status: [AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Plan a data migration with the migration wizard

## 1. Outcome, who and result

- **Who:** Owners and managers who want to move patient, appointment, billing or stock data from another system to Kiorly for Business.
- **Result:** A planning request is captured and a Migration Hub specialist follows up. No data is moved by this wizard.

The wizard records what you use today and what you want to move, plus your authorisation notice. It is a planning intake. It does not upload files, map fields, review duplicates or run a preview of your data, and it does not reverse a migration.

## 2. Where to start

- **Navigation:** **Migration wizard**
- **Open directly:** `/migration`
- **On a phone:** Works in a phone browser; use a larger screen for long answers.

## 3. Before you begin

- You know the name of your current software (or that it is paper or a spreadsheet).
- You are authorised to speak for the organisation. Real data access later needs a signed processing arrangement.
- Do not upload patient databases here. The page says specialists handle secure extraction after authorisation.

## 4. Steps

1. Open **Migration wizard**.
2. In **Business type**, choose the kind of business you are migrating.
3. Select **Next**.
4. In **Current software**, enter the vendor or product name, and the version if you know it.
5. Select **Next**.
6. In **Environment**, choose where the system runs today (choose **Not sure yet** if unsure).
7. Select **Next**.
8. In **Migration method**, choose how you could lawfully get the data later, for example **Official export files**.
9. Select **Next**.
10. Select **Migration scope** to turn it on for each kind of data in the first wave, for example **Patient demographics**.
11. Select **Next**.
12. Select **I confirm the organization authorizes a planning assessment and understands that real data access requires a signed processing arrangement before extraction.** to turn it on, to confirm the organisation authorises a planning assessment.
13. Select **Next**.
14. In **Contact name**, enter your contact name (and phone if you want a call back).
15. Select **Next**.
16. The agent download is only a disabled placeholder. Read it and continue; nothing is installed from this page.
17. Select **Next**.
18. Select **Next**.
19. Select **Next**.
20. In **Preferred cutover window (date)**, enter a preferred date for specialist follow-up or cutover planning.
21. Select **Next**.

## 5. When your screen differs

- **Banner says Migration Hub is not enabled?** You see **Migration Hub is not enabled yet (clinic.migration_hub_v1). You can still complete this planning wizard; live extraction stays off.** The wizard still records your plan, but live extraction stays off.
- **Need mapping, duplicate review or a data preview?** These are not in this wizard. The mapping step only points to **Open import wizard** for file imports, and clinical and financial fields need validation. Which of your sources can be read is decided by a specialist; the page makes no promise that every source or format is supported.
- **Fields not filled?** The Next button stays off until the current step is complete (for example software name, scope, the authorisation tick, contact name, schedule date).

## 6. What you should see

The last step says **Planning request captured. A Migration Hub specialist will follow up. Marketplace remains optional; no patient DB was uploaded here.** and offers **Back to Kiorly Switch**.

## 7. Correct, cancel or reverse

- Use **Back** to change an earlier answer before the last step.
- Nothing is written to your data and nothing is installed, so there is nothing to reverse. After the specialist follows up, any real migration has its own approval and cannot be assumed to be reversible.

## 8. Common problems

- **What you see:** The wizard says Migration Hub is not enabled
  - **Likely reason:** The feature flag is off in this environment.
  - **Safe next step:** Complete the planning anyway or contact Kiorly support; do not send patient files by other means.
- **What you see:** The next button will not enable
  - **Likely reason:** A required answer is missing.
  - **Safe next step:** Fill the field on the current step (software name, contact name, or the authorisation tick).
- **What you see:** No call back
  - **Likely reason:** Only a planning request was captured; no live job exists.
  - **Safe next step:** Contact Kiorly support with the contact name you entered.

## 9. Related, FAQ and feedback

- Create or manage your organisation (guide acc-org-create).
- Apply to join as a provider (guide prov-apply-setup).

**Does migration turn on the Kiorly marketplace?**

No. The page says marketplace is not auto-enabled by migration; listing stays optional.

**Last verified:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
