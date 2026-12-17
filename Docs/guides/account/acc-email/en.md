---
guideId: acc-email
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

# Add, confirm or remove your e-mail address

## 1. Outcome, who and result

- **Who:** Any account holder who wants an e-mail address on the account (optional).
- **Result:** Your e-mail is confirmed on the account, or removed from it.

An e-mail address is optional. Confirming it with a 6-digit code links it to your account, which gives you another contact option for account messages. This guide does not describe sign-in by e-mail; use the mobile-number code or a passkey for that.

## 2. Where to start

- **Navigation:** **Security** › **E-mail address (optional)**
- **Open directly:** `/account/security`
- **On a phone:** Works in a phone browser.

## 3. Before you begin

- You are signed in to Kiorly Passport.
- You can open the mailbox you are adding. The code expires after 10 minutes.

## 4. Steps

1. Open **Security**.
2. In **E-mail address**, enter your e-mail address. _(If no confirmed e-mail is on the account)_
3. Select **Send code**. _(If no confirmed e-mail is on the account)_
4. In **E-mail code**, enter the 6-digit code from the e-mail. _(If no confirmed e-mail is on the account)_
5. Select **Confirm e-mail**. _(If no confirmed e-mail is on the account)_

## 5. When your screen differs

- **A code was already sent?** You see **A code was sent to your address a moment ago. Enter it below, or use another address to get a new one.** Do step 4, or choose **Use another address** / **Send a new code** to restart.
- **An e-mail is already confirmed?** Steps 2 to 5 do not apply. Only **Remove e-mail** (steps 6 and 7) is available.

## 6. What you should see

After confirming: **E-mail confirmed.** After removing: **E-mail removed.**

## 7. Correct, cancel or reverse

- Remove a wrong address with steps 6 and 7, then add the right one.
- Removal only unlinks the address; you can add it again later.

## 8. Common problems

- **What you see:** **Enter a valid e-mail address.**
  - **Likely reason:** The address is not valid.
  - **Safe next step:** Check spelling and try again.
- **What you see:** **This e-mail address is already verified on another account.**
  - **Likely reason:** Another account already uses that address.
  - **Safe next step:** Use a different address; do not try to take over another account.
- **What you see:** **That code is not right.**
  - **Likely reason:** The code is wrong or expired.
  - **Safe next step:** Choose **Send a new code** and use the newest code.
- **What you see:** **A code was sent a moment ago. Wait a minute before asking for another.**
  - **Likely reason:** A new code was requested too quickly.
  - **Safe next step:** Wait a minute, then try again.

## 9. Related, FAQ and feedback

- Add or remove a passkey (guide acc-passkey).
- Turn on an authenticator app (guide acc-totp).

**I did not get the e-mail.**

Check the spam folder and the spelling, wait a minute, then choose Send a new code. In test environments messages go to a development inbox, not a real mailbox.

**Last verified:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
