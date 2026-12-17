---
guideId: acc-org-invite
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

# Inviter un collègue dans votre organisation

## 1. Résultat, public et issue

- **Pour qui:** Le propriétaire de l’organisation ou un administrateur.
- **Résultat:** Votre collègue a une invitation en attente. Vous la voyez, et pouvez la retirer, sous Invitations envoyées.

Invitez le personnel par son numéro mobile et une indication de rôle. La personne accepte depuis son propre Kiorly Passport (guide acc-org-accept).

## 2. Où commencer

- **Chemin:** **Établissements** › **Gérer les membres**
- **Ouvrir directement:** `/account/orgs`
- **Sur téléphone:** Fonctionne dans le navigateur d’un téléphone. L’envoi d’invitations n’est pas disponible dans l’application Kiorly for Business.

## 3. Avant de commencer

- Vous êtes propriétaire ou administrateur d’une organisation active. Les autres membres ne voient pas **Gérer les membres**.
- Votre collègue a, ou créera, un Kiorly Passport avec ce numéro mobile.
- Le numéro est au format international.

## 4. Étapes

1. Ouvrez **Établissements**.
2. Sélectionnez **Gérer les membres**.
3. Dans **Son numéro de mobile**, saisissez le numéro mobile du collègue au format international.
4. Dans **Indication de rôle**, choisissez le rôle qui correspond à son poste (l’indication sous chaque rôle l’explique).
5. Sélectionnez **Envoyer l’invitation**.
6. Sélectionnez **Révoquer**. _(Si une invitation envoyée est encore en attente)_
7. Dans la fenêtre de confirmation, sélectionnez **Révoquer**. _(Si une invitation envoyée est encore en attente)_

## 5. Si votre écran est différent

- **Aucune invitation en attente ?** Les étapes 6 et 7 ne s’appliquent pas. Les invitations acceptées, expirées ou retirées affichent un statut sans bouton **Révoquer**.
- **Ni propriétaire ni administrateur ?** Le bouton **Gérer les membres** ne s’affiche pas. Demandez à un propriétaire ou administrateur d’inviter à votre place.

## 6. Ce que vous devez voir

Vous voyez **Invitation envoyée par WhatsApp simulé.** et une nouvelle ligne sous **Invitations envoyées** avec le statut **En attente**. Le message nomme le canal d’envoi de l’environnement ; ne le considérez pas comme une preuve de réception.

## 7. Corriger, annuler ou revenir en arrière

- Pour retirer l’invitation, utilisez les étapes 6 et 7. Vous voyez **Invitation révoquée.** et le statut devient **Révoquée** ; la personne ne peut plus l’utiliser.
- Vous pouvez ensuite envoyer une nouvelle invitation.

## 8. Problèmes courants

- **Ce que vous voyez:** **Saisissez un numéro de mobile au format international, par exemple +201000000001.**
  - **Raison probable:** Le numéro n’est pas au format international.
  - **Prochaine étape sûre:** Ajoutez l’indicatif pays avec le signe plus et réessayez.
- **Ce que vous voyez:** **Seul un propriétaire peut inviter un propriétaire.**
  - **Raison probable:** Seul un propriétaire peut inviter quelqu’un comme propriétaire.
  - **Prochaine étape sûre:** Choisissez un autre rôle ou demandez à un propriétaire de l’envoyer.
- **Ce que vous voyez:** **Vous êtes déjà membre.**
  - **Raison probable:** Cette personne est déjà membre.
  - **Prochaine étape sûre:** Ouvrez la liste des membres pour changer son rôle (guide acc-org-members).

## 9. Voir aussi, FAQ et retours

- Accepter une invitation (guide acc-org-accept).
- Changer un rôle ou retirer un membre (guide acc-org-members).

**L’invitation donne-t-elle accès à tous les sites ?**

Elle donne une indication de rôle sur l’organisation. Ce que chacun peut faire dans un produit se règle dans ce produit.

**Dernière vérification:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
