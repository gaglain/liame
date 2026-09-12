import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Locale = "fr" | "en";

type Dict = Record<string, { fr: string; en: string }>;

const dict: Dict = {
  brand: { fr: "Inboxly", en: "Inboxly" },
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
