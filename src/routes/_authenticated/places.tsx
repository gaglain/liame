import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { getContactPlaces } from "@/lib/orfeo.functions";

export const Route = createFileRoute("/_authenticated/places")({
  head: () => ({
    meta: [
      { title: "Contacts par lieu — Liame" },
      { name: "description", content: "Triez et filtrez vos contacts par ville, département, région ou lieu de diffusion." },
      { property: "og:title", content: "Contacts par lieu — Liame" },
      { property: "og:description", content: "Vos contacts classés par région et par lieu." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Places,
});

type Key = "email" | "name" | "place" | "city" | "postal" | "dept" | "region" | "country" | "status";

function Places() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchPlaces = useServerFn(getContactPlaces);
  const { data, isLoading } = useQuery({ queryKey: ["contact-places"], queryFn: () => fetchPlaces() });
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<"region" | "dept" | "city" | "place">("dept");
  const [groupValue, setGroupValue] = useState("");
  const [sort, setSort] = useState<{ k: Key; asc: boolean }>({ k: "dept", asc: true });

  const all = data?.contacts ?? [];
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of all) m.set(c[group] || "—", (m.get(c[group] || "—") ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [all, group]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all
      .filter((c) => (!groupValue || (c[group] || "—") === groupValue) && (!s || Object.values(c).some((v) => String(v).toLowerCase().includes(s))))
      .sort((a, b) => String(a[sort.k] ?? "").localeCompare(String(b[sort.k] ?? ""), "fr", { numeric: true }) * (sort.asc ? 1 : -1));
  }, [all, q, group, groupValue, sort]);

  const cols: { k: Key; label: string }[] = [
    { k: "email", label: "Email" },
    { k: "name", label: fr ? "Nom" : "Name" },
    { k: "place", label: fr ? "Lieu / structure" : "Venue" },
    { k: "city", label: fr ? "Ville" : "City" },
    { k: "postal", label: fr ? "Code postal" : "Postcode" },
    { k: "dept", label: fr ? "Dépt" : "Dept" },
    { k: "region", label: "Région" },
    { k: "country", label: fr ? "Pays" : "Country" },
    { k: "status", label: fr ? "État" : "Status" },
  ];

  const exportCsv = () => {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const csv = [cols.map((c) => esc(c.label)).join(";"), ...rows.map((r) => cols.map((c) => esc(String(r[c.k] ?? ""))).join(";"))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "contacts-par-lieu.csv";
    a.click();
  };

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{fr ? "Contacts par lieu" : "Contacts by place"}</h1>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Ville, département, région et lieu viennent de vos fiches Orfeo synchronisées, ou des colonnes importées dans vos listes."
            : "City, department, region and venue come from synced Orfeo records or imported list columns."}
        </p>
      </header>

      <Card><CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">{fr ? "Regrouper par" : "Group by"}</span>
          {(["region", "dept", "city", "place"] as const).map((g) => (
            <Button key={g} size="sm" variant={group === g ? "default" : "outline"} onClick={() => { setGroup(g); setGroupValue(""); }}>
              {g === "region" ? "Région" : g === "dept" ? (fr ? "Département" : "Department") : g === "city" ? (fr ? "Ville" : "City") : fr ? "Lieu" : "Venue"}
            </Button>
          ))}
        </div>
        <div className="flex max-h-40 flex-wrap gap-1 overflow-auto">
          <Button size="sm" variant={!groupValue ? "default" : "outline"} onClick={() => setGroupValue("")}>{fr ? "Tous" : "All"} · {all.length}</Button>
          {groups.map(([v, n]) => (
            <Button key={v} size="sm" variant={groupValue === v ? "default" : "outline"} onClick={() => setGroupValue(v)}>{v} · {n}</Button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input placeholder={fr ? "Rechercher…" : "Search…"} value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="outline" onClick={exportCsv}>{fr ? "Exporter (CSV)" : "Export (CSV)"}</Button>
        </div>
      </CardContent></Card>

      <Card><CardContent className="overflow-x-auto pt-6">
        {isLoading ? <p className="text-sm text-muted-foreground">…</p> : (
          <>
            <p className="mb-2 text-sm text-muted-foreground">{rows.length} contact(s)</p>
            <table className="w-full text-xs">
              <thead><tr>{cols.map((c) => (
                <th key={c.k} className="cursor-pointer border-b border-border px-2 py-1 text-left font-medium" onClick={() => setSort((s) => ({ k: c.k, asc: s.k === c.k ? !s.asc : true }))}>
                  {c.label}{sort.k === c.k ? (sort.asc ? " ▲" : " ▼") : ""}
                </th>
              ))}</tr></thead>
              <tbody>
                {rows.slice(0, 2000).map((r) => (
                  <tr key={r.id} className="border-b border-border">
                    {cols.map((c) => <td key={c.k} className="max-w-60 truncate px-2 py-1">{String(r[c.k] ?? "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 2000 && <p className="mt-2 text-xs text-muted-foreground">{fr ? "2000 premiers affichés — l'export contient tout." : "First 2000 shown — export has all."}</p>}
          </>
        )}
      </CardContent></Card>
    </AppShell>
  );
}
