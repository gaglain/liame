import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { SuppressionsSync } from "@/components/OrfeoSuppressions";
import { exploreIntegration, getIntegrations, listOrfeoRecords, syncOrfeoResource } from "@/lib/integrations.functions";

export const Route = createFileRoute("/_authenticated/orfeo")({
  head: () => ({
    meta: [
      { title: "Données Orfeo — Liame" },
      { name: "description", content: "Parcourez toutes les données de votre outil connecté : projets, contacts, utilisateurs et plus." },
      { property: "og:title", content: "Données Orfeo — Liame" },
      { property: "og:description", content: "Explorateur des données de l'outil connecté." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Explorer,
});

type Row = Record<string, unknown>;

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v).slice(0, 120);
  return String(v);
}

function Explorer() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchIntegrations = useServerFn(getIntegrations);
  const explore = useServerFn(exploreIntegration);
  const { data: integrations } = useQuery({ queryKey: ["integrations"], queryFn: () => fetchIntegrations() });
  const connections = (integrations as { connections?: { id: string; label: string; provider: string }[] } | undefined)?.connections ?? [];
  const [connId, setConnId] = useState("");
  const [path, setPath] = useState("/api/");
  const [input, setInput] = useState("/api/");
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    if (!connId && connections[0]) setConnId((connections.find((c) => c.provider === "orfeo") ?? connections[0]).id);
  }, [connections, connId]);

  const { data, isFetching } = useQuery({
    queryKey: ["explore", connId, path],
    enabled: !!connId,
    queryFn: () => explore({ data: { id: connId, path } }),
  });

  const qc = useQueryClient();
  const sync = useServerFn(syncOrfeoResource);
  const fetchRecords = useServerFn(listOrfeoRecords);
  const { data: synced } = useQuery({ queryKey: ["orfeo-records"], queryFn: () => fetchRecords() });
  const syncedCounts: Record<string, number> = {};
  for (const r of synced?.records ?? []) syncedCounts[r.resource] = (syncedCounts[r.resource] ?? 0) + 1;
  const [syncing, setSyncing] = useState(false);
  const runSync = async () => {
    setSyncing(true);
    try {
      const res = await sync({ data: { id: connId, path } });
      toast.success(fr ? `${res.total} élément(s) « ${res.resource} » synchronisé(s).` : `${res.total} "${res.resource}" item(s) synced.`);
      qc.invalidateQueries({ queryKey: ["orfeo-records"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setSyncing(false);
    }
  };

  const go = (p: string) => {
    setHistory((h) => [...h, path]);
    setPath(p);
    setInput(p);
  };

  const parsed: unknown = data?.ok ? JSON.parse(data.json) : null;
  const obj = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Row) : null;
  const rows: Row[] | null = Array.isArray(parsed)
    ? (parsed as Row[])
    : obj && Array.isArray(obj["results"])
      ? (obj["results"] as Row[])
      : null;
  // API root: { name: url } → list of resources.
  const resources =
    !rows && obj && Object.values(obj).every((v) => typeof v === "string" && /^https?:\/\//.test(v))
      ? Object.entries(obj as Record<string, string>)
      : null;
  const columns = rows ? Array.from(new Set(rows.slice(0, 50).flatMap((r) => Object.keys(r ?? {})))).slice(0, 25) : [];

  const exportCsv = () => {
    if (!rows) return;
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const csv = [columns.map(esc).join(";"), ...rows.map((r) => columns.map((c) => esc(cell(r[c]))).join(";"))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `orfeo-${path.replace(/\W+/g, "_")}.csv`;
    a.click();
  };

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{fr ? "Données Orfeo" : "Orfeo data"}</h1>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Parcourez toutes les données auxquelles votre clé donne accès. Cliquez sur une ressource, puis sur un lien pour naviguer."
            : "Browse every resource your key can access. Click a resource, then any link to navigate."}
        </p>
      </header>
      <Card>
        <CardContent className="flex flex-col gap-2 pt-6 sm:flex-row">
          <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={connId} onChange={(e) => { setConnId(e.target.value); setPath("/api/"); setInput("/api/"); setHistory([]); }}>
            {connections.length === 0 && <option value="">{fr ? "Aucune connexion" : "No connection"}</option>}
            {connections.map((c) => <option key={c.id} value={c.id}>{c.label || c.provider}</option>)}
          </select>
          <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); go(input); }}>
            <Input value={input} onChange={(e) => setInput(e.target.value)} />
            <Button type="submit">{fr ? "Ouvrir" : "Open"}</Button>
          </form>
          <Button variant="outline" disabled={!history.length} onClick={() => { const prev = history.at(-1)!; setHistory((h) => h.slice(0, -1)); setPath(prev); setInput(prev); }}>
            {fr ? "Retour" : "Back"}
          </Button>
          <Button variant="outline" onClick={() => go("/api/")}>{fr ? "Accueil" : "Root"}</Button>
        </CardContent>
      </Card>

      {isFetching && <p className="text-sm text-muted-foreground">…</p>}
      {data && !data.ok && (
        <Card><CardContent className="pt-6 text-sm text-destructive">
          {data.status === 403
            ? (fr ? `Orfeo refuse l'accès à cette ressource pour votre clé : ${data.error}. Ces droits se règlent dans Orfeo.` : `Orfeo denies this resource for your key: ${data.error}.`)
            : `${fr ? "Erreur" : "Error"} ${data.status} : ${data.error}`}
        </CardContent></Card>
      )}

      {Object.keys(syncedCounts).length > 0 && (
        <Card><CardContent className="flex flex-wrap gap-2 pt-6 text-sm">
          <span className="text-muted-foreground">{fr ? "Déjà dans l'app :" : "Already in app:"}</span>
          {Object.entries(syncedCounts).map(([r, n]) => (
            <span key={r} className="rounded-md bg-muted px-2 py-0.5">{r} · {n}</span>
          ))}
          <span className="text-muted-foreground">{fr ? "— utilisables dans vos campagnes avec {{orfeo.champ}}" : "— usable in campaigns via {{orfeo.field}}"}</span>
        </CardContent></Card>
      )}

      {resources && (
        <Card><CardContent className="grid gap-2 pt-6 sm:grid-cols-3">
          {resources.map(([name, url]) => (
            <Button key={name} variant="outline" className="justify-start" onClick={() => go(url)}>{name}</Button>
          ))}
        </CardContent></Card>
      )}

      {rows && (
        <Card><CardContent className="space-y-3 pt-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">
              {rows.length} {fr ? "élément(s) affiché(s)" : "item(s) shown"}
              {typeof obj?.["count"] === "number" ? ` / ${obj["count"]} ${fr ? "au total" : "total"}` : ""}
            </span>
            {typeof obj?.["previous"] === "string" && <Button size="sm" variant="outline" onClick={() => go(obj["previous"] as string)}>{fr ? "Page précédente" : "Previous"}</Button>}
            {typeof obj?.["next"] === "string" && <Button size="sm" variant="outline" onClick={() => go(obj["next"] as string)}>{fr ? "Page suivante" : "Next"}</Button>}
            <Button size="sm" variant="outline" onClick={exportCsv}>{fr ? "Exporter cette page (CSV)" : "Export page (CSV)"}</Button>
            <Button size="sm" disabled={syncing} onClick={runSync}>
              {syncing ? (fr ? "Synchronisation…" : "Syncing…") : fr ? "Synchroniser toute la rubrique dans l'app" : "Sync whole section into app"}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr>{columns.map((c) => <th key={c} className="border-b border-border px-2 py-1 text-left font-medium">{c}</th>)}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-border">
                    {columns.map((c) => {
                      const v = r?.[c];
                      return (
                        <td key={c} className="max-w-60 truncate px-2 py-1">
                          {typeof v === "string" && /^https?:\/\//.test(v) ? (
                            <button className="text-primary underline" onClick={() => go(v)}>{fr ? "ouvrir" : "open"}</button>
                          ) : cell(v)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent></Card>
      )}

      {data?.ok && !rows && !resources && (
        <Card><CardContent className="pt-6">
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(parsed, null, 2)}</pre>
        </CardContent></Card>
      )}
      {connId && <SuppressionsSync connectionId={connId} />}
    </AppShell>
  );
}
