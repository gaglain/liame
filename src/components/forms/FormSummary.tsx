import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatSlot, type DateFormat, type FormField } from "@/lib/forms-shared";
import { summarizeResponses, type FieldSummary } from "@/lib/forms-summary";
import { DatePollTable } from "./DatePollTable";
import { TimedMedia } from "./TimedMedia";
import { useOwnerMediaSrc } from "./FieldExtras";

/** Survey summary: one card per question, computed over every response. */
export function FormSummary({ fields, answers, dateFormat }: { fields: FormField[]; answers: Record<string, string>[]; dateFormat: DateFormat }) {
  const summaries = summarizeResponses(fields, answers);
  if (!answers.length) return <p className="text-sm text-muted-foreground">Aucune réponse pour l'instant : le résumé apparaîtra dès la première.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {summaries.map((s) => (
        <Card key={s.field.id} className={s.kind === "datepoll" || s.kind === "media" ? "lg:col-span-2" : ""}>
          <CardHeader className="pb-2"><CardTitle className="text-base">{s.field.label}</CardTitle>
            <p className="text-xs text-muted-foreground">{s.answered} réponse(s) sur {answers.length}</p></CardHeader>
          <CardContent><Body s={s} dateFormat={dateFormat} /></CardContent>
        </Card>
      ))}
    </div>
  );
}

function Body({ s, dateFormat }: { s: FieldSummary; dateFormat: DateFormat }) {
  if (s.kind === "choice") return (
    <ul className="space-y-2">{s.options.map((o) => (
      <li key={o.label}>
        <div className="flex justify-between gap-2 text-sm"><span className="min-w-0 truncate">{o.label}</span><span className="shrink-0 text-muted-foreground">{o.count} · {o.pct} %</span></div>
        <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, o.pct)}%` }} /></div>
      </li>))}</ul>
  );
  if (s.kind === "number") return (
    <div className="grid grid-cols-3 gap-2 text-center">{([["Moyenne", s.avg], ["Minimum", s.min], ["Maximum", s.max]] as const).map(([l, v]) => (
      <div key={l} className="rounded-md bg-muted p-3"><div className="text-xl font-semibold">{s.answered ? v : "—"}</div><div className="text-xs text-muted-foreground">{l}</div></div>))}</div>
  );
  if (s.kind === "datepoll") return (
    <div className="space-y-3">
      {s.best.length > 0 && <p className="text-sm"><strong>{s.best.length > 1 ? "Meilleures dates" : "Meilleure date"} :</strong> {s.best.map((b) => formatSlot(b, dateFormat)).join(" · ")}</p>}
      <DatePollTable slots={s.field.options} dateFormat={dateFormat} tallies={s.slots} best={s.best} rows={s.rows} />
    </div>
  );
  if (s.kind === "media") return <MediaSummary s={s} />;
  return s.samples.length
    ? <ul className="space-y-1 text-sm">{s.samples.map((t, i) => <li key={i} className="rounded bg-muted/60 px-2 py-1 break-words">{t}</li>)}{s.answered > s.samples.length && <li className="text-xs text-muted-foreground">… et {s.answered - s.samples.length} autre(s), visibles dans l'onglet Réponses.</li>}</ul>
    : <p className="text-sm text-muted-foreground">Aucune réponse.</p>;
}

function MediaSummary({ s }: { s: Extract<FieldSummary, { kind: "media" }> }) {
  const src = useOwnerMediaSrc(s.field);
  return <TimedMedia src={src} kind={s.field.mediaKind ?? "video"} comments={s.comments} />;
}
