import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { listProspects } from "@/lib/prospects.functions";

export const Route = createFileRoute("/_authenticated/prospects")({
  head: () => ({
    meta: [
      { title: "Prospects — Liame" },
      { name: "description", content: "Vos contacts classés par note d'intérêt selon leurs ouvertures et clics." },
      { property: "og:title", content: "Prospects — Liame" },
      { property: "og:description", content: "Suivez qui est actif : ouvertures, clics et note d'intérêt." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProspectsPage,
});

const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

function ProspectsPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchP = useServerFn(listProspects);
  const [days, setDays] = useState(30);
  const [level, setLevel] = useState<"all" | "hot" | "warm" | "cold" | "unreachable">("all");
  const [rawS, setRawS] = useState(""); const [rawE, setRawE] = useState("");
  const [structure, setStructure] = useState(""); const [email, setEmail] = useState("");
  useEffect(() => { const t = setTimeout(() => { setStructure(rawS); setEmail(rawE); }, 300); return () => clearTimeout(t); }, [rawS, rawE]);
  const q = useQuery({ queryKey: ["prospects", days, level, structure, email], queryFn: () => fetchP({ data: { days, level, structure, email } }), placeholderData: keepPreviousData });
  const lvl = (l: string): [string, "default" | "secondary" | "outline" | "destructive"] => l === "unreachable" ? [fr ? "🚫 Injoignable" : "🚫 Unreachable", "destructive"] : l === "hot" ? [fr ? "🔥 Chaud" : "🔥 Hot", "default"] : l === "warm" ? [fr ? "Tiède" : "Warm", "secondary"] : [fr ? "Froid" : "Cold", "outline"];
  const d = (x: string | null) => x ? new Date(x).toLocaleDateString(fr ? "fr" : "en") : "—";

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">{fr ? "Prospects" : "Prospects"}</h1>
          <p className="text-sm text-muted-foreground">{fr ? "Contacts classés par note d'intérêt. Les emails écrits directement dans Gmail / OVH sont comptés à part : ils n'ont pas de suivi d'ouverture ni de clic. Une adresse déjà rejetée est marquée « Injoignable » et n'est plus re-sollicitée." : "Contacts ranked by interest. Gmail/OVH emails are counted separately (untracked). An address that already bounced is flagged “Unreachable” and not re-solicited."}</p>
        </div>
        {q.data && <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          {[[fr ? "Envoyés depuis Liame" : "Sent from Liame", q.data.totals.sent], [fr ? "Synchronisés Gmail / OVH" : "Synced Gmail / OVH", q.data.totals.synced], [fr ? "Ouvertures" : "Opens", q.data.totals.opens], [fr ? "Clics" : "Clicks", q.data.totals.clicks], [fr ? "Part suivie" : "Tracked share", `${q.data.totals.sent + q.data.totals.synced ? Math.round(100 * q.data.totals.sent / (q.data.totals.sent + q.data.totals.synced)) : 0} %`], [fr ? "Injoignables" : "Unreachable", q.data.totals.unreachable]].map(([l, v]) => (
            <Card key={String(l)}><CardContent className="p-4"><div className="text-xs text-muted-foreground">{l}</div><div className="text-2xl font-semibold">{v}</div></CardContent></Card>))}
        </div>}
        <Card>
          <CardHeader className="space-y-3">
            <CardTitle className="text-base">{q.data ? `${q.data.total} ${fr ? "contact(s)" : "contact(s)"}` : "…"}</CardTitle>
            <div className="flex flex-wrap gap-2">
              <select className={sel} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={fr ? "Période" : "Period"}>
                {[[7, fr ? "7 jours" : "7 days"], [30, fr ? "30 jours" : "30 days"], [90, fr ? "90 jours" : "90 days"], [365, fr ? "12 mois" : "12 months"], [0, fr ? "Tout" : "All"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <select className={sel} value={level} onChange={(e) => setLevel(e.target.value as typeof level)} aria-label={fr ? "Intérêt" : "Interest"}>
                <option value="all">{fr ? "Tous les niveaux" : "All levels"}</option>
                <option value="hot">{fr ? "Chauds" : "Hot"}</option><option value="warm">{fr ? "Tièdes" : "Warm"}</option><option value="cold">{fr ? "Froids" : "Cold"}</option>
                <option value="unreachable">{fr ? "Injoignables" : "Unreachable"}</option>
              </select>
              <Input className="w-56" value={rawS} onChange={(e) => setRawS(e.target.value)} placeholder={fr ? "Structure…" : "Organization…"} />
              <Input className="w-56" value={rawE} onChange={(e) => setRawE(e.target.value)} placeholder="Email…" />
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2">{fr ? "Note" : "Score"}</th><th>Contact</th><th>{fr ? "Structure" : "Organization"}</th>
                <th className="text-right" title={fr ? "Envoyés depuis Liame, avec suivi" : "Sent from Liame, tracked"}>{fr ? "Envoyés (suivis)" : "Sent (tracked)"}</th><th className="text-right" title={fr ? "Écrits directement dans Gmail / OVH, sans suivi" : "Written in Gmail/OVH, untracked"}>{fr ? "Gmail / OVH" : "Gmail / OVH"}</th><th className="text-right">{fr ? "Ouvertures" : "Opens"}</th><th className="text-right">{fr ? "Clics" : "Clicks"}</th>
                <th className="text-right">{fr ? "Liens cliqués" : "Links clicked"}</th><th className="text-right">{fr ? "Dernière activité" : "Last activity"}</th><th className="text-right">{fr ? "Dernier envoi" : "Last sent"}</th>
              </tr></thead>
              <tbody>
                {(q.data?.rows ?? []).map((r) => { const [l, v] = lvl(r.level); return (
                  <tr key={r.email} className="border-b border-border">
                    <td className="py-2"><Badge variant={v}>{l} · {r.score}</Badge></td>
                    <td>{r.contactId ? <Link to="/contact/$id" params={{ id: r.contactId }} className="text-primary hover:underline">{r.name || r.email}</Link> : r.email}
                      {r.name && <div className="text-xs text-muted-foreground">{r.email}</div>}</td>
                    <td>{r.structure || "—"}</td>
                    <td className="text-right">{r.sent}</td><td className="text-right text-muted-foreground">{r.synced}</td><td className="text-right">{r.opens}</td><td className="text-right">{r.clicks}</td><td className="text-right">{r.links}</td>
                    <td className="text-right">{d(r.lastActivity)}</td><td className="text-right">{d(r.lastSent)}</td>
                  </tr>); })}
              </tbody>
            </table>
            {q.data && !q.data.rows.length && <p className="py-6 text-center text-sm text-muted-foreground">{fr ? "Aucun prospect pour ces filtres." : "No prospects for these filters."}</p>}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
