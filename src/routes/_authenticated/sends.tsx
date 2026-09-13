import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { getSends } from "@/lib/sends.functions";
import { sendDueEmails } from "@/lib/dispatch.functions";

export const Route = createFileRoute("/_authenticated/sends")({
  head: () => ({
    meta: [
      { title: "Envois email — Inboxly" },
      {
        name: "description",
        content:
          "Journal de tous vos envois email : destinataire, heure planifiée, heure d'envoi, statut, ouverture, clic et lien de suivi de campagne.",
      },
      { property: "og:title", content: "Envois email — Inboxly" },
      { property: "og:description", content: "Chaque email envoyé avec son destinataire, son heure, son statut et son suivi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Sends,
});

type StatusFilter = "all" | "pending" | "sent" | "opened" | "clicked" | "bounced" | "unsubscribed";
type SortKey = "scheduled_for" | "sent_at" | "email" | "status";

const statusTone: Record<string, string> = {
  pending: "border-border bg-surface text-muted-foreground",
  sent: "border-primary/30 bg-accent text-accent-foreground",
  opened: "border-primary/40 bg-accent text-accent-foreground",
  clicked: "border-primary/50 bg-primary/10 text-primary",
  bounced: "border-destructive/30 bg-destructive/10 text-destructive",
  unsubscribed: "border-border bg-surface text-muted-foreground",
};

function formatDate(value: string | null, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function Sends() {
  const { t, locale } = useI18n();
  const fetchSends = useServerFn(getSends);
  const dispatch = useServerFn(sendDueEmails);
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [campaignId, setCampaignId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("scheduled_for");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");

  const { data, isLoading } = useQuery({
    queryKey: ["sends", status, campaignId, search, sort, direction],
    queryFn: () =>
      fetchSends({
        data: {
          status,
          direction,
          sort,
          ...(search ? { search } : {}),
          ...(campaignId !== "all" ? { campaignId } : {}),
        },
      }),
  });

  const sends = data?.sends ?? [];
  const counts = data?.counts ?? {};

  const dispatchMutation = useMutation({
    mutationFn: () => dispatch({ data: { max: 200 } }),
    onSuccess: (result) => {
      toast.success(`${result.sent} ${t("sends_dispatch_done")}${result.failed ? ` · ${result.failed} ${t("sends_dispatch_failed")}` : ""}`);
      void queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleSort = (key: SortKey) => {
    if (sort === key) setDirection((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(key);
      setDirection("desc");
    }
  };

  const exportCsv = () => {
    const header = ["email", "campaign", "status", "scheduled_for", "sent_at", "opened_at", "clicked_at", "opens", "clicks", "last_click_url"];
    const lines = sends.map((s) =>
      [
        s.email,
        s.campaigns?.name ?? "",
        s.status,
        s.scheduled_for ?? "",
        s.sent_at ?? "",
        s.opened_at ?? "",
        s.clicked_at ?? "",
        s.opens_count ?? 0,
        s.clicks_count ?? 0,
        s.last_click_url ?? "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "envois.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("sends_title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("sends_sub")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: t("sends_total"), value: data?.total ?? 0 },
          { label: t("st_sent"), value: counts["sent"] ?? 0 },
          { label: t("camp_opens"), value: `${data?.opened ?? 0} / ${data?.totalOpens ?? 0}` },
          { label: t("camp_clicks"), value: `${data?.clicked ?? 0} / ${data?.totalClicks ?? 0}` },
        ].map((s) => (
          <Card key={s.label} style={{ boxShadow: "var(--shadow-card)" }}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <p className="mt-1 text-3xl font-semibold tracking-tight">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader className="gap-3 sm:flex sm:items-center sm:justify-between">
          <CardTitle>{t("sends_log")}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => dispatchMutation.mutate()} disabled={dispatchMutation.isPending}>
              {t("sends_dispatch")}
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={sends.length === 0}>
              {t("dash_export")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("sends_search")}
              aria-label={t("sends_search")}
            />
            <Select value={status} onValueChange={(value) => setStatus(value as StatusFilter)}>
              <SelectTrigger aria-label={t("col_status")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("sends_all")}</SelectItem>
                <SelectItem value="pending">{t("st_pending")}</SelectItem>
                <SelectItem value="sent">{t("st_sent")}</SelectItem>
                <SelectItem value="opened">{t("st_opened")}</SelectItem>
                <SelectItem value="clicked">{t("st_clicked")}</SelectItem>
                <SelectItem value="bounced">{t("st_bounced")}</SelectItem>
                <SelectItem value="unsubscribed">{t("st_unsub")}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={campaignId} onValueChange={setCampaignId}>
              <SelectTrigger aria-label={t("sends_campaign")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("sends_all_campaigns")}</SelectItem>
                {(data?.campaigns ?? []).map((campaign) => (
                  <SelectItem key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("email")} className="font-medium">
                      {t("sends_recipient")}
                    </button>
                  </TableHead>
                  <TableHead>{t("sends_campaign")}</TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("scheduled_for")} className="font-medium">
                      {t("sends_scheduled")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("sent_at")} className="font-medium">
                      {t("sends_sent_at")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("status")} className="font-medium">
                      {t("col_status")}
                    </button>
                  </TableHead>
                  <TableHead>{t("sends_engagement")}</TableHead>
                  <TableHead className="text-right">{t("sends_tracking")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sends.map((send) => (
                  <TableRow key={send.id}>
                    <TableCell className="font-medium">{send.email}</TableCell>
                    <TableCell className="text-muted-foreground">{send.campaigns?.name ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(send.scheduled_for, locale)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(send.sent_at, locale)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={statusTone[send.status] ?? statusTone["pending"]}>
                        {t(`st_${send.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {send.opens_count || send.clicks_count
                        ? `${send.opens_count ?? 0} ${t("sends_opens_short")} · ${send.clicks_count ?? 0} ${t("sends_clicks_short")}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        to="/campaign/$id"
                        params={{ id: send.campaign_id }}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        {t("sends_follow")}
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
                {sends.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      {isLoading ? t("sends_loading") : t("sends_empty")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </AppShell>
  );
}
