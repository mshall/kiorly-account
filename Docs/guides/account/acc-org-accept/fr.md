---
guideId: acc-org-accept
locale: fr
dir: ltr
product: kiorly-passport
area: account
device: web
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-account@db80c88
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Accepter ou refuser une invitation à une organisation

## 1. Résultat, public et issue

- **Pour qui:** Un collègue qui a reçu une invitation.
- **Résultat:** Vous rejoignez l’organisation, ou l’invitation est refusée.

Les invitations envoyées à votre numéro mobile vérifié apparaissent sur la page Organisations. Si l’on vous a donné un code d’invitation, vous pouvez le saisir.

## 2. Où commencer

- **Chemin:** **Établissements** › **Invitations**
- **Ouvrir directement:** `/account/orgs`
- **Sur téléphone:** Fonctionne dans le navigateur d’un téléphone.

## 3. Avant de commencer

- Vous êtes connecté avec le Kiorly Passport qui possède le numéro invité.
- L’invitation n’a pas expiré et n’a pas été retirée.

## 4. Étapes

1. Ouvrez **Établissements**.
2. Sélectionnez **Accepter**. _(Si l’invitation figure sous Invitations)_
3. Dans **Code d’invitation**, saisissez le code d’invitation reçu (au moins 16 caractères). _(Si vous avez un code d’invitation à la place)_
4. Sélectionnez **Accepter l’invitation**. _(Si vous avez un code d’invitation à la place)_
5. Sélectionnez **Refuser**. _(Si vous ne souhaitez pas rejoindre)_

## 5. Si votre écran est différent

- **L’invitation est listée ?** Faites l’étape 2 (ou 5 pour refuser). Les étapes 3 et 4 ne s’appliquent pas.
- **Seulement un code ?** Faites les étapes 3 et 4. Le bouton reste inactif tant que le code est trop court.

## 6. Ce que vous devez voir

Vous voyez **Vous avez rejoint l’établissement.** et l’organisation apparaît sous **Établissements**. Après un refus, vous voyez **Invitation refusée.**

## 7. Corriger, annuler ou revenir en arrière

- Pour quitter plus tard, utilisez **Quitter l’établissement** sur la carte de l’organisation (guide acc-org-members).
- Une invitation refusée ne peut pas être rouverte ; demandez au propriétaire d’en envoyer une nouvelle.

## 8. Problèmes courants

- **Ce que vous voyez:** **Cette invitation a expiré.**
  - **Raison probable:** L’invitation a dépassé sa date d’expiration.
  - **Prochaine étape sûre:** Demandez au propriétaire ou à l’administrateur d’en envoyer une nouvelle.
- **Ce que vous voyez:** **Cette invitation a été envoyée à un autre numéro.**
  - **Raison probable:** Vous êtes connecté avec un autre Passport que le numéro invité.
  - **Prochaine étape sûre:** Connectez-vous avec le Passport qui possède le numéro mobile invité.
- **Ce que vous voyez:** **Cette invitation a été retirée.**
  - **Raison probable:** L’expéditeur a retiré l’invitation.
  - **Prochaine étape sûre:** Demandez-lui d’en envoyer une nouvelle si c’était une erreur.

## 9. Voir aussi, FAQ et retours

- Inviter un collègue (guide acc-org-invite).
- Changer d’espace de travail (guide acc-workspace).

**Ai-je accès aux données des patients en acceptant ?**

Rejoindre donne une indication de rôle sur l’organisation. Ce que vous pouvez ouvrir dans chaque produit se règle dans ce produit.

**Dernière vérification:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
