import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { enrichContacts, getEnrichment } from "@/lib/enrich.functions";

export const Route = createFileRoute("/_authenticated/enrichment")({
  head: () => ({
    meta: [
      { title: "Enrichissement des contacts — Inboxly" },
      {
        name: "description",
        content:
          "Enrichissez vos contacts gratuitement : prénom, nom, entreprise, site web et recherche LinkedIn à partir de l'adresse email.",
      },
      { property: "og:title", content: "Enrichissement des contacts — Inboxly" },
      {
        property: "og:description",
        content: "Prénom, nom, entreprise, site web et profil LinkedIn déduits de l'adresse email, sans limite.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Enrichment,
});

function Enrichment() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const fetchEnrichment = useServerFn(getEnrichment);
  const runEnrich = useServerFn(enrichContacts);

  const [listId, setListId] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const { data, isLoading } = useQuery({
    queryKey: ["enrichment", listId, search, onlyMissing],
    queryFn: () =>
      fetchEnrichment({
        data: {
          ...(listId !== "all" ? { listId } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
          onlyMissing,
        },
      }),
  });

  const contacts = data?.contacts ?? [];
  const totals = data?.totals;

  const mutation = useMutation({
    mutationFn: (ids?: string[]) =>
      runEnrich({
        data: {
          ...(ids?.length ? { ids } : {}),
          ...(!ids?.length && listId !== "all" ? { listId } : {}),
          onlyMissing: ids?.length ? false : true,
          max: 300,
        },
      }),
    onSuccess: (result) => {
      toast.success(`${result.updated} ${t("enr_done")}`);
      setSelected([]);
      void queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message || t("enr_failed")),
  });

  const allSelected = contacts.length > 0 && selected.length === contacts.length;
  const toggleAll = () => setSelected(allSelected ? [] : contacts.map((row) => row.id));
  const toggleOne = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));

  const csv = useMemo(() => {
    const header = [
      "email",
      "first_name",
      "last_name",
      "job_title",
      "company",
      "industry",
      "city",
      "country",
      "confidence",
      "website",
      "company_linkedin",
      "linkedin_search",
      "google_search",
      "twitter",
    ];
    const lines = contacts.map((row) =>
      [
        row.email,
        row.first_name ?? "",
        row.last_name ?? "",
        row.job_title ?? "",
        row.company_name ?? "",
        row.industry ?? "",
        row.city ?? "",
        row.country ?? "",
        row.confidence ?? "",
        row.company_website ?? "",
        row.company_linkedin ?? "",
        row.linkedin_search ?? "",
        row.google_search ?? "",
        row.twitter_url ?? "",
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(","),
    );
    return [header.join(","), ...lines].join("\n");
  }, [contacts]);


  const download = () => {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "enrichment.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const stats = [
    { label: t("enr_contacts"), value: totals?.contacts ?? 0 },
    { label: t("enr_enriched"), value: totals?.enriched ?? 0 },
    { label: t("enr_with_name"), value: totals?.with_name ?? 0 },
    { label: t("enr_with_company"), value: totals?.with_company ?? 0 },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t("enr_title")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{t("enr_sub")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={download} disabled={contacts.length === 0}>
              {t("enr_export")}
            </Button>
            {selected.length > 0 ? (
              <Button onClick={() => mutation.mutate(selected)} disabled={mutation.isPending}>
                <Sparkles className="mr-2 h-4 w-4" />
                {t("enr_run_selected")} ({selected.length})
              </Button>
            ) : (
              <Button onClick={() => mutation.mutate(undefined)} disabled={mutation.isPending}>
                <Sparkles className="mr-2 h-4 w-4" />
                {mutation.isPending ? t("enr_running") : t("enr_run")}
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <Card key={stat.label}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{stat.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{stat.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardContent className="grid gap-4 pt-6 md:grid-cols-3">
            <div className="space-y-2">
              <Label>{t("enr_list")}</Label>
              <Select value={listId} onValueChange={setListId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("enr_all_lists")}</SelectItem>
                  {(data?.lists ?? []).map((list) => (
                    <SelectItem key={list.id} value={list.id}>
                      {list.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("enr_search")}</Label>
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("enr_search")} />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={onlyMissing} onCheckedChange={(value) => setOnlyMissing(value === true)} />
                {t("enr_only_missing")}
              </label>
            </div>
          </CardContent>
        </Card>

        <p className="text-xs text-muted-foreground">{t("enr_note")}</p>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">{t("enr_table")}</CardTitle>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <label className="flex items-center gap-2">
                <Checkbox checked={allSelected} onCheckedChange={toggleAll} />
                {t("enr_select_all")}
              </label>
              {selected.length > 0 ? (
                <span>
                  {selected.length} {t("enr_selected")}
                </span>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">{t("enr_loading")}</p>
            ) : contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("enr_empty")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="w-8 py-2" />
                      <th className="py-2">{t("enr_email")}</th>
                      <th className="py-2">{t("enr_name")}</th>
                      <th className="py-2">{t("enr_job")}</th>
                      <th className="py-2">{t("enr_company")}</th>
                      <th className="py-2">{t("enr_industry")}</th>
                      <th className="py-2">{t("enr_city")}</th>
                      <th className="py-2">{t("enr_confidence")}</th>
                      <th className="py-2">{t("enr_links")}</th>

                    </tr>
                  </thead>
                  <tbody>
                    {contacts.map((row) => (
                      <tr key={row.id} className="border-b last:border-0">
                        <td className="py-2">
                          <Checkbox checked={selected.includes(row.id)} onCheckedChange={() => toggleOne(row.id)} />
                        </td>
                        <td className="py-2">
                          <span className="font-medium">{row.email}</span>
                          {row.enriched_at ? null : (
                            <Badge variant="outline" className="ml-2 text-[10px]">
                              —
                            </Badge>
                          )}
                        </td>
                        <td className="py-2">{[row.first_name, row.last_name].filter(Boolean).join(" ") || "—"}</td>
                        <td className="py-2">{row.job_title ?? "—"}</td>
                        <td className="py-2">
                          <div>{row.company_name ?? "—"}</div>
                          {row.company_website ? (
                            <a
                              className="text-xs text-primary hover:underline"
                              href={row.company_website}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {row.company_website.replace(/^https?:\/\//, "")}
                            </a>
                          ) : null}
                        </td>
                        <td className="py-2">{row.industry ?? "—"}</td>
                        <td className="py-2">
                          {row.city ?? "—"}
                          {row.country ? <div className="text-xs text-muted-foreground">{row.country}</div> : null}
                        </td>
                        <td className="py-2">
                          {row.confidence == null ? (
                            "—"
                          ) : (
                            <Badge
                              variant={row.confidence >= 70 ? "default" : row.confidence >= 45 ? "secondary" : "outline"}
                            >
                              {row.confidence}%
                            </Badge>
                          )}
                        </td>

                        <td className="py-2">
                          <div className="flex flex-wrap gap-2">
                            {row.linkedin_search ? (
                              <a
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                href={row.linkedin_search}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {t("enr_linkedin")} <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}
                            {row.company_linkedin ? (
                              <a
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                href={row.company_linkedin}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {t("enr_company_linkedin")} <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}
                            {row.google_search ? (
                              <a
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                href={row.google_search}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {t("enr_google")} <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}
                            {row.twitter_url ? (
                              <a
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                href={row.twitter_url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {t("enr_twitter")} <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
