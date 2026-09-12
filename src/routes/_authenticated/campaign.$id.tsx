import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { getCampaignReport, saveSegmentToList } from "@/lib/campaigns.functions";

export const Route = createFileRoute("/_authenticated/campaign/$id")({
  head: () => ({
    meta: [
      { title: "Résultats de campagne — Inboxly" },
      {
        name: "description",
        content:
          "Filtrez et triez les destinataires d'une campagne (envoyés, ouverts, cliqués, bounces) et transformez le résultat en liste de contacts.",
      },
      { property: "og:title", content: "Résultats de campagne — Inboxly" },
      { property: "og:description", content: "Analyse détaillée des destinataires d'une campagne email." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CampaignReport,
});

const STATUSES = ["all", "pending", "sent", "opened", "clicked", "bounced", "unsubscribed"] as const;
type Status = (typeof STATUSES)[number];
type Sort = "scheduled_for" | "email" | "status" | "sent_at";

function CampaignReport() {
  const { id } = Route.useParams();
  const { locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const fetchReport = useServerFn(getCampaignReport);
  const saveSegment = useServerFn(saveSegmentToList);

  const [status, setStatus] = useState<Status>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("scheduled_for");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [listName, setListName] = useState("");

  const { data } = useQuery({
    queryKey: ["campaign-report", id, status, search, sort, direction],
    queryFn: () => fetchReport({ data: { campaignId: id, status, search, sort, direction } }),
  });

  const segmentMutation = useMutation({
    mutationFn: () =>
      saveSegment({
        data: {
          name: listName.trim(),
          contactIds: (data?.recipients ?? []).map((r) => r.contact_id).filter((v): v is string => Boolean(v)),
        },
      }),
    onSuccess: (result) => {
      setListName("");
      toast.success(
        fr ? `Liste créée avec ${result.count} contact(s).` : `List created with ${result.count} contact(s).`,
      );
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Error"),
  });

  const recipients = data?.recipients ?? [];
  const counts = data?.counts ?? {};

  const exportCsv = () => {
    const rows = [
      ["email", "status", "variant", "scheduled_for", "sent_at", "opened_at", "clicked_at", "score"],
      ...recipients.map((r) => [
        r.email,
        r.status,
        r.variant,
        r.scheduled_for ?? "",
        r.sent_at ?? "",
        r.opened_at ?? "",
        r.clicked_at ?? "",
        String(r.contacts?.score ?? ""),
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `campagne-${id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSort = (key: Sort) => {
    if (sort === key) setDirection(direction === "asc" ? "desc" : "asc");
    else {
      setSort(key);
      setDirection("asc");
    }
  };

  return (
    <AppShell>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{data?.campaign?.name ?? (fr ? "Campagne" : "Campaign")}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {data?.campaign?.subject} · {data?.total ?? 0} {fr ? "destinataires" : "recipients"} ·{" "}
            {data?.campaign?.daily_limit ?? 0}/{fr ? "jour" : "day"}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            {STATUSES.filter((s) => s !== "all").map((s) => (
              <span key={s} className="rounded-full border border-border px-3 py-1">
                {label(s, fr)} : <strong>{counts[s] ?? 0}</strong>
              </span>
            ))}
          </div>
          {(data?.perDay ?? []).length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {fr ? "Répartition par jour" : "Daily breakdown"}
              </p>
              <div className="flex flex-wrap gap-2 text-xs">
                {(data?.perDay ?? []).map((d) => (
                  <span key={d.day} className="rounded-md bg-surface px-2 py-1">
                    {d.day} · {d.count}
                  </span>
                ))}
              </div>
            </div>
          )}
          {(data?.variants ?? []).some((v) => v.total > 0) && (
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {fr ? "Comparatif A/B" : "A/B comparison"}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(data?.variants ?? [])
                  .filter((v) => v.total > 0)
                  .map((v) => (
                    <div key={v.variant} className="rounded-md border border-border p-3 text-sm">
                      <p className="font-medium">
                        {fr ? "Version" : "Version"} {v.variant} · {v.total}{" "}
                        {fr ? "destinataires" : "recipients"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {fr ? "Ouvertures" : "Opens"} {v.openRate}% · {fr ? "Clics" : "Clicks"}{" "}
                        {v.clickRate}%
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={status}
              onChange={(e) => setStatus(e.target.value as Status)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s, fr)}
                </option>
              ))}
            </select>
            <Input
              className="max-w-xs"
              placeholder={fr ? "Rechercher un email…" : "Search an email…"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={recipients.length === 0}>
              {fr ? "Exporter en CSV" : "Export CSV"}
            </Button>
            <Input
              className="max-w-xs"
              placeholder={fr ? "Nom de la nouvelle liste" : "New list name"}
              value={listName}
              onChange={(e) => setListName(e.target.value)}
            />
            <Button
              size="sm"
              disabled={!listName.trim() || recipients.length === 0 || segmentMutation.isPending}
              onClick={() => segmentMutation.mutate()}
            >
              {fr ? "Enregistrer comme liste" : "Save as list"}
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/campaigns">{fr ? "Retour" : "Back"}</Link>
            </Button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {(
                    [
                      ["email", fr ? "Contact" : "Contact"],
                      ["status", fr ? "Statut" : "Status"],
                      ["scheduled_for", fr ? "Planifié" : "Scheduled"],
                      ["sent_at", fr ? "Envoyé" : "Sent"],
                    ] as const
                  ).map(([key, text]) => (
                    <th key={key} className="px-3 py-2">
                      <button onClick={() => toggleSort(key)} className="font-semibold">
                        {text} {sort === key ? (direction === "asc" ? "▲" : "▼") : ""}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-2">A/B</th>
                  <th className="px-3 py-2">Score</th>
                </tr>
              </thead>
              <tbody>
                {recipients.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                      {fr ? "Aucun destinataire pour ce filtre." : "No recipients for this filter."}
                    </td>
                  </tr>
                )}
                {recipients.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <span className="font-medium">{r.email}</span>
                      {(r.contacts?.first_name || r.contacts?.last_name) && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {r.contacts?.first_name} {r.contacts?.last_name}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">{label(r.status as Status, fr)}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {r.scheduled_for ? new Date(r.scheduled_for).toLocaleString(locale) : "—"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {r.sent_at ? new Date(r.sent_at).toLocaleString(locale) : "—"}
                    </td>
                    <td className="px-3 py-2">{r.variant}</td>
                    <td className="px-3 py-2">{r.contacts?.score ?? "—"}</td>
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

function label(status: string, fr: boolean) {
  const map: Record<string, [string, string]> = {
    all: ["Tous", "All"],
    pending: ["En attente", "Pending"],
    sent: ["Envoyés", "Sent"],
    opened: ["Ouverts", "Opened"],
    clicked: ["Cliqués", "Clicked"],
    bounced: ["Bounces", "Bounced"],
    unsubscribed: ["Désabonnés", "Unsubscribed"],
  };
  const entry = map[status] ?? [status, status];
  return fr ? entry[0] : entry[1];
}
