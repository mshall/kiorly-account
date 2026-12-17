---
guideId: acc-sessions
locale: fr
dir: ltr
product: kiorly-passport
area: account
device: web
riskTier: medium
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-account@db80c88
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Voir où vous êtes connecté et fermer une session

## 1. Résultat, public et issue

- **Pour qui:** Tout titulaire de compte connecté.
- **Résultat:** Un appareil en lequel vous n’avez plus confiance est déconnecté de toutes les applications Kiorly.

La carte Sessions liste les appareils et applications où votre compte est connecté. Vous pouvez fermer une session, ou toutes les autres en une fois.

## 2. Où commencer

- **Chemin:** **Sécurité** › **Sessions actives**
- **Ouvrir directement:** `/account/security`
- **Sur téléphone:** Fonctionne dans le navigateur d’un téléphone. Dans l’application Kiorly for Business, utilisez plutôt Appareils et sessions (guide bm-devices).

## 3. Avant de commencer

- Vous êtes connecté à Kiorly Passport.
- Au moins une autre session est listée. Votre session est marquée et ne peut pas être fermée ici.

## 4. Étapes

1. Ouvrez **Sécurité**.
2. Sélectionnez **Se déconnecter**. _(Si au moins une autre session est listée)_
3. Dans la fenêtre de confirmation, sélectionnez **Se déconnecter**. _(Si au moins une autre session est listée)_
4. Sélectionnez **Déconnecter toutes les autres sessions**. _(Si au moins une autre session est listée)_

## 5. Si votre écran est différent

- **Seule votre session est listée ?** Aucun bouton de déconnexion n’apparaît. Les étapes 2 à 4 ne s’appliquent pas ; la liste n’affiche que **Cette session**.

## 6. Ce que vous devez voir

Vous voyez **Session déconnectée.** (une session) ou **Toutes les autres sessions ont été déconnectées.** (toutes les autres). Les sessions fermées quittent la liste.

## 7. Corriger, annuler ou revenir en arrière

- Une session fermée ne peut pas être restaurée ; la personne ou l’appareil se reconnecte normalement.
- Si vous ne reconnaissez pas une session, changez aussi votre façon de vous connecter : clé d’accès ou application d’authentification (guides acc-passkey, acc-totp).

## 8. Problèmes courants

- **Ce que vous voyez:** **Aucune session.**
  - **Raison probable:** La liste n’a trouvé aucun enregistrement de session.
  - **Prochaine étape sûre:** Rechargez la page. Si elle reste vide, déconnectez-vous puis reconnectez-vous.
- **Ce que vous voyez:** Une session fermée figure encore dans la liste
  - **Raison probable:** La liste n’était pas encore actualisée.
  - **Prochaine étape sûre:** Rechargez la page ; si elle y est encore, répétez l’étape 2 une fois.

## 9. Voir aussi, FAQ et retours

- Ajouter ou supprimer une clé d’accès (guide acc-passkey).
- Appareils et sessions dans l’application métier (guide bm-devices).

**Cela me déconnecte-t-il aussi ?**

Non. Votre session est marquée **Cette session** et reste ouverte.

**Dernière vérification:** kiorly-account@db80c88 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
