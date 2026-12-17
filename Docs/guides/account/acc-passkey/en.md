---
guideId: acc-passkey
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

# Add or remove a passkey

## 1. Outcome, who and result

- **Who:** Anyone with a Kiorly Passport account, on a device that supports passkeys.
- **Result:** A passkey is saved to your account (or removed from it).

A passkey lets you sign in with your fingerprint, face or device PIN instead of waiting for a code. Use this page to add one or remove one you no longer use.

## 2. Where to start

- **Navigation:** **Security**
- **Open directly:** `/account/security`
- **On a phone:** The same page works in a phone browser. Passkey support depends on the phone and browser.

## 3. Before you begin

- You are signed in to Kiorly Passport.
- Your browser and device support passkeys. If not, the page says so and shows no add button.
- To remove a passkey, keep another way to sign in (a code sent to your mobile number still works).

## 4. Steps

1. Open **Security**.
2. Select **Add a passkey**. _(If your device supports passkeys)_
3. Follow the prompt from your device: fingerprint, face or device PIN. Wait for the page to confirm. _(If your device supports passkeys)_
4. Select **Remove**. _(If you already have a passkey listed)_
5. In the confirmation window, select **Remove**. _(If you already have a passkey listed)_

## 5. When your screen differs

- **No add button?** Your browser or device does not support passkeys, or **Passkeys are temporarily unavailable.** is shown. Steps 2 and 3 do not apply; you cannot add a passkey from this device.
- **List is empty?** You see **No passkeys yet.** Steps 4 and 5 do not apply.

## 6. What you should see

After adding: **Passkey added.** and the new passkey appears in the list. After removing: **Passkey removed.** and it disappears from the list.

## 7. Correct, cancel or reverse

- A removed passkey cannot be restored. Add it again with **Add a passkey**.
- If you close the device prompt, you see **The passkey was not added.** Nothing was changed; start again from step 2.

## 8. Common problems

- **What you see:** **This browser or device does not support passkeys.**
  - **Likely reason:** This browser or device cannot create passkeys.
  - **Safe next step:** Use a different browser or device, or keep signing in with the code sent to your mobile number.
- **What you see:** **Passkeys are temporarily unavailable.**
  - **Likely reason:** The server has passkeys switched off for now.
  - **Safe next step:** Try again later. Your existing sign-in methods are not affected.
- **What you see:** **The passkey was not added.**
  - **Likely reason:** The device prompt was closed or timed out.
  - **Safe next step:** Try **Add a passkey** again and finish the prompt.

## 9. Related, FAQ and feedback

- Turn on an authenticator app (guide acc-totp).
- See and end sessions (guide acc-sessions).

**Does Kiorly store my fingerprint?**

The page says passkeys never leave your device. Your fingerprint or face stays with your device.

**Last verified:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
