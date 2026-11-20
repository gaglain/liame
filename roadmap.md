# Feuille de route — Fonctionnalités Lemlist & Lemwarm

- [x] Migration base de données : options de séquences (arrêt réponse, rotation boîtes, délais aléatoires, ramp-up), inscriptions (`sequence_enrollments`), assignation tâches manuelles, plans et journaux d'échauffement (`warmup_plans`, `warmup_logs`)
- [x] Personnalisation avancée (`src/lib/personalize.ts`) : spintax `{a|b}` + variables avec texte de secours `{{champ|secours}}` + tests unitaires, branché dans campagnes et séquences
- [x] Test anti-spam avant envoi (`src/lib/spam-check.ts`) + tests unitaires + carte UI dans Délivrabilité et aperçu dans Séquences
- [x] Moteur de séquences intelligentes (`src/lib/sequence-rules.ts`, `src/lib/sequence-engine.server.ts`) : arrêt auto sur réponse/clic/rejet, rotation de boîtes, délais aléatoires, ramp-up, étapes manuelles créant de vraies tâches CRM + tests unitaires + cron `/api/public/cron/run-sequences`
- [x] Échauffement entre boîtes connectées (`src/lib/warmup.server.ts`, `src/lib/warmup.functions.ts`, `src/components/WarmupCard.tsx`) + cron `/api/public/cron/run-warmup` + intégration dans Délivrabilité
- [x] Interface Séquences enrichie (`src/routes/_authenticated/sequences.tsx` + composants modulaires) : réglages intelligents, inscription de contacts/listes, aperçu spintax, assignation tâches, exécution manuelle
- [x] Vérification complète : build, tests unitaires, vérifications Playwright sur Séquences et Délivrabilité, mise à jour AGENTS.md et commit Git