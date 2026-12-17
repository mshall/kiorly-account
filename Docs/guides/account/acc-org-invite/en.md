---
guideId: acc-org-invite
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

# Invite a teammate to your organisation

## 1. Outcome, who and result

- **Who:** The organisation owner or an admin.
- **Result:** Your teammate has a pending invitation. You can see it, and withdraw it, under Sent invitations.

Invite staff by their mobile number and a role hint. The person accepts from their own Kiorly Passport (guide acc-org-accept).

## 2. Where to start

- **Navigation:** **Organisations** › **Manage members**
- **Open directly:** `/account/orgs`
- **On a phone:** Works in a phone browser. Inviting is not available inside the Kiorly for Business app.

## 3. Before you begin

- You are the owner or an admin of an active organisation. Other members do not see **Manage members**.
- The teammate has, or will create, a Kiorly Passport with that mobile number.
- The mobile number is in international format.

## 4. Steps

1. Open **Organisations**.
2. Select **Manage members**.
3. In **Their mobile number**, enter the teammate’s mobile number in international format.
4. In **Role hint**, choose the role that matches their job (the hint under each role explains it).
5. Select **Send invitation**.
6. Select **Revoke**. _(If an invitation you sent is still pending)_
7. In the confirmation window, select **Revoke**. _(If an invitation you sent is still pending)_

## 5. When your screen differs

- **No pending invitation?** Steps 6 and 7 do not apply. Accepted, expired and revoked invitations show a status and no **Revoke** button.
- **Not an owner or admin?** The **Manage members** button is not shown to you. Ask an owner or admin to invite for you.

## 6. What you should see

You see **Invitation sent by mock WhatsApp.** and a new row under **Sent invitations** with status **Pending**. The message text names the delivery channel of the environment you are in; do not rely on it as proof the person received it.

## 7. Correct, cancel or reverse

- To withdraw it, use steps 6 and 7. You see **Invitation revoked.** and the status becomes **Revoked**; the person can no longer use it.
- You can send a new invitation afterwards.

## 8. Common problems

- **What you see:** **Enter a mobile number in international format, for example +201000000001.**
  - **Likely reason:** The number is not in international format.
  - **Safe next step:** Add the country code with a plus sign and try again.
- **What you see:** **Only an owner can invite an owner.**
  - **Likely reason:** Only an owner can invite someone as an owner.
  - **Safe next step:** Choose a different role, or ask an owner to send it.
- **What you see:** **You are already a member.**
  - **Likely reason:** That person is already a member.
  - **Safe next step:** Open the member list to change their role instead (guide acc-org-members).

## 9. Related, FAQ and feedback

- Accept an invitation (guide acc-org-accept).
- Change a role or remove a member (guide acc-org-members).

**Does the invitation give access to every branch?**

It gives a role hint on the organisation. What each person can do inside a product is set in that product.

**Last verified:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Content status:** AUTHORED_UNREVIEWED, NEEDS_NATIVE_REVIEW  
**Feedback:** Tell us if this page did not match your screen (page title and the step number are enough).
