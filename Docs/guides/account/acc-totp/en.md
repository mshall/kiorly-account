---
guideId: acc-totp
locale: en
dir: ltr
product: kiorly-passport
area: account
device: web
riskTier: high
status: [AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-account@db80c88
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Turn the authenticator app on or off

## 1. Outcome, who and result

- **Who:** Any account holder. Some roles or organisation policies require it to stay on.
- **Result:** Two-step verification with an authenticator app is on (or off) for your account.

An authenticator app adds a second check when you sign in. Use this page to set it up, or to turn it off if your role allows.

## 2. Where to start

- **Navigation:** **Security** › **Authenticator app (two-step verification)**
- **Open directly:** `/account/security`
- **On a phone:** Works in a phone browser. Keep the authenticator app on the same phone or another device you can read.

## 3. Before you begin

- You are signed in to Kiorly Passport.
- An authenticator app is installed on a phone or other device.
- To turn it off you can complete a fresh verification (a step-up page opens first).

## 4. Steps

1. Open **Security**.
2. Select **Set up**. _(If the authenticator app is off)_
3. In your authenticator app, scan the QR code shown, or type the setup key it shows. _(If the authenticator app is off)_
4. In **Authenticator code**, enter the 6-digit code your authenticator app shows now. _(If the authenticator app is off)_
5. Select **Confirm and turn on**. _(If the authenticator app is off)_

## 5. When your screen differs

- **It is already on?** You see **Authenticator app is on.** Steps 2 to 5 do not apply.
- **Your role or organisation requires it?** You see **Your role requires two-step verification, so it cannot be turned off.** or **Your organisation requires two-step verification, so it cannot be turned off.** There is no turn-off button, so steps 6 and 7 do not apply.

## 6. What you should see

After setting up: **Authenticator app turned on.** and the card shows **Authenticator app is on.** After turning off: **Authenticator app turned off.** and the card shows **Authenticator app is off.**

## 7. Correct, cancel or reverse

- To undo setting up, turn it off (only if not required).
- To undo turning off, set it up again from step 2. You need a new setup because the old one is gone.

## 8. Common problems

- **What you see:** The code is not accepted
  - **Likely reason:** The code expired (they change every 30 seconds) or the phone clock is wrong.
  - **Safe next step:** Wait for a new code, check the phone time is automatic, and enter it again.
- **What you see:** **Two-step verification is required for your account. Set it up now, or you will be guided through it at your next sign-in.**
  - **Likely reason:** Your account must have two-step verification.
  - **Safe next step:** Set it up now from step 2; you will otherwise be guided at your next sign-in.

## 9. Related, FAQ and feedback

- Add or remove a passkey (guide acc-passkey).

**I lost my phone with the authenticator app.**

Ask your organisation owner or Kiorly support for help. This page cannot reset it without a fresh verification.

**Last verified:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
