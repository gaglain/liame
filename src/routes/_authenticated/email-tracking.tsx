import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { getEmailTracking } from "@/lib/email-tracking.functions";

export const Route = createFileRoute("/_authenticated/email-tracking")({
  head: () => ({
    meta: [
      { title: "Suivi des emails — Liame" },
      { name: "description", content: "Tous les emails réellement envoyés : destinataires, objet, date et état." },
      { property: "og:title", content: "Suivi des emails — Liame" },
      { property: "og:description", content: "Destinataires, objet, date et état de chaque email envoyé." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmailTrackingPage,
});

const STATUS: Record<string, [string, string, "default" | "secondary" | "destructive" | "outline"]> = {
  pending: ["Programmé", "Scheduled", "outline"],
  sent: ["Envoyé", "Sent", "outline"],
  delivered: ["Délivré", "Delivered", "secondary"],
  opened: ["Ouvert", "Opened", "secondary"],
  clicked: ["Cliqué", "Clicked", "default"],
  failed: ["Échec", "Failed", "destructive"],
  bounced: ["Rejeté", "Bounced", "destructive"],
  complained: ["Signalé spam", "Spam report", "destructive"],
  unsubscribed: ["Désinscrit", "Unsubscribed", "outline"],
};
const SOURCES: Record<string, [string, string]> = {
  campaign: ["Campagne", "Campaign"], app: ["Email individuel", "Individual"], form: ["Formulaire", "Form"],
  gmail: ["Gmail (synchronisé)", "Gmail (synced)"], imap: ["Boîte mail (synchronisé)", "Mailbox (synced)"],
};

function EmailTrackingPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchFn = useServerFn(getEmailTracking);
  const [raw, setRaw] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [days, setDays] = useState(30);
  useEffect(() => { const t = setTimeout(() => setSearch(raw.trim()), 300); return () => clearTimeout(t); }, [raw]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["email-tracking", search, status, source, days],
    queryFn: () => fetchFn({ data: { search, status, source, days } }),
    placeholderData: keepPreviousData,
  });
  const lbl = (s: string) => (STATUS[s] ? STATUS[s][fr ? 0 : 1] : s);
  const src = (s: string) => (SOURCES[s] ? SOURCES[s][fr ? 0 : 1] : s);
  const sel = "h-10 rounded-md border border-input bg-background px-3 text-sm";
  const c = data?.counts ?? {};
  const failed = (c["failed"] ?? 0) + (c["bounced"] ?? 0);

  return (
    <AppShell>
      <div>
        <h1 className="text-3xl font-semibold">{fr ? "Suivi des emails" : "Email tracking"}</h1>
        <p className="text-sm text-muted-foreground">{fr ? "Tout ce qui est réellement parti : campagnes, emails individuels, formulaires et emails synchronisés depuis vos boîtes." : "Everything actually sent: campaigns, individual emails, forms and synced mailboxes."}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          [fr ? "Emails" : "Emails", data?.total ?? 0],
          [fr ? "Délivrés" : "Delivered", (c["delivered"] ?? 0) + (c["opened"] ?? 0) + (c["clicked"] ?? 0)],
          [fr ? "Ouverts" : "Opened", (c["opened"] ?? 0) + (c["clicked"] ?? 0)],
          [fr ? "Cliqués" : "Clicked", c["clicked"] ?? 0],
          [fr ? "Échecs / rejets" : "Failed / bounced", failed],
        ].map(([k, v]) => (
          <div key={String(k)} className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{k}</p>
            <p className="mt-1 text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">{fr ? "Emails envoyés" : "Sent emails"} ({data?.rows.length ?? 0})</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
            <Input value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={fr ? "Rechercher un destinataire ou un objet…" : "Search recipient or subject…"} />
            <select aria-label="État" className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{fr ? "Tous les états" : "All states"}</option>
              {Object.keys(STATUS).map((k) => <option key={k} value={k}>{lbl(k)}{c[k] ? ` (${c[k]})` : ""}</option>)}
            </select>
            <select aria-label="Origine" className={sel} value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">{fr ? "Toutes les origines" : "All sources"}</option>
              {Object.keys(SOURCES).map((k) => <option key={k} value={k}>{src(k)}</option>)}
            </select>
            <select aria-label="Période" className={sel} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 30, 90, 365, 3650].map((d) => <option key={d} value={d}>{d === 3650 ? (fr ? "Tout" : "All") : fr ? `${d} derniers jours` : `Last ${d} days`}</option>)}
            </select>
          </div>
          {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">{fr ? "Date" : "Date"}</th>
                  <th className="px-3 py-2">{fr ? "Destinataires" : "Recipients"}</th>
                  <th className="px-3 py-2">{fr ? "Objet" : "Subject"}</th>
                  <th className="px-3 py-2">{fr ? "Origine" : "Source"}</th>
                  <th className="px-3 py-2">{fr ? "État" : "State"}</th>
                  <th className="px-3 py-2 text-right">{fr ? "Ouv. / clics" : "Opens / clicks"}</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</td></tr>}
                {!isLoading && !data?.rows.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{fr ? "Aucun email sur cette période." : "No email in this period."}</td></tr>}
                {data?.rows.map((r) => (
                  <tr key={`${r.kind}-${r.id}`} className="border-t border-border align-top">
                    <td className="whitespace-nowrap px-3 py-2">{new Date(r.date).toLocaleString(locale)}</td>
                    <td className="max-w-64 px-3 py-2">
                      {r.contactId ? <Link to="/contact/$id" params={{ id: r.contactId }} className="text-primary hover:underline">{r.to}</Link> : <span>{r.to}</span>}
                      {r.cc && <p className="truncate text-xs text-muted-foreground">Cc : {r.cc}</p>}
                      {r.from && <p className="truncate text-xs text-muted-foreground">{fr ? "Depuis" : "From"} : {r.from}</p>}
                    </td>
                    <td className="max-w-80 px-3 py-2"><p className="truncate">{r.subject || "—"}</p></td>
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{src(r.source)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={STATUS[r.status]?.[2] ?? "outline"}>{lbl(r.status)}</Badge>
                      {r.error && <p className="mt-1 max-w-56 text-xs text-destructive">{r.error}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{r.opens} / {r.clicks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </AppShell>
  );
}
