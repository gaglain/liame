import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import { createList, deleteList, emptyList, getLists, getImportFields, importMappedCsv, renameList } from "@/lib/lists.functions";
import { refreshFilteredList } from "@/lib/filtered-lists.functions";
import { CsvMappingDialog, type MappedImport } from "@/components/CsvMappingDialog";
import { FilteredListBuilder } from "@/components/FilteredListBuilder";
import { getDuplicates, mergeDuplicates } from "@/lib/dedupe.functions";
import { verifyListContacts } from "@/lib/verify.functions";

export const Route = createFileRoute("/_authenticated/lists")({
  head: () => ({
    meta: [
      { title: "Listes de contacts — Inboxly" },
      {
        name: "description",
        content:
          "Créez, renommez et supprimez vos listes de contacts, importez un fichier CSV et nettoyez les adresses en un clic.",
      },
      { property: "og:title", content: "Listes de contacts — Inboxly" },
      { property: "og:description", content: "Gestion complète de vos listes de contacts avec import CSV et suppression." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Lists,
});

function Lists() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const fetchLists = useServerFn(getLists);
  const create = useServerFn(createList);
  const rename = useServerFn(renameList);
  const remove = useServerFn(deleteList);
  const empty = useServerFn(emptyList);
  const refreshFiltered = useServerFn(refreshFilteredList);
  const importCsv = useServerFn(importMappedCsv);
  const fetchFields = useServerFn(getImportFields);
  const [csvText, setCsvText] = useState<string | null>(null);
  const { data: fieldsData } = useQuery({ queryKey: ["import-fields"], queryFn: () => fetchFields({}) });

  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [target, setTarget] = useState("new");
  const [importName, setImportName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery({ queryKey: ["lists"], queryFn: () => fetchLists({}) });
  const lists = data?.lists ?? [];

  const fetchDuplicates = useServerFn(getDuplicates);
  const merge = useServerFn(mergeDuplicates);
  const { data: dupes } = useQuery({ queryKey: ["duplicates"], queryFn: () => fetchDuplicates({}) });

  const mergeMutation = useMutation({
    mutationFn: (key?: string) => merge({ data: key ? { key } : {} }),
    onSuccess: (result) => {
      toast.success(`${result.removed} ${t("dedupe_removed")}`);
      void queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const refresh = () => queryClient.invalidateQueries();

  const createMutation = useMutation({
    mutationFn: (value: string) => create({ data: { name: value } }),
    onSuccess: () => {
      setName("");
      toast.success(t("lists_created"));
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const renameMutation = useMutation({
    mutationFn: (input: { id: string; name: string }) => rename({ data: input }),
    onSuccess: () => {
      setEditing(null);
      toast.success(t("lists_renamed"));
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (input: { id: string; deleteContacts: boolean }) => remove({ data: input }),
    onSuccess: () => {
      toast.success(t("lists_deleted"));
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const emptyMutation = useMutation({
    mutationFn: (id: string) => empty({ data: { id, keepCrm: true } }),
    onSuccess: (result) => {
      toast.success(`${result.deleted} ${t("lists_emptied")}`);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const importMutation = useMutation({
    mutationFn: async (mapped: MappedImport) => {
      // No ceiling: rows are sent in successive batches into the same list.
      const BATCH = 2000;
      let listId: string | undefined = target !== "new" ? target : undefined;
      let imported = 0;
      let updated = 0;
      setImportProgress({ done: 0, total: mapped.rows.length });
      for (let i = 0; i < mapped.rows.length; i += BATCH) {
        const result = await importCsv({
          data: {
            rows: mapped.rows.slice(i, i + BATCH),
            newFields: i === 0 ? mapped.newFields : [],
            ...(listId ? { listId } : importName.trim() ? { listName: importName.trim() } : {}),
          },
        });
        listId = result.listId ?? listId;
        imported += result.imported;
        updated += result.updated;
        setImportProgress({ done: Math.min(i + BATCH, mapped.rows.length), total: mapped.rows.length });
      }
      return { imported, updated };
    },
    onSettled: () => setImportProgress(null),
    onSuccess: (result) => {
      toast.success(
        locale === "fr"
          ? `${result.imported} contacts créés · ${result.updated} mis à jour`
          : `${result.imported} contacts created · ${result.updated} updated`,
      );
      setCsvText(null);
      queryClient.invalidateQueries({ queryKey: ["import-fields"] });
      setImportName("");
      if (fileRef.current) fileRef.current.value = "";
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const refreshListMutation = useMutation({
    mutationFn: (id: string) => refreshFiltered({ data: { id } }),
    onSuccess: (res) => {
      toast.success(locale === "fr" ? `Liste actualisée (${res.count} contacts)` : `List refreshed (${res.count} contacts)`);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const verifyBatch = useServerFn(verifyListContacts);
  const [verifying, setVerifying] = useState<{ id: string; done: number } | null>(null);
  const verifyMutation = useMutation({
    mutationFn: async (id: string) => {
      let done = 0;
      setVerifying({ id, done });
      for (;;) {
        const r = await verifyBatch({ data: { listId: id } });
        if (r.verified === 0) break;
        done += r.verified;
        setVerifying({ id, done });
      }
      return done;
    },
    onSettled: () => setVerifying(null),
    onSuccess: (done) => {
      toast.success(locale === "fr" ? `${done} adresse(s) vérifiée(s)` : `${done} address(es) verified`);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setCsvText(await file.text());
  };

  const formatDate = (value: string) =>
    new Date(value).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB", { dateStyle: "medium" });

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold sm:text-3xl">{t("lists_title")}</h1>
        <p className="text-sm text-muted-foreground">{t("lists_sub")}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("lists_new")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="list-name">{t("lists_name")}</Label>
            <Input
              id="list-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("lists_name_ph")}
            />
            <Button
              onClick={() => createMutation.mutate(name.trim())}
              disabled={!name.trim() || createMutation.isPending}
            >
              {t("create")}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("lists_import")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label>{t("lists_import_target")}</Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">{t("lists_import_new")}</SelectItem>
                {lists.map((list) => (
                  <SelectItem key={list.id} value={list.id}>
                    {list.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {target === "new" && (
              <Input
                value={importName}
                onChange={(event) => setImportName(event.target.value)}
                placeholder={t("lists_name_ph")}
              />
            )}
            <Input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={(event) => void onFile(event.target.files?.[0])}
              disabled={importMutation.isPending}
            />
            <p className="text-xs text-muted-foreground">{t("lists_import_hint")}</p>
            {importProgress && (
              <p className="text-sm font-medium text-primary">
                {locale === "fr" ? "Import en cours" : "Importing"} : {importProgress.done} / {importProgress.total}
              </p>
            )}
            {csvText !== null && (
              <CsvMappingDialog
                text={csvText}
                fields={fieldsData?.fields ?? []}
                pending={importMutation.isPending}
                onCancel={() => {
                  setCsvText(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                onConfirm={(mapped) => importMutation.mutate(mapped)}
              />
            )}
          </CardContent>
        </Card>
      </div>

      <FilteredListBuilder onCreated={refresh} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("lists_all")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading && <p className="text-sm text-muted-foreground">…</p>}
          {!isLoading && lists.length === 0 && <p className="text-sm text-muted-foreground">{t("lists_empty")}</p>}
          {lists.map((list) => (
            <div
              key={list.id}
              className="grid gap-3 rounded-md border border-border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0 space-y-2">
                {editing === list.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      className="max-w-xs"
                      aria-label={t("lists_name")}
                    />
                    <Button
                      size="sm"
                      onClick={() => renameMutation.mutate({ id: list.id, name: editName.trim() })}
                      disabled={!editName.trim() || renameMutation.isPending}
                    >
                      {t("lists_rename_save")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      {t("lists_cancel")}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium">{list.name}</p>
                    {list.isFiltered && (
                      <Badge variant="secondary" className="text-[11px]">
                        {locale === "fr" ? "Liste filtrée" : "Filtered list"}
                      </Badge>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline">
                    {list.total} {t("lists_contacts")}
                  </Badge>
                  <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
                    {list.valid} {t("st_valid")}
                  </Badge>
                  <Badge variant="outline">
                    {list.risky} {t("st_risky")}
                  </Badge>
                  <Badge variant="outline">
                    {list.invalid} {t("st_invalid")}
                  </Badge>
                  <span className="text-muted-foreground">{formatDate(list.created_at)}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {list.isFiltered && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={refreshListMutation.isPending}
                    onClick={() => refreshListMutation.mutate(list.id)}
                  >
                    {locale === "fr" ? "Actualiser" : "Refresh"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditing(list.id);
                    setEditName(list.name);
                  }}
                >
                  {t("lists_rename")}
                </Button>
                <Button
                  size="sm"
                  disabled={verifying !== null}
                  onClick={() => verifyMutation.mutate(list.id)}
                >
                  {verifying?.id === list.id
                    ? `${locale === "fr" ? "Vérification" : "Verifying"}… ${verifying.done}`
                    : locale === "fr" ? "Vérifier les adresses" : "Verify addresses"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (confirm(t("lists_empty_confirm"))) emptyMutation.mutate(list.id);
                  }}
                >
                  {t("lists_empty_action")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (confirm(t("lists_delete_confirm"))) deleteMutation.mutate({ id: list.id, deleteContacts: false });
                  }}
                >
                  {t("delete")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => {
                    if (confirm(t("lists_delete_all_confirm"))) deleteMutation.mutate({ id: list.id, deleteContacts: true });
                  }}
                >
                  {t("lists_delete_all")}
                </Button>
              </div>
            </div>
          ))}
          {(data?.unassigned ?? 0) > 0 && (
            <p className="text-xs text-muted-foreground">
              {data?.unassigned} {t("lists_unassigned")}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("dedupe_title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("dedupe_sub")}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline">
              {dupes?.total ?? 0} {t("dedupe_total")}
            </Badge>
            <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
              {dupes?.unique ?? 0} {t("dedupe_unique")}
            </Badge>
            <Badge variant="outline">
              {dupes?.duplicateCount ?? 0} {t("dedupe_dupes")}
            </Badge>
          </div>

          {(dupes?.groupCount ?? 0) === 0 && <p className="text-sm text-muted-foreground">{t("dedupe_none")}</p>}

          {(dupes?.groupCount ?? 0) > 0 && (
            <>
              <Button
                onClick={() => {
                  if (confirm(t("dedupe_confirm"))) mergeMutation.mutate(undefined);
                }}
                disabled={mergeMutation.isPending}
              >
                {t("dedupe_merge_all")}
              </Button>
              <div className="space-y-2">
                {(dupes?.groups ?? []).map((group) => (
                  <div
                    key={group.key}
                    className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-medium">{group.primary.email}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {t("dedupe_keep")} · {group.duplicates.map((d) => d.email).join(", ")}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="sm:justify-self-end"
                      onClick={() => {
                        if (confirm(t("dedupe_confirm"))) mergeMutation.mutate(group.key);
                      }}
                      disabled={mergeMutation.isPending}
                    >
                      {t("dedupe_merge")}
                    </Button>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
