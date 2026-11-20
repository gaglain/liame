import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { listBounces } from "@/lib/bounces.functions";

/** Rejected addresses: why each one bounced, and the fact that future sends skip them. */
export function BounceReport() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchB = useServerFn(listBounces);
  const { data, isLoading } = useQuery({ queryKey: ["bounces"], queryFn: () => fetchB() });

  const items = data?.items ?? [];
  const d = (x: string) => new Date(x).toLocaleString(fr ? "fr" : "en", { dateStyle: "short", timeStyle: "short" });

  const exportCsv = () => {
    const csv = ["email;nom;structure;motif;type;origine;date",
      ...items.map((i) => `${i.email};${i.name};${i.structure};${i.reason.replace(/[;\n]/g, " ")};${i.hard ? (fr ? "dur" : "hard") : fr ? "temporaire" : "soft"};${i.origin};${i.date}`)].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "adresses-rejetees.csv";
    a.click();
  };

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader>
        <CardTitle>{fr ? "Adresses rejetées (bounces)" : "Rejected addresses (bounces)"}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Rejets relevés dans vos envois, les webhooks de votre boîte et les rapports de non-livraison reçus dans Gmail / OVH. Ces adresses sont ignorées automatiquement aux prochains envois de campagne."
            : "Rejections seen in your sends, mailbox webhooks and the non-delivery reports arriving in Gmail / OVH. These addresses are skipped automatically on future campaign sends."}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[fr ? "Adresses rejetées" : "Rejected addresses", data.total], [fr ? "Définitives" : "Hard", data.hard], [fr ? "Temporaires" : "Soft", data.soft], [fr ? "Signalées spam" : "Spam reports", data.complained]].map(([l, v]) => (
              <div key={String(l)} className="rounded-lg border border-border p-3">
                <div className="text-xs text-muted-foreground">{l}</div>
                <div className="text-xl font-semibold">{v}</div>
              </div>
            ))}
          </div>
        )}
        {isLoading && <p className="py-6 text-center text-sm text-muted-foreground">…</p>}
        {data && !items.length && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {fr ? "Aucun rejet pour l'instant : tous vos emails sont partis." : "No rejections yet: every email went out."}
          </p>
        )}
        {items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2">{fr ? "Adresse" : "Address"}</th>
                    <th>{fr ? "Structure" : "Organization"}</th>
                    <th>{fr ? "Motif" : "Reason"}</th>
                    <th>{fr ? "Type" : "Type"}</th>
                    <th>{fr ? "Origine" : "Origin"}</th>
                    <th className="text-right">{fr ? "Rejeté le" : "Rejected on"}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={`${i.email}-${i.origin}`} className="border-b border-border">
                      <td className="py-2">
                        {i.contactId
                          ? <Link to="/contact/$id" params={{ id: i.contactId }} className="text-primary hover:underline">{i.name || i.email}</Link>
                          : i.email}
                        {i.name && <div className="text-xs text-muted-foreground">{i.email}</div>}
                      </td>
                      <td>{i.structure || "—"}</td>
                      <td className="max-w-[22rem] truncate" title={i.reason}>{i.reason}</td>
                      <td>
                        <Badge variant={i.kind === "complained" ? "destructive" : i.hard ? "destructive" : "secondary"}>
                          {i.kind === "complained" ? (fr ? "Signalé spam" : "Spam report") : i.hard ? (fr ? "Définitif" : "Hard") : (fr ? "Temporaire" : "Soft")}
                        </Badge>
                      </td>
                      <td className="text-muted-foreground">{i.origin}</td>
                      <td className="text-right text-muted-foreground">{d(i.date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" onClick={exportCsv}>{fr ? "Exporter la liste (CSV)" : "Export list (CSV)"}</Button>
              <p className="text-xs text-muted-foreground">
                {fr ? "Pour marquer ces adresses dans Orfeo : page Orfeo → « Renvoyer vers Orfeo les désinscriptions et adresses invalides »." : "To flag them in Orfeo: Orfeo page → “Send unsubscribes and invalid addresses back to Orfeo”."}
              </p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
