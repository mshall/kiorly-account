---
guideId: acc-totp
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

# Activer ou désactiver l’application d’authentification

## 1. Résultat, public et issue

- **Pour qui:** Tout titulaire de compte. Certains rôles ou politiques d’organisation l’imposent.
- **Résultat:** La vérification en deux étapes par application est activée (ou désactivée) sur votre compte.

Une application d’authentification ajoute un second contrôle à la connexion. Cette page permet de la configurer, ou de la désactiver si votre rôle le permet.

## 2. Où commencer

- **Chemin:** **Sécurité** › **Application d’authentification (vérification en deux étapes)**
- **Ouvrir directement:** `/account/security`
- **Sur téléphone:** Fonctionne dans le navigateur d’un téléphone. Gardez l’application d’authentification sur ce téléphone ou sur un autre appareil lisible.

## 3. Avant de commencer

- Vous êtes connecté à Kiorly Passport.
- Une application d’authentification est installée sur un téléphone ou un autre appareil.
- Pour la désactiver, vous pouvez effectuer une nouvelle vérification (une page de confirmation s’ouvre d’abord).

## 4. Étapes

1. Ouvrez **Sécurité**.
2. Sélectionnez **Configurer**. _(Si l’application d’authentification est désactivée)_
3. Dans votre application, scannez le QR code affiché, ou saisissez la clé de configuration indiquée. _(Si l’application d’authentification est désactivée)_
4. Dans **Code d’authentification**, saisissez le code à 6 chiffres affiché en ce moment par votre application. _(Si l’application d’authentification est désactivée)_
5. Sélectionnez **Confirmer et activer**. _(Si l’application d’authentification est désactivée)_

## 5. Si votre écran est différent

- **Déjà activée ?** Vous voyez **L’application d’authentification est activée.** Les étapes 2 à 5 ne s’appliquent pas.
- **Imposée par votre rôle ou organisation ?** Vous voyez **Votre rôle exige la vérification en deux étapes, elle ne peut donc pas être désactivée.** ou **Votre établissement exige la vérification en deux étapes, elle ne peut donc pas être désactivée.** Il n’y a pas de bouton de désactivation ; les étapes 6 et 7 ne s’appliquent pas.

## 6. Ce que vous devez voir

Après la configuration : **Application d’authentification activée.** et la carte affiche **L’application d’authentification est activée.** Après la désactivation : **Application d’authentification désactivée.** et la carte affiche **L’application d’authentification est désactivée.**

## 7. Corriger, annuler ou revenir en arrière

- Pour annuler la configuration, désactivez-la (si elle n’est pas imposée).
- Pour annuler la désactivation, reconfigurez à partir de l’étape 2 : une nouvelle configuration est nécessaire.

## 8. Problèmes courants

- **Ce que vous voyez:** Le code est refusé
  - **Raison probable:** Le code a expiré (il change toutes les 30 secondes) ou l’heure du téléphone est incorrecte.
  - **Prochaine étape sûre:** Attendez un nouveau code, vérifiez que l’heure est automatique, puis saisissez-le à nouveau.
- **Ce que vous voyez:** **La vérification en deux étapes est obligatoire pour votre compte. Configurez-la maintenant, ou vous serez guidé à votre prochaine connexion.**
  - **Raison probable:** Votre compte doit avoir la vérification en deux étapes.
  - **Prochaine étape sûre:** Configurez-la maintenant à partir de l’étape 2 ; sinon vous serez guidé à la prochaine connexion.

## 9. Voir aussi, FAQ et retours

- Ajouter ou supprimer une clé d’accès (guide acc-passkey).

**J’ai perdu le téléphone qui contient l’application.**

Demandez de l’aide au propriétaire de votre organisation ou au support Kiorly. Cette page ne peut pas réinitialiser sans nouvelle vérification.

**Dernière vérification:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
