import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  getWorkspace,
  importToCrm,
  purgeAllContacts,
  purgeContacts,
  verifyEmails,
  verifyListContacts,
} from "@/lib/verify.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AppShell } from "@/components/AppShell";
import { toast } from "sonner";
import { useI18n, reasonKey } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Vérificateur d'emails — Inboxly" },
      {
        name: "description",
        content:
          "Vérifiez vos adresses email en masse et suivez le score de qualité 0-100 de chaque contact.",
      },
      { property: "og:title", content: "Vérificateur d'emails — Inboxly" },
      {
        property: "og:description",
        content: "Tableau de bord de vérification d'emails et de qualité de base de contacts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function statusVariant(status: string) {
  if (status === "valid") return "bg-success/12 text-success border-success/30";
  if (status === "risky") return "bg-warning/15 text-warning-foreground border-warning/40";
  if (status === "invalid") return "bg-destructive/10 text-destructive border-destructive/30";
  return "bg-muted text-muted-foreground border-border";
}

function Dashboard() {
  const { t, locale, setLocale } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const runVerify = useServerFn(verifyEmails);
  const runImport = useServerFn(importToCrm);
  const runPurge = useServerFn(purgeContacts);
  const runPurgeAll = useServerFn(purgeAllContacts);
  const [emails, setEmails] = useState("");
  const [listName, setListName] = useState("");
  const [cats, setCats] = useState<Record<"valid" | "risky" | "invalid" | "unknown", boolean>>({
    valid: true,
    risky: false,
    invalid: false,
    unknown: false,
  });
  const [scopeList, setScopeList] = useState("");
  const [resultStatus, setResultStatus] = useState("");
  const [resultList, setResultList] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "verified_at", dir: -1 });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const runVerifyList = useServerFn(verifyListContacts);
  const [sourceList, setSourceList] = useState("");
  const [reverifyAll, setReverifyAll] = useState(false);
  const [listProgress, setListProgress] = useState<number | null>(null);
  const listVerify = useMutation({
    mutationFn: async () => {
      let done = 0;
      let afterId: string | undefined;
      setListProgress(0);
      for (;;) {
        const r = await runVerifyList({
          data: { listId: sourceList, ...(reverifyAll ? { all: true } : {}), ...(afterId ? { afterId } : {}) },
        });
        if (!r.verified) break;
        done += r.verified;
        afterId = r.lastId ?? undefined;
        setListProgress(done);
        if (done % 2000 < 200) queryClient.invalidateQueries({ queryKey: ["workspace"] });
      }
      return done;
    },
    onSuccess: (n) => {
      toast.success(locale === "fr" ? `${n} contact(s) vérifié(s)` : `${n} contact(s) verified`);
      setResultList(sourceList);
      queryClient.invalidateQueries();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
    onSettled: () => setListProgress(null),
  });

  const { data } = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace(),
  });

  // Vérification illimitée : les adresses sont traitées par lots successifs
  // pour qu'aucun volume ne dépasse le temps de traitement d'une requête.
  const BATCH = 300;
  const mutation = useMutation({
    mutationFn: async (payload: { emails: string; listName?: string }) => {
      const all = Array.from(
        new Set(
          payload.emails
            .split(/[\s,;]+/)
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean),
        ),
      );
      let verified = 0;
      let targetListId: string | undefined;
      setProgress({ done: 0, total: all.length });
      for (let i = 0; i < all.length; i += BATCH) {
        const result = await runVerify({
          data: {
            emails: all.slice(i, i + BATCH).join("\n"),
            ...(i === 0 && payload.listName ? { listName: payload.listName } : {}),
            ...(targetListId ? { listId: targetListId } : {}),
          },
        });
        targetListId = result.listId ?? targetListId;
        verified += result.verified;
        setProgress({ done: Math.min(i + BATCH, all.length), total: all.length });
      }
      return { verified };
    },
    onSuccess: (result) => {
      setEmails("");
      setListName("");
      toast.success(
        locale === "fr"
          ? `${result.verified} adresse(s) vérifiée(s)`
          : `${result.verified} address(es) verified`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Error";
      toast.error(message.includes("insufficient_credits") ? t("no_credits") : message);
    },
    onSettled: () => setProgress(null),
  });

  const selectedCats = (Object.keys(cats) as ("valid" | "risky" | "invalid" | "unknown")[]).filter(
    (k) => cats[k],
  );

  const importMutation = useMutation({
    mutationFn: () =>
      runImport({ data: { statuses: selectedCats, ...(scopeList ? { listId: scopeList } : {}) } }),
    onSuccess: (result) => {
      toast.success(
        locale === "fr"
          ? `${result.imported} contact(s) importé(s) dans le CRM`
          : `${result.imported} contact(s) imported into the CRM`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["crm"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Error"),
  });

  const purgeMutation = useMutation({
    mutationFn: (keepCrm: boolean) =>
      runPurge({
        data: { statuses: selectedCats, keepCrm, ...(scopeList ? { listId: scopeList } : {}) },
      }),
    onSuccess: (result) => {
      toast.success(
        locale === "fr" ? `${result.deleted} adresse(s) supprimée(s)` : `${result.deleted} address(es) deleted`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["crm"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Error"),
  });

  const purgeAllMutation = useMutation({
    mutationFn: () => runPurgeAll({ data: { confirm: true as const, keepCrm: false } }),
    onSuccess: (result) => {
      toast.success(
        locale === "fr"
          ? `Vérificateur vidé — ${result.deleted} adresse(s) supprimée(s)`
          : `Verifier emptied — ${result.deleted} address(es) deleted`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["crm"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Error"),
  });

  const contacts = data?.contacts ?? [];
  const lists = data?.lists ?? [];
  const stats = data?.stats ?? { total: 0, valid: 0, risky: 0, invalid: 0, inCrm: 0 };

  /** Contacts matching the categories and list currently ticked. */
  const selection = contacts.filter(
    (c) =>
      (selectedCats.length === 0 || selectedCats.includes(c.status as (typeof selectedCats)[number])) &&
      (!scopeList || c.list_ids.includes(scopeList)),
  );

  const listNameById = new Map(lists.map((l) => [l.id, l.name]));

  const filteredContacts = contacts.filter(
    (c) => (!resultStatus || c.status === resultStatus) && (!resultList || c.list_ids.includes(resultList)),
  );

  const sortValue = (c: (typeof contacts)[number], key: string): string | number => {
    switch (key) {
      case "email": return c.email;
      case "status": return c.status;
      case "score": return c.score;
      case "reason": return c.reason ?? "";
      case "in_crm": return c.in_crm ? 1 : 0;
      case "list": return (c.list_id && listNameById.get(c.list_id)) || "";
      case "name": return `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim();
      case "phone": return c.phone ?? "";
      case "tags": return (c.tags ?? []).join(", ");
      default: return c.verified_at ?? "";
    }
  };

  const sortedContacts = [...filteredContacts].sort((a, b) => {
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    const cmp =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb), locale);
    return cmp * sort.dir;
  });

  const toggleSort = (key: string) =>
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

  const sortableTh = (key: string, label: string, last = false) => (
    <th className={`py-2 ${last ? "" : "pr-4"} font-medium`}>
      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggleSort(key)}>
        {label}
        <span aria-hidden>{sort.key === key ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );

  const downloadCsv = (rows: typeof contacts, fileName: string) => {
    if (rows.length === 0) {
      toast.error(locale === "fr" ? "Rien à exporter" : "Nothing to export");
      return;
    }
    const table = [
      ["email", "status", "score", "reason", "in_crm", "list", "first_name", "last_name", "phone", "tags", "verified_at"],
      ...rows.map((c) => [
        c.email,
        c.status,
        String(c.score),
        c.reason ?? "",
        c.in_crm ? "yes" : "no",
        (c.list_id && listNameById.get(c.list_id)) || "",
        c.first_name ?? "",
        c.last_name ?? "",
        c.phone ?? "",
        (c.tags ?? []).join("; "),
        c.verified_at ?? "",
      ]),
    ];
    const csv = table.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => downloadCsv(filteredContacts, "inboxly-verification.csv");

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/auth" });
  };

  return (
    <AppShell>
      <>
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            { label: t("stat_total"), value: stats.total },
            { label: t("stat_valid"), value: stats.valid },
            { label: t("stat_risky"), value: stats.risky },
            { label: t("stat_invalid"), value: stats.invalid },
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
            <CardTitle>{t("dash_title")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("dash_sub")}</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={7}
              value={emails}
              placeholder={"jean@exemple.com\nmarie@exemple.fr"}
              onChange={(e) => setEmails(e.target.value)}
            />
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <p className="mb-2 text-sm font-medium">
                {locale === "fr" ? "Vérifier une liste importée" : "Verify an imported list"}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  className="h-9 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                  value={sourceList}
                  onChange={(e) => setSourceList(e.target.value)}
                >
                  <option value="">{locale === "fr" ? "Choisir une liste…" : "Choose a list…"}</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={reverifyAll} onChange={(e) => setReverifyAll(e.target.checked)} />
                  {locale === "fr" ? "Revérifier aussi les déjà vérifiés" : "Also re-verify verified ones"}
                </label>
                <Button disabled={!sourceList || listVerify.isPending} onClick={() => listVerify.mutate()}>
                  {listVerify.isPending
                    ? `${locale === "fr" ? "Vérification…" : "Verifying…"} ${listProgress ?? 0}`
                    : locale === "fr" ? "Vérifier la liste" : "Verify list"}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm hover:border-primary hover:text-primary">
                <input
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const text = await file.text();
                    const found = Array.from(
                      new Set(
                        (text.match(/[^\s,;"']+@[^\s,;"']+\.[^\s,;"']+/g) ?? []).map((v) =>
                          v.trim().toLowerCase().replace(/[.,;:]+$/, ""),
                        ),
                      ),
                    );
                    if (found.length === 0) {
                      toast.error(
                        locale === "fr" ? "Aucune adresse trouvée dans le fichier" : "No address found in this file",
                      );
                      return;
                    }
                    setEmails((prev) => (prev.trim() ? `${prev.trim()}\n${found.join("\n")}` : found.join("\n")));
                    if (!listName.trim()) setListName(file.name.replace(/\.[^.]+$/, "").slice(0, 80));
                    toast.success(
                      locale === "fr"
                        ? `${found.length} adresse(s) importée(s)`
                        : `${found.length} address(es) imported`,
                    );
                  }}
                />
                {locale === "fr" ? "Importer un CSV" : "Import a CSV"}
              </label>
              <span className="text-xs text-muted-foreground">
                {locale === "fr"
                  ? `${emails.split(/[\s,;]+/).filter(Boolean).length} adresse(s) prêtes · aucune limite`
                  : `${emails.split(/[\s,;]+/).filter(Boolean).length} address(es) ready · no limit`}
              </span>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                value={listName}
                maxLength={80}
                placeholder={t("dash_list_name")}
                onChange={(e) => setListName(e.target.value)}
              />
              <Button
                disabled={mutation.isPending || emails.trim().length === 0}
                onClick={() =>
                  mutation.mutate({
                    emails,
                    ...(listName.trim() ? { listName: listName.trim() } : {}),
                  })
                }
              >
                {mutation.isPending && progress
                  ? locale === "fr"
                    ? `Vérification… ${progress.done}/${progress.total}`
                    : `Verifying… ${progress.done}/${progress.total}`
                  : t("dash_run")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>
              {locale === "fr" ? "Importer dans le CRM / Nettoyer" : "Import into CRM / Clean up"}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {locale === "fr"
                ? "Choisissez les catégories à envoyer dans le CRM, ou supprimez-les en masse du vérificateur."
                : "Pick the categories to push into the CRM, or delete them in bulk from the verifier."}
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              {(["valid", "risky", "invalid", "unknown"] as const).map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-border"
                    checked={cats[k]}
                    onChange={(e) => setCats({ ...cats, [k]: e.target.checked })}
                  />
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusVariant(k)}`}>
                    {t(`st_${k}`)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {contacts.filter((c) => c.status === k).length}
                  </span>
                </label>
              ))}
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={scopeList}
                onChange={(e) => setScopeList(e.target.value)}
              >
                <option value="">{locale === "fr" ? "Toutes les listes" : "All lists"}</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={selectedCats.length === 0 || importMutation.isPending}
                onClick={() => importMutation.mutate()}
              >
                {locale === "fr" ? "Importer dans le CRM" : "Import into CRM"}
              </Button>
              <Button
                variant="outline"
                disabled={selectedCats.length === 0 || purgeMutation.isPending}
                onClick={() => purgeMutation.mutate(true)}
              >
                {locale === "fr" ? "Nettoyer (garder le CRM)" : "Clean up (keep CRM)"}
              </Button>
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={selectedCats.length === 0 || purgeMutation.isPending}
                onClick={() => {
                  const ok = window.confirm(
                    locale === "fr"
                      ? "Supprimer définitivement ces catégories, y compris les contacts déjà dans le CRM ?"
                      : "Permanently delete these categories, including contacts already in the CRM?",
                  );
                  if (ok) purgeMutation.mutate(false);
                }}
              >
                {locale === "fr" ? "Supprimer ces catégories" : "Delete these categories"}
              </Button>
              <Button
                variant="outline"
                disabled={selection.length === 0}
                onClick={() => downloadCsv(selection, "inboxly-selection.csv")}
              >
                {locale === "fr"
                  ? `Exporter la sélection (${selection.length})`
                  : `Export selection (${selection.length})`}
              </Button>
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={contacts.length === 0 || purgeAllMutation.isPending}
                onClick={() => {
                  const ok = window.confirm(
                    locale === "fr"
                      ? "Vider complètement le vérificateur ? Toutes les adresses vérifiées seront supprimées."
                      : "Empty the verifier completely? Every verified address will be deleted.",
                  );
                  if (ok) purgeAllMutation.mutate();
                }}
              >
                {locale === "fr" ? "Tout supprimer d'un coup" : "Delete everything at once"}
              </Button>
              <span className="self-center text-xs text-muted-foreground">
                {locale === "fr"
                  ? `${stats.inCrm} contact(s) déjà dans le CRM`
                  : `${stats.inCrm} contact(s) already in the CRM`}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>{t("dash_results")}</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={locale === "fr" ? "Filtrer par état" : "Filter by status"}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={resultStatus}
                onChange={(e) => setResultStatus(e.target.value)}
              >
                <option value="">{locale === "fr" ? "Tous les états" : "All statuses"}</option>
                {(["valid", "risky", "invalid", "unknown"] as const).map((status) => (
                  <option key={status} value={status}>{t(`st_${status}`)}</option>
                ))}
              </select>
              <select
                aria-label={locale === "fr" ? "Filtrer par liste" : "Filter by list"}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={resultList}
                onChange={(e) => setResultList(e.target.value)}
              >
                <option value="">{locale === "fr" ? "Toutes les listes" : "All lists"}</option>
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>{list.name}</option>
                ))}
              </select>
              {contacts.length > 0 && (
                <Button variant="outline" size="sm" onClick={exportCsv}>
                  {t("dash_export")} ({filteredContacts.length})
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {contacts.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("dash_empty")}</p>
            ) : filteredContacts.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {locale === "fr" ? "Aucun résultat pour ces filtres." : "No results for these filters."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      {sortableTh("email", t("col_email"))}
                      {sortableTh("status", t("col_status"))}
                      {sortableTh("score", t("col_score"))}
                      {sortableTh("reason", t("col_reason"))}
                      {sortableTh("in_crm", "CRM")}
                      {sortableTh("list", locale === "fr" ? "Liste" : "List")}
                      {sortableTh("name", locale === "fr" ? "Nom" : "Name")}
                      {sortableTh("phone", locale === "fr" ? "Téléphone" : "Phone")}
                      {sortableTh("tags", "Tags")}
                      {sortableTh("verified_at", t("col_date"), true)}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedContacts.map((c) => (
                      <tr key={c.id} className="border-b border-border/60">
                        <td className="py-2 pr-4 font-medium">{c.email}</td>
                        <td className="py-2 pr-4">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusVariant(c.status)}`}>
                            {t(`st_${c.status}`)}
                          </span>
                        </td>
                        <td className="py-2 pr-4">{c.score}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{t(reasonKey(c.reason))}</td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {c.in_crm ? "✓" : "—"}
                        </td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {(c.list_id && listNameById.get(c.list_id)) || "—"}
                        </td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {`${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || "—"}
                        </td>
                        <td className="py-2 pr-4 text-muted-foreground">{c.phone || "—"}</td>
                        <td className="py-2 pr-4 text-muted-foreground">
                          {(c.tags ?? []).length > 0 ? c.tags.join(", ") : "—"}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {c.verified_at ? new Date(c.verified_at).toLocaleString(locale) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </>
    </AppShell>
  );
}
