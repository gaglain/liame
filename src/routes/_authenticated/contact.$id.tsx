import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { getContactDetail, addContactNote } from "@/lib/crm.functions";
import { verifyContactIds } from "@/lib/verify.functions";
import { emailStatusLabel } from "@/lib/email-status";
import { MailCheck } from "lucide-react";
import { MailCenter } from "@/components/MailCenter";
import { OrfeoActivityCard } from "@/components/OrfeoActivityCard";
import { TasksCard } from "@/components/TasksCard";
import { DocumentViews } from "@/components/media/DocumentViews";
import { EditContactDialog } from "@/components/EditContactDialog";

export const Route = createFileRoute("/_authenticated/contact/$id")({
  head: () => ({
    meta: [
      { title: "Fiche contact — Liame" },
      { name: "description", content: "Statistiques, historique de messagerie et notes d'un contact." },
      { property: "og:title", content: "Fiche contact — Liame" },
      { property: "og:description", content: "Statistiques et historique d'un contact." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { mail?: string } =>
    typeof search["mail"] === "string" && search["mail"] ? { mail: search["mail"] } : {},
  component: ContactPage,
});

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

function ContactPage() {
  const { id } = Route.useParams();
  const { mail: openMail } = Route.useSearch();
  const { locale } = useI18n();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const fetchDetail = useServerFn(getContactDetail);
  const addNote = useServerFn(addContactNote);
  const { data, error, isLoading } = useQuery({ queryKey: ["contact", id], queryFn: () => fetchDetail({ data: { id } }) });
  const [note, setNote] = useState({ subject: "", notes: "" });
  const noteM = useMutation({
    mutationFn: () => addNote({ data: { contactId: id, subject: note.subject, notes: note.notes } }),
    onSuccess: () => { setNote({ subject: "", notes: "" }); qc.invalidateQueries({ queryKey: ["contact", id] }); toast.success(fr ? "Note ajoutée" : "Note added"); },
    onError: (e) => toast.error((e as Error).message),
  });
  const verify = useServerFn(verifyContactIds);
  const verifyM = useMutation({
    mutationFn: (ids: string[]) => verify({ data: { ids } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["contact", id] }); toast.success(fr ? `${r.results.length} email(s) vérifié(s)` : `${r.results.length} email(s) verified`); },
    onError: (e) => toast.error((e as Error).message),
  });
  const dt = (s: string | null) => (s ? new Date(s).toLocaleString(locale) : "—");

  if (isLoading) return <AppShell><p className="text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p></AppShell>;
  if (error || !data) return <AppShell><p className="text-destructive">{(error as Error)?.message ?? "Erreur"}</p></AppShell>;
  const c = data.contact;
  const s = data.stats;
  const custom = (c.custom_fields ?? {}) as Record<string, unknown>;
  const name = [c.first_name, c.last_name].filter(Boolean).join(" ");
  const structure = String(custom["structure"] ?? "") || (c.tags ?? [])[0] || data.company?.name || "";
  const place = [custom["code_postal"], custom["ville"], custom["departement"], custom["region"], custom["pays"]].filter(Boolean).map(String).join(" · ");

  return (
    <AppShell>
      <Link to="/crm" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> CRM
      </Link>
      <div className="rounded-lg border border-border bg-accent/40 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold">{structure || name || c.email}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-primary">{structure ? "Structure" : fr ? "Contact" : "Contact"}</span>
              {(() => { const st = emailStatusLabel(c.status, c.reason, fr); return <Badge variant={st.variant} title={st.detail}>{st.label}{st.detail ? ` · ${st.detail}` : ""}</Badge>; })()}
              <Button size="sm" variant="outline" disabled={verifyM.isPending} onClick={() => verifyM.mutate([c.id])}>
                <MailCheck className="mr-1 h-4 w-4" />{verifyM.isPending ? (fr ? "Vérification…" : "Verifying…") : (fr ? "Vérifier l'email" : "Verify email")}
              </Button>
              {c.in_crm && <Badge>CRM</Badge>}
            </div>
            {place && <p className="mt-2 text-sm text-muted-foreground">{place}</p>}
          </div>
          <div className="flex flex-col items-end gap-2">
          <EditContactDialog contactId={c.id} init={{ first_name: c.first_name ?? "", last_name: c.last_name ?? "", phone: c.phone ?? "", structure, address: String(custom["adresse"] ?? ""), zipcode: String(custom["code_postal"] ?? ""), city: String(custom["ville"] ?? "") }} />
          </div>
        </div>
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {fr ? "Contacts de la structure" : "Contacts in this organisation"} ({data.colleagues.length})
            {data.colleagues.length > 1 && (
              <Button size="sm" variant="link" className="ml-2 h-auto p-0 normal-case" disabled={verifyM.isPending} onClick={() => verifyM.mutate(data.colleagues.map((p) => p.id))}>
                {fr ? "Vérifier tous les emails" : "Verify all emails"}
              </Button>
            )}
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.colleagues.map((p) => {
              const pn = [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email;
              const role = String(((p.custom_fields ?? {}) as Record<string, unknown>)["fonction"] ?? "");
              const current = p.id === c.id;
              return (
                <Link key={p.id} to="/contact/$id" params={{ id: p.id }}
                  className={`flex items-center gap-3 rounded-md border bg-card px-3 py-2 transition-colors hover:border-primary ${current ? "border-primary ring-1 ring-primary" : "border-border"}`}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-foreground">{pn.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{pn}</p>
                    {role && <p className="truncate text-xs text-muted-foreground">{role}</p>}
                    <p className="truncate text-muted-foreground">{p.email}{p.phone ? ` · ${p.phone}` : ""}</p>
                    {(() => { const st = emailStatusLabel(p.status, p.reason, fr); return <Badge variant={st.variant} className="mt-1" title={st.detail}>{st.label}</Badge>; })()}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        <Stat label={fr ? "Engagement" : "Engagement"} value={`${s.engagement}/100`} />
        <Stat label={fr ? "Envoyés" : "Sent"} value={s.sent} />
        <Stat label={fr ? "Ouverts" : "Opened"} value={s.opened} />
        <Stat label={fr ? "Taux ouv." : "Open rate"} value={`${s.openRate}%`} />
        <Stat label={fr ? "Cliqués" : "Clicked"} value={s.clicked} />
        <Stat label={fr ? "Taux clic" : "Click rate"} value={`${s.clickRate}%`} />
        <Stat label={fr ? "Rejets" : "Bounces"} value={s.bounced} />
        <Stat label={fr ? "Dernière activité" : "Last activity"} value={s.lastActivity ? new Date(s.lastActivity).toLocaleDateString(locale) : "—"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="text-base">{fr ? "Informations" : "Details"}</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p><span className="text-muted-foreground">{fr ? "Liste" : "List"} :</span> {data.listName ?? "—"}</p>
            <p><span className="text-muted-foreground">{fr ? "Entreprise" : "Company"} :</span> {data.company?.name ?? "—"}</p>
            <p><span className="text-muted-foreground">Score :</span> {c.score}</p>
            <p><span className="text-muted-foreground">{fr ? "Raison" : "Reason"} :</span> {c.reason ?? "—"}</p>
            <p><span className="text-muted-foreground">Structure :</span> {structure || "—"}</p>
            <p><span className="text-muted-foreground">{fr ? "Vérifié le" : "Verified"} :</span> {dt(c.verified_at)}</p>
            <p><span className="text-muted-foreground">{fr ? "Ajouté le" : "Added"} :</span> {dt(c.created_at)}</p>
            {Object.entries(custom).map(([k, v]) => (
              <p key={k}><span className="text-muted-foreground">{k} :</span> {String(v ?? "")}</p>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">{fr ? "Historique de messagerie" : "Email history"} ({data.history.length})</CardTitle></CardHeader>
          <CardContent>
            {data.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">{fr ? "Aucun email envoyé à ce contact pour l'instant." : "No email sent to this contact yet."}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr><th className="py-1 pr-3">{fr ? "Campagne" : "Campaign"}</th><th className="pr-3">{fr ? "État" : "Status"}</th><th className="pr-3">{fr ? "Envoyé" : "Sent"}</th><th className="pr-3">{fr ? "Ouvert" : "Opened"}</th><th className="pr-3">{fr ? "Cliqué" : "Clicked"}</th><th>Ouv./Clics</th></tr>
                  </thead>
                  <tbody>
                    {data.history.map((h) => (
                      <tr key={h.id} className="border-t border-border">
                        <td className="py-1.5 pr-3">
                          {h.campaign ? <Link to="/campaign/$id" params={{ id: h.campaign_id }} className="text-primary hover:underline">{h.campaign.name}</Link> : (
                            <span>{h.subject || "—"} <span className="text-xs text-muted-foreground">· {h.source === "app" ? (fr ? "email individuel" : "individual email") : h.source === "form" ? (fr ? "formulaire" : "form") : (fr ? "envoyé hors de l'app" : "sent outside the app")}</span></span>
                          )}
                          {h.campaign?.subject && <p className="text-xs text-muted-foreground">{h.campaign.subject}</p>}
                          {h.error && <p className="text-xs text-destructive">{h.error}</p>}
                        </td>
                        <td className="pr-3"><Badge variant="outline">{h.status}</Badge></td>
                        <td className="pr-3 text-xs">{dt(h.sent_at ?? h.scheduled_for)}</td>
                        <td className="pr-3 text-xs">{dt(h.opened_at)}</td>
                        <td className="pr-3 text-xs">{dt(h.clicked_at)}</td>
                        <td className="text-xs">{h.opens_count} / {h.clicks_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <MailCenter fr={fr} {...(openMail ? { openMessageId: openMail } : {})} contactId={c.id} email={c.email} title={fr ? "Emails avec ce contact" : "Emails with this contact"}
        suggestions={data.colleagues.filter((p) => p.id !== c.id).map((p) => ({ email: p.email, name: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email }))} />

      <TasksCard fr={fr} contactId={c.id} />

      <Card>
        <CardHeader><CardTitle className="text-base">{fr ? "PDF consultés" : "PDFs read"}</CardTitle></CardHeader>
        <CardContent><DocumentViews fr={fr} contactId={c.id} /></CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">{fr ? "Notes et activités" : "Notes & activities"}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Input value={note.subject} onChange={(e) => setNote({ ...note, subject: e.target.value })} placeholder={fr ? "Titre de la note" : "Note title"} />
            <Textarea value={note.notes} onChange={(e) => setNote({ ...note, notes: e.target.value })} placeholder={fr ? "Détails (facultatif)" : "Details (optional)"} />
            <Button disabled={!note.subject.trim() || noteM.isPending} onClick={() => noteM.mutate()}>{fr ? "Ajouter" : "Add"}</Button>
            {data.activities.map((a) => (
              <div key={a.id} className="rounded-md border border-border p-2 text-sm">
                <p className="font-medium">{a.subject} <span className="text-xs text-muted-foreground">· {a.type} · {dt(a.created_at)}</span></p>
                {a.notes && <p className="whitespace-pre-wrap text-muted-foreground">{a.notes}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Deals</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {data.deals.length === 0 && <p className="text-muted-foreground">{fr ? "Aucun deal lié." : "No linked deal."}</p>}
            {data.deals.map((d) => (
              <div key={d.id} className="flex justify-between rounded-md border border-border px-3 py-2">
                <span>{d.title}</span><span className="text-muted-foreground">{Number(d.value).toLocaleString(locale)} € · {d.stage}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <OrfeoActivityCard contactId={id} fr={fr} locale={locale} />
      </div>
    </AppShell>
  );
}
