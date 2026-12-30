import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Locale = "fr" | "en";

type Dict = Record<string, { fr: string; en: string }>;

const dict: Dict = {
  brand: { fr: "Inboxly", en: "Inboxly" },
  brand_title: { fr: "Nom, logo et favicon de l'app", en: "App name, logo and favicon" },
  brand_sub: {
    fr: "Renommez l'application, importez votre logo et votre favicon, puis installez-la sur mobile ou ordinateur.",
    en: "Rename the app, upload your logo and favicon, then install it on mobile or desktop.",
  },
  brand_name: { fr: "Nom de l'application", en: "App name" },
  brand_short: { fr: "Nom court (icône)", en: "Short name (icon)" },
  brand_logo: { fr: "Logo", en: "Logo" },
  brand_favicon: { fr: "Favicon", en: "Favicon" },
  brand_color: { fr: "Couleur principale", en: "Theme color" },
  brand_remove: { fr: "Retirer", en: "Remove" },
  brand_save: { fr: "Enregistrer la marque", en: "Save branding" },
  brand_saving: { fr: "Enregistrement…", en: "Saving…" },
  brand_saved: { fr: "Marque mise à jour", en: "Branding updated" },
  brand_image_only: { fr: "Choisissez un fichier image.", en: "Please choose an image file." },
  brand_image_error: { fr: "Image illisible.", en: "Could not read this image." },
  brand_too_big: { fr: "Image trop lourde, essayez une image plus petite.", en: "Image too large, try a smaller one." },
  brand_pwa_hint: {
    fr: "Version installable : ouvrez l'app dans le navigateur puis « Ajouter à l'écran d'accueil » (mobile) ou « Installer » (ordinateur).",
    en: "Installable version: open the app in your browser then “Add to Home Screen” (mobile) or “Install” (desktop).",
  },
  brand_app_icon: { fr: "Icône de l'app (installée)", en: "App icon (installed)" },
  brand_app_icon_hint: {
    fr: "Image carrée conseillée (512×512). Utilisée sur l'écran d'accueil et dans la fenêtre de l'app installée.",
    en: "Square image recommended (512×512). Used on the home screen and in the installed app window.",
  },
  brand_install: { fr: "Installer l'app", en: "Install the app" },
  brand_installed: { fr: "App déjà installée ✓", en: "App already installed ✓" },
  brand_install_hint: {
    fr: "Sur iPhone : Partager puis « Sur l'écran d'accueil ». Sur Android/ordinateur, le bouton d'installation apparaît ici.",
    en: "On iPhone: Share then “Add to Home Screen”. On Android/desktop, the install button appears here.",
  },
  nav_features: { fr: "Fonctionnalités", en: "Features" },
  nav_pricing: { fr: "Crédits", en: "Credits" },
  nav_login: { fr: "Connexion", en: "Sign in" },
  nav_start: { fr: "Commencer", en: "Get started" },
  hero_kicker: { fr: "Emailing + CRM tout-en-un", en: "All-in-one emailing + CRM" },
  hero_title: {
    fr: "Des listes email propres, une délivrabilité maîtrisée",
    en: "Clean email lists, deliverability under control",
  },
  hero_sub: {
    fr: "Vérifiez vos adresses, obtenez un score de qualité de 0 à 100 par contact, et gardez vos bases saines. Gratuit et illimité, sans carte bancaire.",
    en: "Verify your addresses, get a 0-100 quality score per contact, and keep your lists healthy. Free and unlimited, no card required.",
  },
  hero_cta: { fr: "Vérifier mes emails", en: "Verify my emails" },
  hero_cta2: { fr: "Voir les fonctionnalités", en: "See features" },
  f1_t: { fr: "Vérification complète", en: "Full verification" },
  f1_d: {
    fr: "Syntaxe, domaine, enregistrements MX, adresses jetables et adresses génériques.",
    en: "Syntax, domain, MX records, disposable and role-based addresses.",
  },
  f2_t: { fr: "Score 0 à 100", en: "0-100 score" },
  f2_d: {
    fr: "Chaque contact reçoit une note de qualité, avec le motif exact du résultat.",
    en: "Every contact gets a quality score, with the exact reason behind it.",
  },
  f3_t: { fr: "Import en masse", en: "Bulk import" },
  f3_d: {
    fr: "Collez jusqu'à 1 000 adresses par lot et exportez le résultat en CSV.",
    en: "Paste up to 1,000 addresses per batch and export results as CSV.",
  },
  f4_t: { fr: "Illimité et gratuit", en: "Unlimited and free" },
  f4_d: {
    fr: "Vérifiez autant d'adresses que vous voulez. Aucun crédit, aucun abonnement, aucune limite.",
    en: "Verify as many addresses as you want. No credits, no subscription, no limits.",
  },
  auth_title: { fr: "Accéder à votre espace", en: "Access your workspace" },
  auth_signin: { fr: "Se connecter", en: "Sign in" },
  auth_signup: { fr: "Créer un compte", en: "Create account" },
  auth_google: { fr: "Continuer avec Google", en: "Continue with Google" },
  auth_email: { fr: "Adresse email", en: "Email address" },
  auth_password: { fr: "Mot de passe", en: "Password" },
  auth_name: { fr: "Nom complet", en: "Full name" },
  auth_company: { fr: "Société", en: "Company" },
  auth_have: { fr: "Déjà un compte ?", en: "Already have an account?" },
  auth_no: { fr: "Pas encore de compte ?", en: "No account yet?" },
  auth_check: {
    fr: "Vérifiez votre boîte mail pour confirmer votre adresse.",
    en: "Check your inbox to confirm your address.",
  },
  dash_title: { fr: "Vérificateur d'emails", en: "Email verifier" },
  dash_sub: {
    fr: "Collez vos adresses, une par ligne (ou séparées par des virgules).",
    en: "Paste your addresses, one per line (or comma separated).",
  },
  dash_run: { fr: "Lancer la vérification", en: "Run verification" },
  dash_running: { fr: "Vérification en cours…", en: "Verifying…" },
  dash_credits: { fr: "Crédits", en: "Credits" },
  dash_unlimited: { fr: "Illimité · Gratuit", en: "Unlimited · Free" },
  dash_list_name: { fr: "Nom de la liste (optionnel)", en: "List name (optional)" },
  dash_results: { fr: "Résultats", en: "Results" },
  dash_export: { fr: "Exporter en CSV", en: "Export CSV" },
  dash_empty: { fr: "Aucune adresse vérifiée pour l'instant.", en: "No addresses verified yet." },
  col_email: { fr: "Adresse", en: "Address" },
  col_status: { fr: "Statut", en: "Status" },
  col_score: { fr: "Score", en: "Score" },
  col_reason: { fr: "Détail", en: "Detail" },
  col_date: { fr: "Date", en: "Date" },
  st_valid: { fr: "Valide", en: "Valid" },
  st_risky: { fr: "À risque", en: "Risky" },
  st_invalid: { fr: "Invalide", en: "Invalid" },
  st_unknown: { fr: "Inconnu", en: "Unknown" },
  stat_total: { fr: "Adresses vérifiées", en: "Verified addresses" },
  stat_valid: { fr: "Valides", en: "Valid" },
  stat_risky: { fr: "À risque", en: "Risky" },
  stat_invalid: { fr: "Invalides", en: "Invalid" },
  signout: { fr: "Déconnexion", en: "Sign out" },
  no_credits: { fr: "Crédits insuffisants.", en: "Not enough credits." },
  reason_syntax: { fr: "Syntaxe invalide", en: "Invalid syntax" },
  reason_no_mx: { fr: "Domaine sans serveur mail", en: "Domain has no mail server" },
  reason_disposable: { fr: "Adresse jetable", en: "Disposable address" },
  reason_role: { fr: "Adresse générique", en: "Role-based address" },
  reason_ok: { fr: "Domaine et format valides", en: "Valid format and domain" },

  // Navigation
  nav_overview: { fr: "Tableau de bord", en: "Dashboard" },
  nav_orfeo: { fr: "Données Orfeo", en: "Orfeo data" },
  nav_places: { fr: "Contacts par lieu", en: "Contacts by place" },
  nav_chat: { fr: "Discussion d'équipe", en: "Team chat" },
  nav_verifier: { fr: "Vérificateur", en: "Verifier" },
  nav_campaigns: { fr: "Campagnes", en: "Campaigns" },
  nav_sequences: { fr: "Séquences", en: "Sequences" },
  nav_crm: { fr: "CRM", en: "CRM" },
  nav_lists: { fr: "Listes", en: "Lists" },
  lists_title: { fr: "Listes de contacts", en: "Contact lists" },
  lists_sub: {
    fr: "Créez, renommez, videz ou supprimez vos listes, et importez un fichier CSV.",
    en: "Create, rename, empty or delete your lists, and import a CSV file.",
  },
  lists_new: { fr: "Nouvelle liste", en: "New list" },
  lists_name: { fr: "Nom de la liste", en: "List name" },
  lists_name_ph: { fr: "Prospects septembre", en: "September prospects" },
  lists_all: { fr: "Mes listes", en: "My lists" },
  lists_empty: { fr: "Aucune liste pour l'instant.", en: "No list yet." },
  lists_contacts: { fr: "contacts", en: "contacts" },
  lists_created: { fr: "Liste créée.", en: "List created." },
  lists_renamed: { fr: "Liste renommée.", en: "List renamed." },
  lists_deleted: { fr: "Liste supprimée.", en: "List deleted." },
  lists_rename: { fr: "Renommer", en: "Rename" },
  lists_rename_save: { fr: "Enregistrer", en: "Save" },
  lists_cancel: { fr: "Annuler", en: "Cancel" },
  lists_empty_action: { fr: "Vider", en: "Empty" },
  lists_emptied: { fr: "contacts supprimés.", en: "contacts removed." },
  lists_empty_confirm: {
    fr: "Vider cette liste ? Les contacts déjà dans le CRM sont conservés.",
    en: "Empty this list? Contacts already in the CRM are kept.",
  },
  lists_delete_confirm: {
    fr: "Supprimer cette liste ? Les contacts sont conservés sans liste.",
    en: "Delete this list? Contacts are kept without a list.",
  },
  lists_delete_all: { fr: "Supprimer avec les contacts", en: "Delete with contacts" },
  lists_delete_all_confirm: {
    fr: "Supprimer cette liste ET tous ses contacts ? Action définitive.",
    en: "Delete this list AND all its contacts? This cannot be undone.",
  },
  lists_import: { fr: "Import CSV", en: "CSV import" },
  lists_import_target: { fr: "Importer dans", en: "Import into" },
  lists_import_new: { fr: "Une nouvelle liste", en: "A new list" },
  lists_import_hint: {
    fr: "Fichier CSV ou TXT. Les adresses en double sont ignorées.",
    en: "CSV or TXT file. Duplicate addresses are ignored.",
  },
  lists_imported: { fr: "importés", en: "imported" },
  lists_skipped: { fr: "doublons ignorés", en: "duplicates skipped" },
  lists_unassigned: { fr: "contacts sans liste.", en: "contacts without a list." },
  sends_dispatch: { fr: "Envoyer les emails dus", en: "Send due emails" },
  sends_dispatch_done: { fr: "emails envoyés avec suivi réel", en: "emails sent with real tracking" },
  sends_dispatch_failed: { fr: "échecs", en: "failed" },
  sends_opens_short: { fr: "ouv.", en: "opens" },
  sends_clicks_short: { fr: "clics", en: "clicks" },
  dedupe_title: { fr: "Dédoublonnage des contacts", en: "Contact deduplication" },
  dedupe_sub: {
    fr: "Une seule fiche par adresse email. Les variantes (points Gmail, alias +tag) sont regroupées.",
    en: "One record per email address. Variants (Gmail dots, +tag aliases) are grouped.",
  },
  dedupe_total: { fr: "Contacts", en: "Contacts" },
  dedupe_unique: { fr: "Fiches uniques", en: "Unique records" },
  dedupe_dupes: { fr: "Doublons détectés", en: "Duplicates found" },
  dedupe_none: { fr: "Aucun doublon. Votre base est propre.", en: "No duplicates. Your base is clean." },
  dedupe_merge_all: { fr: "Fusionner tous les doublons", en: "Merge all duplicates" },
  dedupe_merge: { fr: "Fusionner", en: "Merge" },
  dedupe_keep: { fr: "Fiche conservée", en: "Record kept" },
  dedupe_removed: { fr: "doublons fusionnés", en: "duplicates merged" },
  dedupe_confirm: {
    fr: "Fusionner ces fiches en une seule ? Les informations et l'historique sont conservés.",
    en: "Merge these records into one? Information and history are kept.",
  },
  nav_deliverability: { fr: "Délivrabilité", en: "Deliverability" },
  nav_authentication: { fr: "SPF / DKIM / DMARC", en: "SPF / DKIM / DMARC" },
  nav_ai: { fr: "Agent IA", en: "AI agent" },
  nav_analytics: { fr: "Analytics", en: "Analytics" },
  nav_settings: { fr: "Paramètres", en: "Settings" },
  nav_keys: { fr: "Clés", en: "Keys" },
  nav_approvals: { fr: "Inscriptions", en: "Sign-ups" },
  nav_mailboxes: { fr: "Boîtes d'envoi", en: "Sending mailboxes" },
  keys_title: { fr: "Clés", en: "Keys" },
  keys_sub: {
    fr: "Vos clés Orfeo, vos clés d'API de suivi et vos clés de fournisseurs d'enrichissement, testables en un clic.",
    en: "Your Orfeo keys, tracking API keys and enrichment provider keys, testable in one click.",
  },
  nav_main: { fr: "Navigation principale", en: "Main navigation" },
  nav_group_marketing: { fr: "Marketing", en: "Marketing" },
  nav_group_contacts: { fr: "Contacts", en: "Contacts" },
  nav_group_deliverability: { fr: "Délivrabilité", en: "Deliverability" },
  nav_group_analysis: { fr: "Analyse", en: "Analysis" },
  nav_group_configuration: { fr: "Configuration", en: "Configuration" },
  nav_open: { fr: "Ouvrir le menu", en: "Open menu" },
  nav_close: { fr: "Fermer le menu", en: "Close menu" },
  nav_collapse: { fr: "Réduire le menu", en: "Collapse menu" },
  nav_expand: { fr: "Développer le menu", en: "Expand menu" },

  // Common
  create: { fr: "Créer", en: "Create" },
  add: { fr: "Ajouter", en: "Add" },
  delete: { fr: "Supprimer", en: "Delete" },
  done: { fr: "Terminé", en: "Done" },
  reopen: { fr: "Rouvrir", en: "Reopen" },
  pause: { fr: "Mettre en pause", en: "Pause" },
  activate: { fr: "Activer", en: "Activate" },

  // Campaigns
  camp_new: { fr: "Nouvelle campagne", en: "New campaign" },
  camp_sub: {
    fr: "Objet, test A/B, préheader, liste de destinataires et planification.",
    en: "Subject, A/B test, preheader, recipient list and scheduling.",
  },
  camp_name: { fr: "Nom de la campagne", en: "Campaign name" },
  camp_subject_a: { fr: "Objet (version A)", en: "Subject (version A)" },
  camp_subject_b: { fr: "Objet (version B, optionnel)", en: "Subject (version B, optional)" },
  camp_preheader: { fr: "Préheader", en: "Preheader" },
  camp_body: { fr: "Corps du message", en: "Message body" },
  camp_all_contacts: { fr: "Tous les contacts", en: "All contacts" },
  camp_save: { fr: "Enregistrer la campagne", en: "Save campaign" },
  camp_saved: { fr: "Campagne enregistrée.", en: "Campaign saved." },
  camp_list: { fr: "Mes campagnes", en: "My campaigns" },
  camp_empty: { fr: "Aucune campagne pour l'instant.", en: "No campaigns yet." },
  camp_queue: { fr: "Mettre en file d'envoi", en: "Queue for sending" },
  camp_recipients: { fr: "destinataires", en: "recipients" },
  camp_opens: { fr: "ouvertures", en: "opens" },
  nav_sends: { fr: "Envois", en: "Sends" },
  nav_email_tracking: { fr: "Suivi des emails", en: "Email tracking" },
  nav_templates: { fr: "Modèles d'emails", en: "Email templates" },
  nav_prospects: { fr: "Prospects", en: "Prospects" },
  nav_forms: { fr: "Formulaires", en: "Forms" },
  nav_inbox: { fr: "Messagerie", en: "Mailbox" },
  nav_calendar: { fr: "Calendrier d'envoi", en: "Sending calendar" },
  nav_contacts_tracking: { fr: "Suivi par contact", en: "Contact tracking" },
  nav_media: { fr: "Bibliothèque de médias", en: "Media library" },
  nav_link_clicks: { fr: "Clics par lien", en: "Clicks by link" },
  nav_segments_tracking: { fr: "Suivi par segment", en: "Segment tracking" },
  ctrack_title: { fr: "Suivi par contact", en: "Contact tracking" },
  ctrack_sub: {
    fr: "Ouvertures, clics et historique complet par adresse email, liés aux statistiques de vos envois.",
    en: "Opens, clicks and full history per email address, linked to your send statistics.",
  },
  ctrack_contacts: { fr: "Contacts suivis", en: "Tracked contacts" },
  ctrack_engaged: { fr: "Contacts engagés", en: "Engaged contacts" },
  ctrack_list: { fr: "Adresses", en: "Addresses" },
  ctrack_search: { fr: "Rechercher une adresse…", en: "Search an address…" },
  ctrack_email: { fr: "Adresse", en: "Address" },
  ctrack_sends: { fr: "Envois", en: "Sends" },
  ctrack_last_activity: { fr: "Dernière activité", en: "Last activity" },
  ctrack_last_link: { fr: "Dernier lien cliqué", en: "Last clicked link" },
  ctrack_history: { fr: "Historique", en: "History" },
  ctrack_view_history: { fr: "Voir l'historique", en: "View history" },
  ctrack_history_for: { fr: "Historique de", en: "History of" },
  ctrack_history_empty: { fr: "Aucun envoi pour cette adresse.", en: "No sends for this address." },
  ctrack_empty: { fr: "Aucune donnée de suivi pour le moment.", en: "No tracking data yet." },
  ctrack_open_rate: { fr: "Taux d'ouverture", en: "Open rate" },
  ctrack_click_rate: { fr: "Taux de clic", en: "Click rate" },
  ctrack_resend: { fr: "Relancer les non-ouverts", en: "Resend to unopened" },
  ctrack_resend_one: { fr: "Relancer", en: "Resend" },
  ctrack_resend_running: { fr: "Relance en cours…", en: "Resending…" },
  ctrack_resend_done: { fr: "relances envoyées", en: "follow-ups sent" },
  ctrack_resend_none: { fr: "Aucun courriel non ouvert à relancer.", en: "No unopened emails to resend." },
  segs_title: { fr: "Suivi par segment", en: "Segment tracking" },
  segs_sub: {
    fr: "Statistiques d'ouvertures et de clics regroupées par étiquette de contact, issues des mêmes données réelles que la page Envois.",
    en: "Open and click statistics grouped by contact tag, from the same real data as the Sends page.",
  },
  segs_segments: { fr: "Segments", en: "Segments" },
  segs_untagged: { fr: "Sans étiquette", en: "Untagged" },
  segs_tag: { fr: "Étiquette", en: "Tag" },
  segs_contacts: { fr: "Contacts", en: "Contacts" },
  segs_sends: { fr: "Envois", en: "Sends" },
  segs_open_rate: { fr: "Taux d'ouverture", en: "Open rate" },
  segs_click_rate: { fr: "Taux de clic", en: "Click rate" },
  segs_last_activity: { fr: "Dernière activité", en: "Last activity" },
  segs_all_tags: { fr: "Toutes les étiquettes", en: "All tags" },
  segs_filter_tag: { fr: "Filtrer par étiquette", en: "Filter by tag" },
  segs_search: { fr: "Rechercher une adresse…", en: "Search an address…" },
  segs_empty: { fr: "Aucune donnée de suivi pour ces critères.", en: "No tracking data for these filters." },
  segs_loading: { fr: "Chargement…", en: "Loading…" },

  nav_enrichment: { fr: "Enrichissement", en: "Enrichment" },
  enr_title: { fr: "Enrichissement des contacts", en: "Contact enrichment" },
  enr_sub: {
    fr: "Retrouvez le prénom, le nom, l'entreprise, le site web et le profil LinkedIn à partir de l'adresse email.",
    en: "Recover first name, last name, company, website and LinkedIn profile from the email address.",
  },
  enr_contacts: { fr: "Contacts", en: "Contacts" },
  enr_enriched: { fr: "Enrichis", en: "Enriched" },
  enr_with_name: { fr: "Avec un nom", en: "With a name" },
  enr_with_company: { fr: "Avec une entreprise", en: "With a company" },
  enr_run: { fr: "Enrichir maintenant", en: "Enrich now" },
  enr_run_selected: { fr: "Enrichir la sélection", en: "Enrich selection" },
  enr_running: { fr: "Enrichissement en cours…", en: "Enrichment running…" },
  enr_done: { fr: "contacts enrichis.", en: "contacts enriched." },
  enr_failed: { fr: "Enrichissement impossible.", en: "Enrichment failed." },
  enr_all_lists: { fr: "Toutes les listes", en: "All lists" },
  enr_list: { fr: "Liste", en: "List" },
  enr_only_missing: { fr: "Uniquement les contacts non enrichis", en: "Only contacts not yet enriched" },
  enr_search: { fr: "Rechercher une adresse…", en: "Search an address…" },
  enr_table: { fr: "Résultats", en: "Results" },
  enr_email: { fr: "Adresse", en: "Address" },
  enr_name: { fr: "Nom", en: "Name" },
  enr_company: { fr: "Entreprise", en: "Company" },
  enr_links: { fr: "Liens", en: "Links" },
  enr_linkedin: { fr: "LinkedIn", en: "LinkedIn" },
  enr_google: { fr: "Google", en: "Google" },
  enr_twitter: { fr: "X / Twitter", en: "X / Twitter" },
  enr_job: { fr: "Fonction", en: "Job function" },
  enr_industry: { fr: "Secteur", en: "Industry" },
  enr_city: { fr: "Ville", en: "City" },
  enr_confidence: { fr: "Confiance", en: "Confidence" },
  enr_company_linkedin: { fr: "LinkedIn entreprise", en: "Company LinkedIn" },
  enr_website: { fr: "Site web", en: "Website" },
  enr_empty: { fr: "Aucun contact pour ces critères.", en: "No contact for these filters." },
  enr_loading: { fr: "Chargement…", en: "Loading…" },
  enr_export: { fr: "Exporter CSV", en: "Export CSV" },
  enr_note: {
    fr: "Gratuit et illimité : l'enrichissement s'appuie sur l'adresse, le domaine et le site public. LinkedIn n'autorise pas la recherche automatique de profils : nous fournissons un lien de recherche prêt à ouvrir.",
    en: "Free and unlimited: enrichment uses the address, the domain and the public website. LinkedIn does not allow automated profile lookups, so we provide a ready-to-open search link.",
  },
  enr_select_all: { fr: "Tout sélectionner", en: "Select all" },
  enr_selected: { fr: "sélectionné(s)", en: "selected" },

  sends_title: { fr: "Envois", en: "Sends" },
  sends_sub: {
    fr: "Chaque email de vos campagnes avec son destinataire, son heure, son statut et son suivi.",
    en: "Every campaign email with its recipient, time, status and tracking.",
  },
  sends_log: { fr: "Journal des envois", en: "Send log" },
  sends_total: { fr: "Emails au total", en: "Total emails" },
  sends_search: { fr: "Rechercher un destinataire…", en: "Search a recipient…" },
  sends_all: { fr: "Tous les statuts", en: "All statuses" },
  sends_all_campaigns: { fr: "Toutes les campagnes", en: "All campaigns" },
  sends_campaign: { fr: "Campagne", en: "Campaign" },
  sends_recipient: { fr: "Destinataire", en: "Recipient" },
  sends_scheduled: { fr: "Heure prévue", en: "Scheduled time" },
  sends_sent_at: { fr: "Heure d'envoi", en: "Sent at" },
  sends_engagement: { fr: "Engagement", en: "Engagement" },
  sends_tracking: { fr: "Suivi", en: "Tracking" },
  sends_follow: { fr: "Voir le suivi", en: "View tracking" },
  sends_empty: { fr: "Aucun envoi pour l'instant.", en: "No sends yet." },
  sends_loading: { fr: "Chargement…", en: "Loading…" },
  st_pending: { fr: "En attente", en: "Pending" },
  st_sent: { fr: "Envoyé", en: "Sent" },
  st_opened: { fr: "Ouvert", en: "Opened" },
  st_clicked: { fr: "Cliqué", en: "Clicked" },
  st_bounced: { fr: "Rejeté", en: "Bounced" },
  st_unsubscribed: { fr: "Désabonné", en: "Unsubscribed" },
  st_unsub: { fr: "Désabonné", en: "Unsubscribed" },
  camp_clicks: { fr: "clics", en: "clicks" },
  camp_status_draft: { fr: "Brouillon", en: "Draft" },
  camp_status_scheduled: { fr: "Planifiée", en: "Scheduled" },
  camp_status_queued: { fr: "En file d'envoi", en: "Queued" },
  camp_status_sent: { fr: "Envoyée", en: "Sent" },

  // Sequences
  seq_new: { fr: "Nouvelle séquence", en: "New sequence" },
  seq_sub: {
    fr: "Enchaînez email, LinkedIn, téléphone et SMS avec un délai entre chaque étape.",
    en: "Chain email, LinkedIn, phone and SMS with a delay between each step.",
  },
  seq_name: { fr: "Nom de la séquence", en: "Sequence name" },
  seq_add_step: { fr: "Ajouter une étape", en: "Add a step" },
  seq_step_added: { fr: "Étape ajoutée.", en: "Step added." },
  seq_pick: { fr: "Choisir une séquence", en: "Pick a sequence" },
  seq_delay: { fr: "Délai (jours)", en: "Delay (days)" },
  seq_no_steps: { fr: "Aucune étape.", en: "No steps yet." },
  seq_status_draft: { fr: "Brouillon", en: "Draft" },
  seq_status_active: { fr: "Active", en: "Active" },
  seq_status_paused: { fr: "En pause", en: "Paused" },
  ch_email: { fr: "Email", en: "Email" },
  ch_linkedin: { fr: "LinkedIn", en: "LinkedIn" },
  ch_phone: { fr: "Téléphone", en: "Phone" },
  ch_sms: { fr: "SMS", en: "SMS" },

  // CRM
  crm_stat_companies: { fr: "Entreprises", en: "Companies" },
  crm_stat_contacts: { fr: "Contacts", en: "Contacts" },
  crm_stat_deals: { fr: "Deals", en: "Deals" },
  crm_stat_pipeline: { fr: "Pipeline", en: "Pipeline" },
  crm_new_company: { fr: "Nouvelle entreprise", en: "New company" },
  crm_company_name: { fr: "Nom de l'entreprise", en: "Company name" },
  crm_industry: { fr: "Secteur", en: "Industry" },
  crm_notes: { fr: "Notes", en: "Notes" },
  crm_new_deal: { fr: "Nouveau deal", en: "New deal" },
  crm_deal_title: { fr: "Intitulé du deal", en: "Deal title" },
  crm_no_company: { fr: "Sans entreprise", en: "No company" },
  crm_pipeline: { fr: "Pipeline commercial", en: "Sales pipeline" },
  crm_activities: { fr: "Activités", en: "Activities" },
  crm_activity_subject: { fr: "Objet de l'activité", en: "Activity subject" },
  crm_no_activity: { fr: "Aucune activité.", en: "No activities yet." },
  stage_new: { fr: "Nouveau", en: "New" },
  stage_qualified: { fr: "Qualifié", en: "Qualified" },
  stage_proposal: { fr: "Proposition", en: "Proposal" },
  stage_won: { fr: "Gagné", en: "Won" },
  stage_lost: { fr: "Perdu", en: "Lost" },
  act_note: { fr: "Note", en: "Note" },
  act_call: { fr: "Appel", en: "Call" },
  act_email: { fr: "Email", en: "Email" },
  act_task: { fr: "Tâche", en: "Task" },
  act_meeting: { fr: "Rendez-vous", en: "Meeting" },

  // Deliverability
  del_title: { fr: "Audit de délivrabilité", en: "Deliverability audit" },
  del_sub: {
    fr: "Vérifiez les enregistrements MX, SPF, DKIM et DMARC de votre domaine d'envoi.",
    en: "Check the MX, SPF, DKIM and DMARC records of your sending domain.",
  },
  del_run: { fr: "Analyser le domaine", en: "Analyze domain" },
  del_running: { fr: "Analyse en cours…", en: "Analyzing…" },
  del_history: { fr: "Analyses récentes", en: "Recent audits" },
  del_empty: { fr: "Aucune analyse pour l'instant.", en: "No audits yet." },

  // AI agent
  ai_title: { fr: "Agent IA de campagnes", en: "AI campaign agent" },
  ai_sub: {
    fr: "Décrivez votre objectif : l'IA rédige l'objet A/B, le préheader, le message, l'appel à l'action et le titre de landing page.",
    en: "Describe your goal: the AI writes the A/B subject, preheader, body, call to action and landing page headline.",
  },
  ai_goal: {
    fr: "Objectif de la campagne (ex : obtenir des démos auprès de DRH de PME)",
    en: "Campaign goal (e.g. book demos with HR directors at SMBs)",
  },
  ai_audience: { fr: "Audience ciblée", en: "Target audience" },
  ai_run: { fr: "Générer la campagne", en: "Generate campaign" },
  ai_running: { fr: "Génération en cours…", en: "Generating…" },
  ai_save: { fr: "Enregistrer comme campagne", en: "Save as campaign" },
  ai_landing: { fr: "Titre de landing page", en: "Landing page headline" },
  ai_rate_limited: {
    fr: "Trop de demandes d'un coup, réessayez dans un instant.",
    en: "Too many requests at once, try again in a moment.",
  },
  ai_payment: {
    fr: "La génération IA est momentanément indisponible sur cet espace.",
    en: "AI generation is temporarily unavailable for this workspace.",
  },
  tone_professional: { fr: "Professionnel", en: "Professional" },
  tone_friendly: { fr: "Chaleureux", en: "Friendly" },
  tone_direct: { fr: "Direct", en: "Direct" },
  tone_premium: { fr: "Premium", en: "Premium" },

  // Analytics
  an_campaigns: { fr: "Campagnes", en: "Campaigns" },
  an_quality: { fr: "Qualité des bases", en: "List quality" },
  an_engagement: { fr: "Engagement", en: "Engagement" },
  an_bounces: { fr: "Bounces", en: "Bounces" },
  an_unsub: { fr: "Désabonnements", en: "Unsubscribes" },
};

const LocaleContext = createContext<{
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: string) => string;
}>({ locale: "fr", setLocale: () => {}, t: (k) => k });

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>("fr");

  useEffect(() => {
    const stored = window.localStorage.getItem("locale");
    if (stored === "fr" || stored === "en") setLocale(stored);
  }, []);

  const update = (l: Locale) => {
    setLocale(l);
    window.localStorage.setItem("locale", l);
  };

  const t = (key: string) => dict[key]?.[locale] ?? key;

  return (
    <LocaleContext.Provider value={{ locale, setLocale: update, t }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useI18n() {
  return useContext(LocaleContext);
}

export function reasonKey(reason: string | null) {
  switch (reason) {
    case "syntax":
      return "reason_syntax";
    case "no_mx":
      return "reason_no_mx";
    case "disposable":
      return "reason_disposable";
    case "role":
      return "reason_role";
    default:
      return "reason_ok";
  }
}
