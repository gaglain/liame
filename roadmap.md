# Roadmap Inboxly

## Éditeur de campagne Brevo
- [x] Blocs de la capture, sections en colonnes, réglages, historique et aperçu
- [x] Sections enregistrées dans la bibliothèque existante
- [x] Composition, aperçu et réouverture d’un brouillon vérifiés avec un compte connecté

## Fait
- Comptes: email/mot de passe + Google, profil (nom, société, langue)
- Tout est gratuit et illimité (aucun crédit, aucune limite)
- Vérificateur d'emails: syntaxe, domaine/MX, jetables, génériques, score 0-100
- Import en masse (1000 par lot), export CSV, statistiques
- Campagnes: éditeur, objet A/B, préheader, liste, planification, mise en file par lots de 1000
- Séquences multicanal: étapes email / LinkedIn / téléphone / SMS avec délais, activation/pause
- CRM: entreprises, contacts, pipeline de deals (5 étapes), activités
- Délivrabilité: audit MX/SPF/DKIM/DMARC réel avec score sur 100 et historique
- Agent IA: génération de campagne complète (nom, objets A/B, préheader, corps, CTA, titre de LP)
- Analytics: qualité des bases + engagement des campagnes
- Navigation unifiée bilingue FR/EN, design clair corporate
- Menu latéral responsive avec sous-menus, mode compact et panneau mobile
- Page Envois : journal de chaque email (destinataire, heures, statut, ouverture/clic), filtres, tri, export CSV, lien de suivi

## À venir
- Envoi réel des emails (SMTP/API) + suivi ouvertures/clics en temps réel
- Warm-up automatique, test de placement en boîte, blacklists
- Boîte de réception unifiée pour les séquences
- Base de leads + enrichissement
- Nettoyage automatique mensuel des bases
- API publique + webhooks
- Synchronisation HubSpot / Salesforce

## Ajouts (envoi throttlé, builder, pièces jointes, résultats)
- [x] Quota d'envoi journalier par campagne (ex. 100/jour) avec file destinataire répartie sur plusieurs jours
- [x] Éditeur visuel drag-and-drop (titre, texte, image, bouton, séparateur, espace, réseaux) + export HTML email
- [x] Éditeur classique (gras, italique, listes, alignement, couleurs, liens, images, variable prénom)
- [x] Pièces jointes (stockage privé, 10 Mo max)
- [x] Authentification domaine : génération clé DKIM + enregistrements SPF/DKIM/DMARC/tracking et vérification DNS
- [x] Page résultats de campagne : filtres statut, recherche, tri, export CSV, enregistrement du segment en liste
- [ ] Envoi SMTP réel + tracking ouvertures/clics (nécessite un fournisseur d'envoi)

## Ajouts (champs personnalisés, A/B, conditions, expéditeurs)
- [x] Vérificateur : tout supprimer d'un coup + export de la seule sélection (catégories / liste)
- [x] Champs personnalisés : création dans Paramètres, saisie des valeurs par contact dans le CRM
- [x] Test A/B d'envoi : activation, répartition en % entre version A et B, comparatif ouvertures/clics dans le rapport
- [x] Séquences : conditions si / ET / OU (ouverture, clic, réponse, qualité, score, étiquette, entreprise, champ personnalisé) + suppression d'étape
- [x] Paramètres : adresses d'envoi multiples (nom affiché, réponse, domaine, adresse par défaut)
- [x] Note de délivrabilité type Mail-tester sur 10 (authentification du domaine + qualité du message)

## Connexions API (fait)
- Boîtes d'envoi multiples : sélection de la boîte pour chaque campagne (campaigns.mailbox_id).
- Connexions sortantes (Orfeo ou URL libre) : test + import des contacts dans une nouvelle liste.
- Clés API entrantes + endpoint public GET/POST /api/public/v1/contacts (x-api-key).
- Reste : automatisation périodique des imports, envoi réel via la boîte choisie.

- Marque de l app : nom, logo, favicon, couleur (Paramètres) + version installable (manifest, icônes 192/512, apple-touch-icon).
- Vérification SPF/DKIM/DMARC réelle : DNS-over-HTTPS (Google + Cloudflare), MX/IP résolues, include du service vérifié, longueur de clé DKIM, blocklists publiques (spamcop, barracuda, uceprotect, s5h) et notes réputation = auth 60 + blocklists 25 + comportement d envoi 15.
- Personnalisation marque : nom, nom court, logo du site, favicon, icône de l app installée + bouton installer (PWA, manifeste dynamique).
- [x] Synchro Orfeo auto (toutes les 30 min) + tâches/notes dans les deux sens sur la fiche contact
- [ ] Listes de diffusion Orfeo : bloqué, l'API Orfeo ne donne ni listes ni appartenance aux étiquettes
