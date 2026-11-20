import { useMemo, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { analyzeSpamRisk } from "@/lib/spam-check";
import { renderPersonalizedText } from "@/lib/personalize";

export function SpamCheckerCard() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const [subject, setSubject] = useState("Spectacle d'automne pour {{structure|votre lieu}}");
  const [body, setBody] = useState(
    "{Bonjour|Salut} {{prenom|Madame, Monsieur}},\n\n{Nous préparons la tournée|Nous lançons les dates} de notre prochain spectacle et aimerions vous partager le dossier artistique.\n\nDites-moi si vous préférez ne plus recevoir nos nouvelles.",
  );
  const [seed, setSeed] = useState(0);

  const report = useMemo(() => analyzeSpamRisk(subject, body), [subject, body]);
  const preview = useMemo(() => {
    const sample = { first_name: "Claire", structure: "Théâtre du Nord", ville: "Lille" };
    return {
      subject: renderPersonalizedText(subject, sample),
      body: renderPersonalizedText(body, sample),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, body, seed]);

  const badgeClass =
    report.level === "safe"
      ? "border-success/30 bg-success/10 text-success"
      : report.level === "warning"
        ? "border-warning/40 bg-warning/10 text-foreground"
        : "border-destructive/30 bg-destructive/10 text-destructive";

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            {report.level === "safe" ? (
              <ShieldCheck className="h-5 w-5 text-success" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-destructive" />
            )}
            {fr ? "Test anti-spam & aperçu spintax avant envoi" : "Pre-send spam check & spintax preview"}
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {fr
              ? "Vérifiez votre objet et votre texte pour éviter les filtres anti-spam, et testez vos variations {option1|option2} et textes de secours {{prenom|Bonjour}}."
              : "Check your subject and body against spam triggers, and preview {option1|option2} variations and {{first_name|Hello}} fallbacks."}
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-sm font-semibold ${badgeClass}`}>
          {report.score}/100 ·{" "}
          {report.level === "safe"
            ? fr ? "Sûr" : "Safe"
            : report.level === "warning"
              ? fr ? "À ajuster" : "Review"
              : fr ? "Risque spam" : "Spam risk"}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        <Input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={fr ? "Objet de l'email" : "Email subject"}
        />
        <Textarea
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={fr ? "Corps de l'email…" : "Email body…"}
        />

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
            <p className="font-medium">{fr ? "Diagnostic anti-spam" : "Spam diagnostic"}</p>
            {report.issues.map((i) => (
              <p key={i.id} className="text-destructive">
                • {fr ? i.fr : i.en} (-{i.penalty})
              </p>
            ))}
            {report.positives.map((p, idx) => (
              <p key={idx} className="text-success">
                ✓ {fr ? p.fr : p.en}
              </p>
            ))}
          </div>

          <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{fr ? "Exemple de rendu (Claire · Théâtre du Nord)" : "Sample preview"}</p>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSeed((s) => s + 1)}>
                {fr ? "Autre variante" : "Roll variation"}
              </Button>
            </div>
            <p className="font-medium text-foreground">{preview.subject}</p>
            <p className="whitespace-pre-wrap text-muted-foreground">{preview.body}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}