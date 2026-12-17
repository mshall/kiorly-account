---
guideId: acc-passkey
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

# Ajouter ou supprimer une clé d’accès (passkey)

## 1. Résultat, public et issue

- **Pour qui:** Toute personne ayant un compte Kiorly Passport, sur un appareil compatible.
- **Résultat:** Une clé d’accès est enregistrée sur votre compte (ou supprimée).

Une clé d’accès vous permet de vous connecter avec votre empreinte, votre visage ou le code de l’appareil, sans attendre un code. Cette page permet d’en ajouter une ou de retirer une clé inutilisée.

## 2. Où commencer

- **Chemin:** **Sécurité**
- **Ouvrir directement:** `/account/security`
- **Sur téléphone:** La même page fonctionne dans le navigateur d’un téléphone. La prise en charge dépend du téléphone et du navigateur.

## 3. Avant de commencer

- Vous êtes connecté à Kiorly Passport.
- Votre navigateur et votre appareil prennent en charge les clés d’accès. Sinon, la page l’indique et n’affiche pas de bouton d’ajout.
- Avant de supprimer une clé, gardez un autre moyen de connexion (le code envoyé à votre numéro mobile fonctionne toujours).

## 4. Étapes

1. Ouvrez **Sécurité**.
2. Sélectionnez **Ajouter une clé d’accès**. _(Si votre appareil prend en charge les clés d’accès)_
3. Suivez l’invite de votre appareil : empreinte, visage ou code de l’appareil. Attendez la confirmation de la page. _(Si votre appareil prend en charge les clés d’accès)_
4. Sélectionnez **Retirer**. _(Si une clé d’accès figure déjà dans la liste)_
5. Dans la fenêtre de confirmation, sélectionnez **Retirer**. _(Si une clé d’accès figure déjà dans la liste)_

## 5. Si votre écran est différent

- **Pas de bouton d’ajout ?** Votre navigateur ou appareil ne prend pas en charge les clés d’accès, ou le message **Les clés d’accès sont temporairement indisponibles.** s’affiche. Les étapes 2 et 3 ne s’appliquent pas.
- **Liste vide ?** Vous voyez **Aucune clé d’accès pour le moment.** Les étapes 4 et 5 ne s’appliquent pas.

## 6. Ce que vous devez voir

Après l’ajout : **Clé d’accès ajoutée.** et la nouvelle clé apparaît dans la liste. Après la suppression : **Clé d’accès retirée.** et elle disparaît de la liste.

## 7. Corriger, annuler ou revenir en arrière

- Une clé supprimée ne peut pas être restaurée. Ajoutez-la à nouveau avec **Ajouter une clé d’accès**.
- Si vous fermez l’invite, vous voyez **La clé d’accès n’a pas été ajoutée.** Rien n’a changé ; recommencez à l’étape 2.

## 8. Problèmes courants

- **Ce que vous voyez:** **Ce navigateur ou cet appareil ne prend pas en charge les clés d’accès.**
  - **Raison probable:** Ce navigateur ou cet appareil ne peut pas créer de clé d’accès.
  - **Prochaine étape sûre:** Utilisez un autre navigateur ou appareil, ou continuez avec le code envoyé à votre numéro mobile.
- **Ce que vous voyez:** **Les clés d’accès sont temporairement indisponibles.**
  - **Raison probable:** Le serveur a désactivé les clés d’accès pour le moment.
  - **Prochaine étape sûre:** Réessayez plus tard. Vos autres moyens de connexion ne sont pas touchés.
- **Ce que vous voyez:** **La clé d’accès n’a pas été ajoutée.**
  - **Raison probable:** L’invite de l’appareil a été fermée ou a expiré.
  - **Prochaine étape sûre:** Sélectionnez à nouveau **Ajouter une clé d’accès** et terminez l’invite.

## 9. Voir aussi, FAQ et retours

- Activer une application d’authentification (guide acc-totp).
- Voir et terminer les sessions (guide acc-sessions).

**Kiorly conserve-t-il mon empreinte ?**

La page indique que les clés d’accès ne quittent jamais votre appareil. Votre empreinte ou votre visage reste sur l’appareil.

**Dernière vérification:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
