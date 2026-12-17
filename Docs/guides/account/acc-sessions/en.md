---
guideId: acc-sessions
locale: en
dir: ltr
product: kiorly-passport
area: account
device: web
riskTier: medium
status: [AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-account@db80c88
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# See where you are signed in and sign a session out

## 1. Outcome, who and result

- **Who:** Any signed-in account holder.
- **Result:** A device you no longer trust is signed out of every Kiorly app.

The Sessions card lists the devices and apps where your account is signed in. End one session, or all the others at once.

## 2. Where to start

- **Navigation:** **Security** › **Active sessions**
- **Open directly:** `/account/security`
- **On a phone:** Works in a phone browser. In the Kiorly for Business app, use Devices and sessions instead (guide bm-devices).

## 3. Before you begin

- You are signed in to Kiorly Passport.
- At least one other session is listed. Your own session is marked and cannot be ended here.

## 4. Steps

1. Open **Security**.
2. Select **Sign out**. _(If at least one other session is listed)_
3. In the confirmation window, select **Sign out**. _(If at least one other session is listed)_
4. Select **Sign out all other sessions**. _(If at least one other session is listed)_

## 5. When your screen differs

- **Only your own session is listed?** No sign-out buttons appear. Steps 2 to 4 do not apply; the list shows **This session** only.

## 6. What you should see

You see **Session signed out.** (one session) or **All other sessions signed out.** (all others). The ended sessions leave the list.

## 7. Correct, cancel or reverse

- A signed-out session cannot be restored. The person or device signs in again with their normal method.
- If you did not recognise a session, also change how you sign in: add a passkey or turn on the authenticator app (guides acc-passkey, acc-totp).

## 8. Common problems

- **What you see:** **No sessions.**
  - **Likely reason:** The list could not find any session records.
  - **Safe next step:** Reload the page. If it stays empty, sign out and sign in again.
- **What you see:** A session you ended is still listed
  - **Likely reason:** The list had not refreshed yet.
  - **Safe next step:** Reload the page; if it is still there, repeat step 2 once.

## 9. Related, FAQ and feedback

- Add or remove a passkey (guide acc-passkey).
- Devices and sessions in the business app (guide bm-devices).

**Does this sign me out too?**

No. Your own session is marked **This session** and stays signed in.

**Last verified:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
