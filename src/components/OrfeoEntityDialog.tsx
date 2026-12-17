import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, CheckCircle2, Circle, Mail, MapPin, Phone, User } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getOrfeoEntityCard } from "@/lib/orfeo.functions";

type Target = { objectId: string; kind: "structure" | "contact" };

function InfoLine({ type, value }: { type: string; value: string }) {
  const mail = type === "mail";
  const Icon = mail ? Mail : Phone;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      {mail ? <a href={`mailto:${value}`} className="truncate text-primary hover:underline">{value}</a> : <span className="truncate">{value}</span>}
    </span>
  );
}

/** Fiche of an Orfeo structure or person that has no contact in Liame (no email address in Orfeo). */
export function OrfeoEntityDialog({ fr, target, onClose }: { fr: boolean; target: Target | null; onClose: () => void }) {
  const load = useServerFn(getOrfeoEntityCard);
  const { data, isLoading, error } = useQuery({
    queryKey: ["orfeo-entity-card", target?.objectId, target?.kind],
    queryFn: () => load({ data: target! }),
    enabled: Boolean(target),
  });
  const isStructure = target?.kind === "structure";
  const Icon = isStructure ? Building2 : User;
  const date = (v: string | null) => (v ? new Date(v).toLocaleDateString(fr ? "fr-FR" : "en-GB") : "");
  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="h-5 w-5 text-primary" />
            {data?.name ?? (fr ? "Fiche Orfeo" : "Orfeo record")}
          </DialogTitle>
          <DialogDescription>
            {isStructure
              ? (fr ? "Structure Orfeo sans adresse email : elle n'a pas encore de fiche contact dans Liame." : "Orfeo structure without an email address: it has no contact record in Liame yet.")
              : (fr ? "Contact Orfeo sans adresse email : il n'a pas encore de fiche dans Liame." : "Orfeo contact without an email address: no record in Liame yet.")}
          </DialogDescription>
        </DialogHeader>
        {isLoading && <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && (
          <div className="space-y-5">
            {(data.address.length > 0 || data.infos.length > 0) && (
              <div className="space-y-1.5">
                {data.address.length > 0 && (
                  <p className="flex items-start gap-1.5 text-sm">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span>{data.address.join(", ")}</span>
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {data.infos.map((i, n) => <InfoLine key={n} type={i.type} value={i.value} />)}
                </div>
              </div>
            )}

            <section>
              <h3 className="mb-2 text-sm font-semibold text-foreground">
                {isStructure ? (fr ? "Contacts de la structure" : "People") : (fr ? "Structures" : "Structures")} ({data.related.length})
              </h3>
              {data.related.length === 0 ? (
                <p className="text-sm text-muted-foreground">{isStructure ? (fr ? "Aucun contact rattaché dans Orfeo." : "No linked people in Orfeo.") : (fr ? "Aucune structure rattachée." : "No linked structure.")}</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {data.related.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
                      {r.contactId ? (
                        <Link to="/contact/$id" params={{ id: r.contactId }} onClick={onClose} className="text-sm font-medium text-primary hover:underline">{r.name}</Link>
                      ) : (
                        <span className="text-sm font-medium">{r.name}</span>
                      )}
                      {r.title && <span className="text-xs text-muted-foreground">{r.title}</span>}
                      {r.infos.map((i, n) => <InfoLine key={n} type={i.type} value={i.value} />)}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold text-foreground">{fr ? "Tâches" : "Tasks"} ({data.tasks.length})</h3>
              {data.tasks.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : (
                <ul className="space-y-1.5">
                  {data.tasks.map((t) => (
                    <li key={t.id} className="flex items-start gap-2 text-sm">
                      {t.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                      <span className={`min-w-0 flex-1 ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{date(t.due)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h3 className="mb-2 text-sm font-semibold text-foreground">Notes ({data.notes.length})</h3>
              {data.notes.length === 0 ? <p className="text-sm text-muted-foreground">—</p> : (
                <ul className="space-y-2">
                  {data.notes.map((n) => (
                    <li key={n.id} className="rounded-md bg-surface p-3 text-sm">
                      <p className="whitespace-pre-wrap">{n.content}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{[n.by, date(n.date)].filter(Boolean).join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
