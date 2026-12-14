# Feuille de route — Fonctionnalités Lemlist & Lemwarm

## Création CRM et Orfeo
- [x] Lire les champs créables Orfeo et les champs personnalisés Liame.
- [x] Ajouter création de structure/contact et liaison, avec reprise des synchronisations incomplètes.
- [x] Vérifier les formulaires et les règles de synchronisation (création réelle contact + structure + lien + email confirmée dans Orfeo et fiche Liame ; données de test supprimées ; photo et reprise après interruption non testées en réel).

- [x] Migration base de données : options de séquences (arrêt réponse, rotation boîtes, délais aléatoires, ramp-up), inscriptions (`sequence_enrollments`), assignation tâches manuelles, plans et journaux d'échauffement (`warmup_plans`, `warmup_logs`)
- [x] Personnalisation avancée (`src/lib/personalize.ts`) : spintax `{a|b}` + variables avec texte de secours `{{champ|secours}}` + tests unitaires, branché dans campagnes et séquences
- [x] Test anti-spam avant envoi (`src/lib/spam-check.ts`) + tests unitaires + carte UI dans Délivrabilité et aperçu dans Séquences
- [x] Moteur de séquences intelligentes (`src/lib/sequence-rules.ts`, `src/lib/sequence-engine.server.ts`) : arrêt auto sur réponse/clic/rejet, rotation de boîtes, délais aléatoires, ramp-up, étapes manuelles créant de vraies tâches CRM + tests unitaires + cron `/api/public/cron/run-sequences`
- [x] Échauffement entre boîtes connectées (`src/lib/warmup.server.ts`, `src/lib/warmup.functions.ts`, `src/components/WarmupCard.tsx`) + cron `/api/public/cron/run-warmup` + intégration dans Délivrabilité
- [x] Interface Séquences enrichie (`src/routes/_authenticated/sequences.tsx` + composants modulaires) : réglages intelligents, inscription de contacts/listes, aperçu spintax, assignation tâches, exécution manuelle
- [x] Vérification complète : build, tests unitaires, vérifications Playwright sur Séquences et Délivrabilité, mise à jour AGENTS.md et commit Git

## Réduction des réveils de la base
- [x] Relever les planifications et mesurer les files d'attente et le volume Orfeo.
- [x] Désactiver automatiquement séquences et échauffement lorsqu'ils sont vides, puis les réactiver dès qu'un travail arrive ; vérifier que l'envoi n'a aucune planification active.
- [x] Espacer Orfeo rapide aux heures ouvrées, passer la synchro complète à une fois par nuit et conserver la synchro manuelle.
- [x] Supprimer les relectures d'enrichissement Orfeo en doublon.
- [x] Vérifier les nouvelles cadences, les déclencheurs et les tests, puis committer.

## Suivi des clics par lien
- [x] Regrouper les clics des emails individuels et des campagnes par URL et par contact.
- [x] Ajouter les liens directs vers les fiches contact et structure.
- [x] Permettre des relances groupées en emails séparés avec modèles, pièces jointes et signature.
- [x] Permettre la création groupée de tâches rattachées et synchronisées avec Orfeo.
- [x] Vérifier les règles métier, la compilation et le parcours dans l'aperçu (sans envoyer d'email ni créer de tâche réelle pendant le test).
