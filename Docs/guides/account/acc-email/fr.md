---
guideId: acc-email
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

# Ajouter, confirmer ou supprimer votre adresse e-mail

## 1. Résultat, public et issue

- **Pour qui:** Tout titulaire de compte qui souhaite associer une adresse e-mail (facultatif).
- **Résultat:** Votre e-mail est confirmé sur le compte, ou retiré.

L’adresse e-mail est facultative. La confirmer avec un code à 6 chiffres la lie à votre compte et ajoute un moyen de contact pour les messages du compte. Ce guide ne décrit pas la connexion par e-mail ; utilisez le code sur votre numéro mobile ou une clé d’accès.

## 2. Où commencer

- **Chemin:** **Sécurité** › **Adresse e-mail (facultative)**
- **Ouvrir directement:** `/account/security`
- **Sur téléphone:** Fonctionne dans le navigateur d’un téléphone.

## 3. Avant de commencer

- Vous êtes connecté à Kiorly Passport.
- Vous pouvez ouvrir la boîte que vous ajoutez. Le code expire après 10 minutes.

## 4. Étapes

1. Ouvrez **Sécurité**.
2. Dans **Adresse e-mail**, saisissez votre adresse e-mail. _(Si aucun e-mail confirmé n’est lié au compte)_
3. Sélectionnez **Envoyer le code**. _(Si aucun e-mail confirmé n’est lié au compte)_
4. Dans **Code reçu par e-mail**, saisissez le code à 6 chiffres reçu par e-mail. _(Si aucun e-mail confirmé n’est lié au compte)_
5. Sélectionnez **Confirmer l’e-mail**. _(Si aucun e-mail confirmé n’est lié au compte)_

## 5. Si votre écran est différent

- **Un code a déjà été envoyé ?** Vous voyez **Un code a été envoyé à votre adresse à l’instant. Saisissez-le ci-dessous, ou utilisez une autre adresse pour en recevoir un nouveau.** Faites l’étape 4, ou choisissez **Utiliser une autre adresse** / **Envoyer un nouveau code** pour recommencer.
- **Un e-mail est déjà confirmé ?** Les étapes 2 à 5 ne s’appliquent pas. Seul **Retirer l’e-mail** (étapes 6 et 7) est disponible.

## 6. Ce que vous devez voir

Après confirmation : **E-mail confirmé.** Après suppression : **E-mail retiré.**

## 7. Corriger, annuler ou revenir en arrière

- Supprimez une mauvaise adresse avec les étapes 6 et 7, puis ajoutez la bonne.
- La suppression ne fait que délier l’adresse ; vous pouvez la rajouter plus tard.

## 8. Problèmes courants

- **Ce que vous voyez:** **Saisissez une adresse e-mail valide.**
  - **Raison probable:** L’adresse n’est pas valide.
  - **Prochaine étape sûre:** Vérifiez l’orthographe et réessayez.
- **Ce que vous voyez:** **Cette adresse e-mail est déjà vérifiée sur un autre compte.**
  - **Raison probable:** Un autre compte utilise déjà cette adresse.
  - **Prochaine étape sûre:** Utilisez une autre adresse ; n’essayez pas de prendre le compte d’un tiers.
- **Ce que vous voyez:** **Ce code n’est pas correct.**
  - **Raison probable:** Le code est erroné ou expiré.
  - **Prochaine étape sûre:** Choisissez **Envoyer un nouveau code** et utilisez le code le plus récent.
- **Ce que vous voyez:** **Un code a été envoyé à l’instant. Patientez une minute avant d’en demander un autre.**
  - **Raison probable:** Un nouveau code a été demandé trop vite.
  - **Prochaine étape sûre:** Attendez une minute puis réessayez.

## 9. Voir aussi, FAQ et retours

- Ajouter ou supprimer une clé d’accès (guide acc-passkey).
- Activer une application d’authentification (guide acc-totp).

**Je n’ai pas reçu l’e-mail.**

Vérifiez les indésirables et l’orthographe, attendez une minute, puis demandez un nouveau code. Dans les environnements de test, les messages vont dans une boîte de développement, pas une vraie boîte.

**Dernière vérification:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
