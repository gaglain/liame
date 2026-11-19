export type EmailStatus = "valid" | "risky" | "invalid" | "unknown" | string;

export function emailStatusLabel(status: EmailStatus, reason: string | null | undefined, fr: boolean): { label: string; detail: string; variant: "default" | "secondary" | "destructive" | "outline" } {
  const reasons: Record<string, [string, string]> = {
    ok: ["Domaine qui reçoit des emails", "Domain accepts email"],
    syntax: ["Adresse mal écrite", "Malformed address"],
    no_mx: ["Le domaine ne reçoit pas d'emails", "Domain does not accept email"],
    disposable: ["Adresse jetable", "Disposable address"],
    role: ["Adresse générique (contact@, info@…)", "Generic address (contact@, info@…)"],
  };
  const d = reason && reasons[reason] ? reasons[reason][fr ? 0 : 1] : "";
  switch (status) {
    case "valid": return { label: fr ? "Email valide" : "Valid email", detail: d, variant: "default" };
    case "risky": return { label: fr ? "Email risqué" : "Risky email", detail: d, variant: "secondary" };
    case "invalid": return { label: fr ? "Email invalide" : "Invalid email", detail: d, variant: "destructive" };
    default: return { label: fr ? "Email non vérifié" : "Email not verified", detail: "", variant: "outline" };
  }
}
