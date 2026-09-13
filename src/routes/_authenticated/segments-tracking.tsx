import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { getSegmentTracking } from "@/lib/segments.functions";

export const Route = createFileRoute("/_authenticated/segments-tracking")({
  head: () => ({
    meta: [
      { title: "Suivi par segment — Inboxly" },
      {
        name: "description",
        content:
          "Statistiques d'ouvertures et de clics regroupées par étiquette de contact : envois, taux d'ouverture, taux de clic, filtres et export CSV.",
      },
      { property: "og:title", content: "Suivi par segment — Inboxly" },
      { property: "og:description", content: "Engagement de vos campagnes regroupé par étiquette de contact." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SegmentsTracking,
});

type SortKey = "tag" | "contacts" | "sends" | "opens" | "clicks" | "open_rate" | "click_rate";

function formatDate(value: string | null, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function SegmentsTracking() {
  const { t, locale } = useI18n();
  const fetchSegments = useServerFn(getSegmentTracking);
  const [tag, setTag] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("sends");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");

  const { data, isLoading } = useQuery({
    queryKey: ["segments-tracking", tag, search, sort, direction],
    queryFn: () =>
      fetchSegments({
        data: {
          sort,
          direction,
          ...(tag !== "all" ? { tag } : {}),
          ...(search ? { search } : {}),
        },
      }),
  });

  const segments = data?.segments ?? [];

  const toggleSort = (key: SortKey) => {
    if (sort === key) setDirection((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(key);
      setDirection("desc");
    }
  };

  const exportCsv = () => {
    const header = ["tag", "contacts", "sends", "opened", "clicked", "opens", "clicks", "open_rate", "click_rate", "last_activity"];
    const lines = segments.map((s) =>
      [
        s.tag === "__untagged__" ? t("segs_untagged") : s.tag,
        s.contacts,
        s.sends,
        s.opened,
        s.clicked,
        s.opens,
        s.clicks,
        `${s.open_rate}%`,
        `${s.click_rate}%`,
        s.last_activity ?? "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "segments.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("segs_title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("segs_sub")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={segments.length === 0}>
          {t("dash_export")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: t("segs_segments"), value: data?.totals.segments ?? 0 },
          { label: t("segs_sends"), value: data?.totals.sends ?? 0 },
          { label: t("camp_opens"), value: data?.totals.opens ?? 0 },
          { label: t("camp_clicks"), value: data?.totals.clicks ?? 0 },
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
        <CardHeader>
          <CardTitle>{t("segs_title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("segs_search")}
              aria-label={t("segs_search")}
            />
            <Select value={tag} onValueChange={setTag}>
              <SelectTrigger aria-label={t("segs_filter_tag")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("segs_all_tags")}</SelectItem>
                {(data?.tags ?? []).map((tagName) => (
                  <SelectItem key={tagName} value={tagName}>
                    {tagName}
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
                    <button type="button" onClick={() => toggleSort("tag")} className="font-medium">
                      {t("segs_tag")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("contacts")} className="font-medium">
                      {t("segs_contacts")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("sends")} className="font-medium">
                      {t("segs_sends")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("open_rate")} className="font-medium">
                      {t("segs_open_rate")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("click_rate")} className="font-medium">
                      {t("segs_click_rate")}
                    </button>
                  </TableHead>
                  <TableHead>{t("segs_last_activity")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {segments.map((segment) => (
                  <TableRow key={segment.tag}>
                    <TableCell>
                      <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
                        {segment.tag === "__untagged__" ? t("segs_untagged") : segment.tag}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">{segment.contacts}</TableCell>
                    <TableCell>{segment.sends}</TableCell>
                    <TableCell>
                      {segment.open_rate}%{" "}
                      <span className="text-muted-foreground">
                        ({segment.opened}/{segment.sends})
                      </span>
                    </TableCell>
                    <TableCell>
                      {segment.click_rate}%{" "}
                      <span className="text-muted-foreground">
                        ({segment.clicked}/{segment.sends})
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(segment.last_activity, locale)}
                    </TableCell>
                  </TableRow>
                ))}
                {segments.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      {isLoading ? t("segs_loading") : t("segs_empty")}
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
