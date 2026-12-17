---
guideId: fin-credit
locale: fr
dir: ltr
product: kiorly-clinic-web
area: owner-finance
device: web
riskTier: medium
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Lire votre solde de crédit Kiorly, son expiration et le relevé

## 1. Résultat, public et issue

- **Pour qui:** Le personnel de l’organisation ayant accès à l’espace Admin (en général le propriétaire ou le responsable financier).
- **Résultat:** Vous savez combien de crédit est disponible, ce qu’il peut payer et quand une partie expire.

Le crédit est un crédit de facturation qui réduit ce que vous devez à Kiorly. Ce n’est pas de l’argent, il ne peut pas être retiré et ce n’est pas un reçu patient. Les paiements et reçus des patients sont distincts et apparaissent dans vos revenus et factures, jamais ici.

## 2. Où commencer

- **Chemin:** **Crédit**
- **Ouvrir directement:** `/credit`
- **Sur téléphone:** Ouvrez la même page dans le navigateur d’un téléphone. L’application métier n’affiche pas le crédit.

## 3. Avant de commencer

- Vous pouvez ouvrir l’espace Admin.
- Il n’y a pas de bouton de recharge sur cette page. Le crédit est ajouté par Kiorly (bienvenue, frais remboursés, promotions, parrainage, ajustements).

## 4. Étapes

1. Ouvrez **Crédit**.
2. Lisez **Crédit disponible** et **Ce que votre crédit peut payer**. Puis **Crédit par date d’expiration** : le crédit qui expire en premier est utilisé en premier.
3. Lisez **Crédit sur votre relevé** pour le mois. **Correspond à votre historique de crédit** confirme la concordance avec l’historique. _(Si le panneau de relevé affiche un mois avec de l’activité)_

## 5. Si votre écran est différent

- **Aucun crédit ?** Vous voyez **Vous n’avez aucun crédit pour le moment.** Rien à examiner.
- **Crédit bientôt expiré ?** Un bandeau indique qu’une partie du crédit expire ; utilisez-la avant en payant des frais Kiorly ou votre abonnement.

## 6. Ce que vous devez voir

Vous pouvez indiquer le montant disponible, ce qu’il peut payer, tout montant réservé (**Réservé pour les remises patients**) et la prochaine expiration.

## 7. Corriger, annuler ou revenir en arrière

- Cette page ne modifie rien, il n’y a donc rien à annuler.
- Si un montant semble faux, envoyez au support Kiorly le mois du relevé, la date et le type de la ligne ; ne répétez aucun paiement pour compenser.

## 8. Problèmes courants

- **Ce que vous voyez:** **Impossible de charger votre crédit.**
  - **Raison probable:** Le crédit n’a pas pu être chargé.
  - **Prochaine étape sûre:** Choisissez **Réessayer** ou rechargez plus tard.
- **Ce que vous voyez:** Le solde est inférieur à ce que vous attendiez
  - **Raison probable:** Une partie peut être réservée pour des remises patients que vous financez, ou déjà utilisée pour des frais ou l’abonnement.
  - **Prochaine étape sûre:** Vérifiez **Réservé pour les remises patients** et **Historique** avant de contacter le support.

## 9. Voir aussi, FAQ et retours

- Voir votre formule et le renouvellement (guides fin-plan-upgrade, fin-renewal).

**Puis-je retirer le crédit ou le transférer à une autre clinique ?**

Non. La page indique que ce n’est pas de l’argent et qu’il ne peut être ni retiré ni transféré.

**Dernière vérification:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
