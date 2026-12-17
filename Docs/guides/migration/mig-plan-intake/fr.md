---
guideId: mig-plan-intake
locale: fr
dir: ltr
product: kiorly-migration-hub (entry point in Kiorly Clinic web)
area: migration
device: web
riskTier: high
status: [MACHINE_DRAFT, NEEDS_NATIVE_REVIEW]
sourceVersion: kiorly-clinics-management@07f952e3
lastVerifiedResult: LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN
---

# Planifier une migration de données avec l’assistant de migration

## 1. Résultat, public et issue

- **Pour qui:** Propriétaires et responsables souhaitant transférer des données (patients, rendez-vous, facturation, stocks) d’un autre système vers Kiorly for Business.
- **Résultat:** Une demande de planification est enregistrée et un spécialiste du Migration Hub vous recontacte. Cet assistant ne déplace aucune donnée.

L’assistant enregistre ce que vous utilisez et ce que vous voulez transférer, ainsi que votre notice d’autorisation. C’est une prise de contact de planification. Il ne téléverse pas de fichiers, ne mappe pas de champs, ne vérifie pas les doublons, n’affiche pas d’aperçu de vos données et n’annule pas une migration.

## 2. Où commencer

- **Chemin:** **Assistant de migration**
- **Ouvrir directement:** `/migration`
- **Sur téléphone:** Fonctionne dans le navigateur d’un téléphone ; utilisez un écran plus grand pour les longues réponses.

## 3. Avant de commencer

- Vous connaissez le nom de votre logiciel actuel (ou qu’il s’agit de papier ou d’un tableur).
- Vous pouvez parler au nom de l’organisation. L’accès aux données réelles exige ensuite un accord de traitement signé.
- Ne téléversez pas de bases patients ici. La page indique que des spécialistes gèrent l’extraction sécurisée après autorisation.

## 4. Étapes

1. Ouvrez **Assistant de migration**.
2. Dans **Type d’activité**, choisissez le type d’activité à migrer.
3. Sélectionnez **Suivant**.
4. Dans **Logiciel actuel**, saisissez le nom de l’éditeur ou du produit, et la version si vous la connaissez.
5. Sélectionnez **Suivant**.
6. Dans **Environnement**, choisissez où le système fonctionne aujourd’hui (choisissez **Pas encore sûr** en cas de doute).
7. Sélectionnez **Suivant**.
8. Dans **Méthode de migration**, choisissez comment obtenir légalement les données plus tard, par exemple **Fichiers d’export officiels**.
9. Sélectionnez **Suivant**.
10. Sélectionnez **Périmètre de la migration** pour le mettre sur activée pour chaque type de données de la première vague, par exemple **Données démographiques des patients**.
11. Sélectionnez **Suivant**.
12. Sélectionnez **Je confirme que l’organisation autorise une évaluation de planification et comprend que l’accès aux données réelles nécessite un accord de traitement signé avant toute extraction.** pour le mettre sur activée, pour confirmer que l’organisation autorise une évaluation de planification.
13. Sélectionnez **Suivant**.
14. Dans **Nom du contact**, saisissez votre nom (et téléphone si vous souhaitez un rappel).
15. Sélectionnez **Suivant**.
16. Le téléchargement de l’agent n’est qu’un espace réservé désactivé. Lisez-le et continuez ; rien n’est installé depuis cette page.
17. Sélectionnez **Suivant**.
18. Sélectionnez **Suivant**.
19. Sélectionnez **Suivant**.
20. Dans **Période de bascule souhaitée (date)**, saisissez une date souhaitée pour le suivi du spécialiste ou la planification de la bascule.
21. Sélectionnez **Suivant**.

## 5. Si votre écran est différent

- **Bandeau indiquant que Migration Hub n’est pas activé ?** Vous voyez **Migration Hub n’est pas encore activé (clinic.migration_hub_v1). Vous pouvez tout de même remplir cet assistant de planification ; l’extraction réelle reste désactivée.** L’assistant enregistre quand même votre plan, mais l’extraction réelle reste désactivée.
- **Besoin de mapping, de revue des doublons ou d’un aperçu des données ?** Ce n’est pas dans cet assistant. L’étape de mapping renvoie seulement vers **Ouvrir l’assistant d’import** pour les imports de fichiers, et les champs cliniques et financiers exigent une validation. Un spécialiste décide quelles sources peuvent être lues ; la page ne promet pas que toutes les sources ou formats sont pris en charge.
- **Champs non remplis ?** Le bouton Suivant reste inactif tant que l’étape en cours n’est pas complète (par exemple logiciel, périmètre, case d’autorisation, nom de contact, date).

## 6. Ce que vous devez voir

La dernière étape affiche **Demande de planification enregistrée. Un spécialiste Migration Hub vous contactera. Le marketplace reste facultatif ; aucune base de données de patients n’a été téléversée ici.** et propose **Retour à Kiorly Switch**.

## 7. Corriger, annuler ou revenir en arrière

- Utilisez **Retour** pour modifier une réponse précédente avant la dernière étape.
- Rien n’est écrit dans vos données et rien n’est installé : il n’y a rien à annuler. Après le suivi du spécialiste, toute migration réelle a sa propre approbation et ne doit pas être supposée réversible.

## 8. Problèmes courants

- **Ce que vous voyez:** L’assistant indique que Migration Hub n’est pas activé
  - **Raison probable:** Le drapeau de fonctionnalité est désactivé dans cet environnement.
  - **Prochaine étape sûre:** Terminez quand même la planification ou contactez le support Kiorly ; n’envoyez pas de fichiers patients autrement.
- **Ce que vous voyez:** Le bouton Suivant reste inactif
  - **Raison probable:** Une réponse requise manque.
  - **Prochaine étape sûre:** Remplissez le champ de l’étape en cours (logiciel, nom de contact ou case d’autorisation).
- **Ce que vous voyez:** Aucun rappel
  - **Raison probable:** Seule une demande de planification a été enregistrée ; aucune tâche réelle n’existe.
  - **Prochaine étape sûre:** Contactez le support Kiorly avec le nom de contact saisi.

## 9. Voir aussi, FAQ et retours

- Créer ou gérer votre organisation (guide acc-org-create).
- Candidater comme prestataire (guide prov-apply-setup).

**La migration active-t-elle la marketplace Kiorly ?**

Non. La page indique que la migration n’active pas automatiquement la marketplace ; l’inscription reste facultative.

**Dernière vérification:** kiorly-clinics-management@07f952e3 (LABELS_VERIFIED_FROM_SOURCE; UI_NOT_RUN)  
**Statut du contenu:** MACHINE_DRAFT, NEEDS_NATIVE_REVIEW  
**Retours:** Dites-nous si cette page ne correspond pas à votre écran (le titre et le numéro de l’étape suffisent).
