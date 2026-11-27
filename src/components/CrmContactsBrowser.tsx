import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, ArrowUpDown, Flame, Activity, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { searchCrmContacts } from "@/lib/crm.functions";
import { CreateCrmDialog } from '@/components/CreateCrmDialog';
import type { EngagementSummary, HeatFilter } from "@/lib/contact-engagement";

export type CrmContactSort =
  | "email"
  | "first_name"
  | "last_name"
  | "score"
  | "status"
  | "created_at"
  | "verified_at"
  | "hottest"
  | "most_active";

const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

export function CrmContactsBrowser({
  fr,
  onTotal,
  onSummary,
  preset,
}: {
  fr: boolean;
  onTotal?: (n: number) => void;
  onSummary?: (s: EngagementSummary) => void;
  preset?: { sort: CrmContactSort; heat: HeatFilter; seq: number } | null;
}) {
  const search = useServerFn(searchCrmContacts);
  const [raw, setRaw] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState<"all" | "crm">("all");
  const [listId, setListId] = useState("");
  const [tag, setTag] = useState("");
  const [heat, setHeat] = useState<HeatFilter>("all");
  const [sort, setSort] = useState<CrmContactSort>("created_at");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);

  useEffect(() => {
    if (!preset) return;
    setSort(preset.sort);
    setHeat(preset.heat);
    setDir("desc");
    setPage(0);
  }, [preset]);

  useEffect(() => {
    const t = setTimeout(() => { setQ(raw); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [raw]);

  const { data, isFetching } = useQuery({
    queryKey: ["crm-contacts", q, status, scope, listId, tag, heat, sort, dir, page, pageSize],
    queryFn: () => search({ data: { q, status, scope, listId, tag, heat, sort, dir, page, pageSize } }),
    placeholderData: keepPreviousData,
  });
  const total = data?.total ?? 0;
  useEffect(() => {
    if (data && !q && !status && scope === "all" && !listId && !tag && heat === "all") onTotal?.(total);
  }, [data, total, q, status, scope, listId, tag, heat, onTotal]);
  useEffect(() => {
    if (data?.engagementSummary) onSummary?.(data.engagementSummary);
  }, [data?.engagementSummary, onSummary]);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const listName = new Map((data?.lists ?? []).map((l) => [l.id, l.name]));
  const toggle = (s: CrmContactSort) => {
    if (s === sort) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(s);
      setDir(s === "hottest" || s === "most_active" || s === "created_at" || s === "score" ? "desc" : "asc");
    }
    setPage(0);
  };
  const H = ({ s, label }: { s: CrmContactSort; label: string }) => (
    <th className="px-3 py-2 text-left font-medium">
      <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggle(s)}>
        {label} <ArrowUpDown className={`h-3 w-3 ${sort === s ? "text-primary" : ""}`} />
      </button>
    </th>
  );
  const reset = (fn: () => void) => { fn(); setPage(0); };
  const applyQuickRanking = (nextSort: CrmContactSort, nextHeat: HeatFilter = "all") => {
    setSort(nextSort);
    setHeat(nextHeat);
    setDir("desc");
    setPage(0);
  };

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>
          {fr ? "Tous les contacts" : "All contacts"}{" "}
          <span className="text-sm font-normal text-muted-foreground">({total.toLocaleString(fr ? "fr" : "en")})</span>
        </CardTitle><CreateCrmDialog fr={fr} /></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={sort === "created_at" && heat === "all" ? "default" : "outline"}
            onClick={() => applyQuickRanking("created_at", "all")}
          >
            <Clock className="mr-1.5 h-3.5 w-3.5" />
            {fr ? "Récents" : "Recent"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={sort === "hottest" ? "default" : "outline"}
            onClick={() => applyQuickRanking("hottest", heat === "cold" ? "all" : heat)}
          >
            <Flame className="mr-1.5 h-3.5 w-3.5" />
            {fr ? "Plus chauds" : "Hottest"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={sort === "most_active" ? "default" : "outline"}
            onClick={() => applyQuickRanking("most_active", heat === "cold" ? "all" : heat)}
          >
            <Activity className="mr-1.5 h-3.5 w-3.5" />
            {fr ? "Plus actifs" : "Most active"}
          </Button>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" value={raw} onChange={(e) => setRaw(e.target.value)}
            placeholder={fr ? "Rechercher par email, prénom, nom, téléphone… (plusieurs mots possibles)" : "Search by email, name, phone… (multiple words)"} />
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={sel} value={heat} onChange={(e) => reset(() => setHeat(e.target.value as HeatFilter))}>
            <option value="all">{fr ? "Tous les niveaux d'intérêt" : "All interest levels"}</option>
            <option value="hot">{fr ? "Chauds uniquement" : "Hot only"}</option>
            <option value="active">{fr ? "Actifs uniquement" : "Active only"}</option>
            <option value="warm">{fr ? "Tièdes uniquement" : "Warm only"}</option>
            <option value="cold">{fr ? "Froids uniquement" : "Cold only"}</option>
          </select>
          <select className={sel} value={scope} onChange={(e) => reset(() => setScope(e.target.value as "all" | "crm"))}>
            <option value="all">{fr ? "Tous les contacts" : "All contacts"}</option>
            <option value="crm">{fr ? "Dans le CRM uniquement" : "CRM only"}</option>
          </select>
          <select className={sel} value={status} onChange={(e) => reset(() => setStatus(e.target.value))}>
            <option value="">{fr ? "Tous les états" : "All statuses"}</option>
            <option value="valid">{fr ? "Valide" : "Valid"}</option>
            <option value="risky">{fr ? "Risqué" : "Risky"}</option>
            <option value="invalid">{fr ? "Invalide" : "Invalid"}</option>
            <option value="unknown">{fr ? "Non vérifié" : "Unknown"}</option>
          </select>
          <select className={sel} value={listId} onChange={(e) => reset(() => setListId(e.target.value))}>
            <option value="">{fr ? "Toutes les listes" : "All lists"}</option>
            {(data?.lists ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <Input className="h-9 w-44" value={tag} onChange={(e) => reset(() => setTag(e.target.value))} placeholder={fr ? "Structure exacte" : "Exact structure"} />
          <select className={sel} value={pageSize} onChange={(e) => reset(() => setPageSize(Number(e.target.value)))}>
            {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
        </div>
      </CardHeader>
      <CardContent>
        <div className={`overflow-x-auto rounded-md border border-border ${isFetching ? "opacity-70" : ""}`}>
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Structure</th>
                <H s="email" label="Email" />
                <H s="hottest" label={fr ? "Intérêt / Activité" : "Interest / Activity"} />
                <H s="first_name" label={fr ? "Prénom" : "First name"} />
                <H s="last_name" label={fr ? "Nom" : "Last name"} />
                <th className="px-3 py-2 text-left font-medium">{fr ? "Téléphone" : "Phone"}</th>
                <H s="status" label={fr ? "État" : "Status"} />
                <H s="score" label="Score" />
                <th className="px-3 py-2 text-left font-medium">{fr ? "Liste" : "List"}</th>
                <H s="created_at" label={fr ? "Ajouté le" : "Added"} />
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((c) => {
                const eng = c.engagement;
                const levelLabel =
                  eng.interestLevel === "hot"
                    ? fr ? "Chaud" : "Hot"
                    : eng.interestLevel === "warm"
                      ? fr ? "Tiède" : "Warm"
                      : fr ? "Froid" : "Cold";
                const levelVariant: "default" | "secondary" | "outline" =
                  eng.interestLevel === "hot" ? "default" : eng.interestLevel === "warm" ? "secondary" : "outline";
                return (
                <tr key={c.id} className="border-t border-border hover:bg-muted/40">
                  <td className="max-w-56 truncate px-3 py-2 font-semibold">
                    <Link to="/contact/$id" params={{ id: c.id }} className="hover:underline">{String(c.custom_fields?.["structure"] ?? "") || (c.tags ?? [])[0] || "—"}</Link>
                  </td>
                  <td className="px-3 py-2">
                    <Link to="/contact/$id" params={{ id: c.id }} className="font-medium text-primary hover:underline">{c.email}</Link>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {eng.activityCount > 0 ? (
                      <div className="space-y-0.5">
                        <Badge variant={levelVariant} className="whitespace-nowrap">
                          {levelLabel} · {eng.interestScore}
                        </Badge>
                        <div className="text-xs text-muted-foreground">
                          {eng.opens} {fr ? "ouv." : "opens"} · {eng.clicks} {fr ? "clics" : "clicks"}
                          {eng.lastActivity ? ` · ${new Date(eng.lastActivity).toLocaleDateString(fr ? "fr" : "en")}` : ""}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">{c.first_name ?? ""}</td>
                  <td className="px-3 py-2">{c.last_name ?? ""}</td>
                  <td className="px-3 py-2">{c.phone ?? ""}</td>
                  <td className="px-3 py-2"><Badge variant="outline">{c.status}</Badge></td>
                  <td className="px-3 py-2">{c.score}</td>
                  <td className="px-3 py-2 text-muted-foreground">{c.list_id ? listName.get(c.list_id) ?? "" : ""}</td>
                  <td className="px-3 py-2 text-muted-foreground">{new Date(c.created_at).toLocaleDateString(fr ? "fr" : "en")}</td>
                </tr>
                );
              })}
              {data && data.rows.length === 0 && (
                <tr><td colSpan={11} className="px-3 py-6 text-center text-muted-foreground">{fr ? "Aucun contact trouvé." : "No contacts found."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{fr ? "Page" : "Page"} {page + 1} / {pages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(0)}>«</Button>
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{fr ? "Précédent" : "Previous"}</Button>
            <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{fr ? "Suivant" : "Next"}</Button>
            <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(pages - 1)}>»</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
