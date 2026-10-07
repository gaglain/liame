import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { getSuppressions, pushSuppressionsToOrfeo } from "@/lib/orfeo.functions";

export function SuppressionsSync({ connectionId }: { connectionId: string }) {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchItems = useServerFn(getSuppressions);
  const push = useServerFn(pushSuppressionsToOrfeo);
  const { data, refetch } = useQuery({ queryKey: ["orfeo-suppressions"], queryFn: () => fetchItems() });
  const [bodyU, setBodyU] = useState('{"newsletter": false}');
  const [bodyI, setBodyI] = useState('{"email_valid": false}');
  const [busy, setBusy] = useState(false);

  const items = data?.items ?? [];
  const linked = items.filter((i) => i.orfeoId && i.orfeoResource);

  const run = async () => {
    setBusy(true);
    try {
      let ok = 0, failed = 0;
      const errors: string[] = [];
      for (let i = 0; i < linked.length; i += 200) {
        const r = await push({
          data: {
            connectionId,
            bodyUnsubscribed: bodyU,
            bodyInvalid: bodyI,
            items: linked.slice(i, i + 200).map((x) => ({ email: x.email, reason: x.reason, orfeoResource: x.orfeoResource!, orfeoId: x.orfeoId! })),
          },
        });
        ok += r.ok; failed += r.failed; errors.push(...r.errors);
      }
      if (failed) toast.error(`${ok} ${fr ? "mis à jour" : "updated"}, ${failed} ${fr ? "échecs" : "failed"}. ${errors.slice(0, 2).join(" · ")}`);
      else toast.success(`${ok} ${fr ? "fiche(s) mise(s) à jour dans Orfeo." : "record(s) updated in Orfeo."}`);
      refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const csv = ["email;raison;rubrique_orfeo;id_orfeo", ...items.map((i) => `${i.email};${i.reason};${i.orfeoResource ?? ""};${i.orfeoId ?? ""}`)].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "desinscriptions-invalides.csv";
    a.click();
  };

  return (
    <Card>
      <CardHeader><CardTitle>{fr ? "Renvoyer vers Orfeo les désinscriptions et adresses invalides" : "Send unsubscribes and invalid addresses back to Orfeo"}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {fr
            ? `${items.length} adresse(s) concernée(s), dont ${linked.length} retrouvée(s) dans vos fiches Orfeo synchronisées. Indiquez ci-dessous ce qu'il faut modifier sur la fiche Orfeo (nom du champ tel qu'il apparaît dans Orfeo).`
            : `${items.length} address(es), ${linked.length} matched to synced Orfeo records. Set below what to change on the Orfeo record.`}
        </p>
        <label className="block space-y-1">
          <span>{fr ? "Pour une désinscription" : "For an unsubscribe"}</span>
          <Input value={bodyU} onChange={(e) => setBodyU(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span>{fr ? "Pour une adresse invalide ou rejetée" : "For an invalid or bounced address"}</span>
          <Input value={bodyI} onChange={(e) => setBodyI(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || linked.length === 0} onClick={run}>
            {busy ? "…" : fr ? `Mettre à jour ${linked.length} fiche(s) dans Orfeo` : `Update ${linked.length} record(s)`}
          </Button>
          <Button variant="outline" onClick={exportCsv}>{fr ? "Exporter la liste (CSV)" : "Export list (CSV)"}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
