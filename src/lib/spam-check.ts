/**
 * Pre-send spam risk analyser (Lemwarm-style).
 * Evaluates subject + email body on concrete deliverability signals and returns
 * a 0-100 score (higher is safer) plus actionable French/English recommendations.
 */

export type SpamIssue = {
  id: string;
  severity: "high" | "medium" | "low";
  penalty: number;
  fr: string;
  en: string;
};

export type SpamCheckResult = {
  score: number;
  level: "safe" | "warning" | "risk";
  issues: SpamIssue[];
  positives: { fr: string; en: string }[];
};

const SPAM_WORDS = [
  "gratuit",
  "100% gratuit",
  "urgent",
  "offre limitée",
  "offre exceptionnelle",
  "cliquez ici",
  "gagnez",
  "argent facile",
  "garanti",
  "sans risque",
  "promotion exclusive",
  "free",
  "act now",
  "limited time",
  "click here",
  "guaranteed",
  "buy now",
  "winner",
  "cash bonus",
];

const SHORTENERS = /\b(bit\.ly|tinyurl\.com|t\.co|ow\.ly|is\.gd|cutt\.ly|rb\.gy)\b/i;

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function analyzeSpamRisk(subject: string, body: string): SpamCheckResult {
  const issues: SpamIssue[] = [];
  const positives: { fr: string; en: string }[] = [];
  const cleanSubject = subject.trim();
  const plainBody = stripHtml(body);
  const combinedLower = `${cleanSubject} ${plainBody}`.toLowerCase();

  if (!cleanSubject) {
    issues.push({
      id: "empty_subject",
      severity: "high",
      penalty: 20,
      fr: "Objet manquant : un email sans objet est presque toujours filtré.",
      en: "Missing subject line: emails without a subject are heavily filtered.",
    });
  } else {
    if (cleanSubject.length > 75) {
      issues.push({
        id: "long_subject",
        severity: "low",
        penalty: 6,
        fr: `Objet long (${cleanSubject.length} caractères) : visez moins de 60 caractères.`,
        en: `Long subject (${cleanSubject.length} chars): aim for under 60 characters.`,
      });
    }
    const letters = cleanSubject.replace(/[^a-zA-ZÀ-ÿ]/g, "");
    const upper = letters.replace(/[^A-ZÀ-Ý]/g, "");
    if (letters.length >= 6 && upper.length / letters.length > 0.55) {
      issues.push({
        id: "caps_subject",
        severity: "high",
        penalty: 18,
        fr: "Trop de MAJUSCULES dans l'objet : signal fort de spam.",
        en: "Too many ALL CAPS in the subject: strong spam trigger.",
      });
    }
    if (/[!?]{2,}/.test(cleanSubject) || (cleanSubject.match(/!/g)?.length ?? 0) >= 2) {
      issues.push({
        id: "punctuation_subject",
        severity: "medium",
        penalty: 10,
        fr: "Excès de points d'exclamation ou d'interrogation dans l'objet.",
        en: "Excessive exclamation or question marks in the subject.",
      });
    }
  }

  const matchedWords = SPAM_WORDS.filter((w) => combinedLower.includes(w));
  if (matchedWords.length > 0) {
    const penalty = Math.min(28, matchedWords.length * 8);
    issues.push({
      id: "spam_words",
      severity: matchedWords.length >= 3 ? "high" : "medium",
      penalty,
      fr: `Mots commerciaux à risque détectés : ${matchedWords.slice(0, 5).join(", ")}.`,
      en: `Spam-trigger words detected: ${matchedWords.slice(0, 5).join(", ")}.`,
    });
  } else {
    positives.push({
      fr: "Aucun mot déclencheur de spam détecté",
      en: "No spam-trigger words detected",
    });
  }

  const links = body.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
  if (links.length > 4) {
    issues.push({
      id: "many_links",
      severity: "medium",
      penalty: 12,
      fr: `${links.length} liens dans l'email : en prospection, limitez-vous à 1 ou 2 liens.`,
      en: `${links.length} links in the email: for outreach, stick to 1 or 2 links.`,
    });
  }
  if (SHORTENERS.test(body)) {
    issues.push({
      id: "url_shortener",
      severity: "high",
      penalty: 20,
      fr: "Raccourcisseur d'URL détecté (bit.ly, tinyurl…) : très mal vu par les filtres anti-spam.",
      en: "URL shortener detected (bit.ly, tinyurl...): heavily penalized by spam filters.",
    });
  }

  const wordCount = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : 0;
  if (wordCount < 15) {
    issues.push({
      id: "too_short",
      severity: "low",
      penalty: 8,
      fr: "Texte très court : ajoutez un peu de contexte personnalisé.",
      en: "Very short message: add a bit of personalised context.",
    });
  } else if (wordCount <= 220) {
    positives.push({
      fr: `Longueur idéale pour la prospection (${wordCount} mots)`,
      en: `Ideal outreach length (${wordCount} words)`,
    });
  }

  const hasPersonalization = /\{\{[^}]+\}\}/.test(`${cleanSubject} ${body}`);
  if (hasPersonalization) {
    positives.push({
      fr: "Personnalisation dynamique détectée ({{...}})",
      en: "Dynamic personalisation detected ({{...}})",
    });
  }

  const hasSpintax = /\{[^{}]+\|[^{}]+\}/.test(`${cleanSubject} ${body}`);
  if (hasSpintax) {
    positives.push({
      fr: "Variations de texte (spintax) activées",
      en: "Text variations (spintax) active",
    });
  }

  const hasUnsub = /désinscri|désabonn|desinscri|desabonn|ne plus recevoir|unsubscribe|opt.?out/i.test(plainBody);
  if (!hasUnsub) {
    issues.push({
      id: "no_unsub",
      severity: "low",
      penalty: 6,
      fr: "Aucune mention pour ne plus être contacté (ex. « Dites-le-moi si vous préférez ne plus recevoir nos nouvelles »).",
      en: "No opt-out line (e.g. 'Let me know if you prefer not to hear from us').",
    });
  } else {
    positives.push({
      fr: "Mention de désinscription présente",
      en: "Opt-out mention present",
    });
  }

  const penaltySum = issues.reduce((acc, i) => acc + i.penalty, 0);
  const score = Math.max(0, Math.min(100, 100 - penaltySum));
  const level: SpamCheckResult["level"] = score >= 80 ? "safe" : score >= 55 ? "warning" : "risk";

  return { score, level, issues, positives };
}