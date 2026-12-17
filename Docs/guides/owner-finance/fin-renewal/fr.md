---
guideId: fin-renewal
locale: fr
dir: ltr
product: kiorly-clinic-web
area: owner-finance
device: web
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Activer ou désactiver le renouvellement automatique (et que se passe-t-il si un renouvellement échoue)

## 1. Résultat, public et issue

- **Pour qui:** Propriétaires, administrateurs de groupe et de clinique.
- **Résultat:** Votre formule se renouvelle seule (activé) ou se termine à la date indiquée et passe à la formule gratuite (désactivé).

Le renouvellement automatique débite votre carte enregistrée à la fin de chaque période. Le désactiver conserve votre formule jusqu’à la date de fin, puis l’organisation passe à la formule gratuite. Rien n’est supprimé.

## 2. Où commencer

- **Chemin:** **Formule et abonnement** › **Renouvellement automatique**
- **Ouvrir directement:** `/plan`
- **Sur téléphone:** Faites-le sur la page web ; l’application ne gère pas les formules.

## 3. Avant de commencer

- Vous êtes propriétaire, administrateur de groupe ou de clinique. Sinon vous voyez **Seul le propriétaire de l’organisation ou un administrateur peut modifier le renouvellement.**
- Le commutateur n’est pas verrouillé. Si le support l’a réglé, vous voyez **Activé par le support Kiorly. Contactez le support pour le modifier.** ou **Désactivé par le support Kiorly. Contactez le support pour le modifier.**
- Lisez ce qui change dans la formule gratuite avant de le désactiver.

## 4. Étapes

1. Ouvrez **Formule et abonnement**.
2. Sélectionnez **Renouvellement automatique** pour le mettre sur désactivé (ou activé).
3. Sélectionnez **Je comprends que ma formule passe à la formule gratuite le {{date}}.** pour le mettre sur activée, pour confirmer que vous comprenez que la formule passe à la formule gratuite à la date indiquée. _(Si vous désactivez le renouvellement)_
4. Dans la fenêtre de confirmation, sélectionnez **Désactiver le renouvellement**. _(Si vous désactivez le renouvellement)_

## 5. Si votre écran est différent

- **Vous l’activez ?** Les étapes 3 et 4 ne s’appliquent pas. Le commutateur change aussitôt et la carte enregistrée est débitée au prochain renouvellement.
- **Paiement en retard ?** Le statut affiche **Paiement en retard**. Kiorly réessaie et vous relance ; après les jours indiqués l’organisation passe à la formule gratuite sans rien verrouiller ni supprimer. Ajoutez ou changez la carte (guide fin-plan-upgrade). Ne payez pas deux fois : consultez d’abord **Historique des factures**.
- **Formule déjà terminée ?** Vous voyez **Vous êtes sur la formule gratuite. Passez à une formule supérieure pour retrouver plus de fonctionnalités.** Il n’y a rien à désactiver.

## 6. Ce que vous devez voir

Vous voyez **Le renouvellement automatique est désactivé.** (désactivé) ou **Le renouvellement automatique est activé.** (activé), et la ligne sous le commutateur indique quand la formule se termine ou se renouvelle.

## 7. Corriger, annuler ou revenir en arrière

- Réactivez le renouvellement avec le même commutateur avant la date de fin.
- Une fois passé à la formule gratuite, passez de nouveau à une formule supérieure (guide fin-plan-upgrade) ; les fonctions perdues reviennent en totalité.

## 8. Problèmes courants

- **Ce que vous voyez:** **Activé par le support Kiorly. Contactez le support pour le modifier.**
  - **Raison probable:** Le support Kiorly a figé ce réglage.
  - **Prochaine étape sûre:** Contactez le support Kiorly pour le modifier.
- **Ce que vous voyez:** **Seul le propriétaire de l’organisation ou un administrateur peut modifier le renouvellement.**
  - **Raison probable:** Votre compte n’est ni propriétaire ni administrateur.
  - **Prochaine étape sûre:** Demandez au propriétaire ou à un administrateur.
- **Ce que vous voyez:** La liste des factures affiche « Due » après un renouvellement
  - **Raison probable:** Le prélèvement est peut-être en cours de traitement ou a échoué.
  - **Prochaine étape sûre:** Attendez la stabilisation et vérifiez **Historique des factures** ; contactez le support Kiorly avant de payer à nouveau.

## 9. Voir aussi, FAQ et retours

- Voir votre formule et la changer (guide fin-plan-upgrade).
- Crédit Kiorly (guide fin-credit).

**Y a-t-il un bouton de remboursement ?**

Pas sur cette page. Les remboursements et rapprochements sont traités par le support Kiorly ; envoyez-lui le numéro de facture.

**Dernière vérification:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
