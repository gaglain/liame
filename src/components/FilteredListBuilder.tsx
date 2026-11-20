import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Filter, Search } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { EMPTY_CONTACT_FILTERS, type ContactFilterRules } from "@/lib/contact-filters";
import {
  createFilteredList,
  getListFilterOptions,
  previewFilteredContacts,
  syncOrfeoCategoriesBatch,
} from "@/lib/filtered-lists.functions";

const MONTHS_FR = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function FilteredListBuilder({ onCreated }: { onCreated: () => void }) {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const loadOpts = useServerFn(getListFilterOptions);
  const runPreview = useServerFn(previewFilteredContacts);
  const runCreate = useServerFn(createFilteredList);
  const syncCats = useServerFn(syncOrfeoCategoriesBatch);

  const [name, setName] = useState("");
  const [rules, setRules] = useState<ContactFilterRules>(EMPTY_CONTACT_FILTERS);
  const [syncProgress, setSyncProgress] = useState<{ synced: number; total: number } | null>(null);

  const { data: opts } = useQuery({ queryKey: ["list-filter-options"], queryFn: () => loadOpts() });

  const syncCatsMut = useMutation({
    mutationFn: async () => {
      for (let i = 0; i < 80; i += 1) {
        const r = await syncCats();
        setSyncProgress({ synced: r.total - r.remaining, total: r.total });
        if (r.remaining === 0 || r.updated === 0) break;
      }
    },
    onSettled: () => {
      setSyncProgress(null);
      qc.invalidateQueries({ queryKey: ["list-filter-options"] });
    },
    onSuccess: () => toast.success(fr ? "Catégories et mots-clés Orfeo synchronisés" : "Orfeo categories & tags synced"),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const previewMut = useMutation({
    mutationFn: () => runPreview({ data: rules }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const createMut = useMutation({
    mutationFn: () => runCreate({ data: { name: name.trim(), rules } }),
    onSuccess: (res) => {
      setName("");
      setRules(EMPTY_CONTACT_FILTERS);
      previewMut.reset();
      toast.success(fr ? `Liste créée avec ${res.count} contact(s)` : `List created with ${res.count} contact(s)`);
      onCreated();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const patch = (p: Partial<ContactFilterRules>) => setRules((prev) => ({ ...prev, ...p }));
  const toggleMonth = (m: number) =>
    patch({ periods: rules.periods.includes(m) ? rules.periods.filter((x) => x !== m) : [...rules.periods, m] });

  const months = fr ? MONTHS_FR : MONTHS_EN;
  const missingCats = (opts?.structuresTotal ?? 0) > (opts?.structuresSynced ?? 0);

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Filter className="h-4 w-4 text-primary" />
          {fr ? "Créer une liste filtrée (critères Orfeo & contacts)" : "Create filtered list (Orfeo & contact criteria)"}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {fr
            ? `Filtrez vos ${opts?.totalContacts ?? "…"} contacts selon les champs des structures Orfeo (code postal, périodes, région, département, ville, notes, mots-clés). Un même contact peut appartenir à plusieurs listes filtrées.`
            : `Filter your ${opts?.totalContacts ?? "…"} contacts using Orfeo structure fields (postal code, periods, region, department, city, notes, keywords).`}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {missingCats && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <span>
              {fr
                ? `Catégories & mots-clés Orfeo synchronisés : ${syncProgress ? syncProgress.synced : (opts?.structuresSynced ?? 0)} / ${opts?.structuresTotal ?? 0} structures.`
                : `Orfeo categories & tags synced: ${syncProgress ? syncProgress.synced : (opts?.structuresSynced ?? 0)} / ${opts?.structuresTotal ?? 0} structures.`}
            </span>
            <Button size="sm" variant="outline" disabled={syncCatsMut.isPending} onClick={() => syncCatsMut.mutate()}>
              {syncCatsMut.isPending
                ? fr ? "Synchronisation…" : "Syncing…"
                : fr ? "Synchroniser les catégories Orfeo" : "Sync Orfeo categories"}
            </Button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            placeholder={fr ? "Nom de la nouvelle liste *" : "New list name *"}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            placeholder={fr ? "Code postal démarrant par (ex. 29, 35, 56)" : "Postal code starts with (e.g. 29, 35)"}
            value={rules.postalStartsWith}
            onChange={(e) => patch({ postalStartsWith: e.target.value })}
          />
          <Input
            placeholder={fr ? "Code postal exact (ex. 75011, 69001)" : "Exact postal code (e.g. 75011)"}
            value={rules.postalExact}
            onChange={(e) => patch({ postalExact: e.target.value })}
          />
          <Input
            placeholder={fr ? "Mots-clés (nom, notes Orfeo, fonction…)" : "Keywords (name, Orfeo notes, role…)"}
            value={rules.keywords}
            onChange={(e) => patch({ keywords: e.target.value })}
          />
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={rules.region}
            onChange={(e) => patch({ region: e.target.value })}
          >
            <option value="">{fr ? "Toutes les régions" : "All regions"}</option>
            {(opts?.regions ?? []).map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={rules.department}
            onChange={(e) => patch({ department: e.target.value })}
          >
            <option value="">{fr ? "Tous les départements" : "All departments"}</option>
            {(opts?.departments ?? []).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <Input
            placeholder={fr ? "Ville (contient…)" : "City (contains…)"}
            value={rules.city}
            onChange={(e) => patch({ city: e.target.value })}
          />
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={rules.country}
            onChange={(e) => patch({ country: e.target.value })}
          >
            <option value="">{fr ? "Tous les pays" : "All countries"}</option>
            {(opts?.countries ?? []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <Input
            placeholder={fr ? "Fonction / poste (ex. programmateur)" : "Role / title"}
            value={rules.role}
            onChange={(e) => patch({ role: e.target.value })}
          />
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={rules.category}
            onChange={(e) => patch({ category: e.target.value })}
          >
            <option value="">{fr ? "Toutes les catégories Orfeo" : "All Orfeo categories"}</option>
            {(opts?.orfeoCategories ?? []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={rules.tag}
            onChange={(e) => patch({ tag: e.target.value })}
          >
            <option value="">{fr ? "Tous les mots-clés / tags Orfeo" : "All Orfeo tags"}</option>
            {(opts?.orfeoTags ?? []).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={rules.emailStatus}
            onChange={(e) => patch({ emailStatus: e.target.value as ContactFilterRules["emailStatus"] })}
          >
            <option value="all">{fr ? "Tous les états d'email" : "All email statuses"}</option>
            <option value="not_invalid">{fr ? "Exclure les emails invalides" : "Exclude invalid emails"}</option>
            <option value="valid">{fr ? "Emails valides uniquement" : "Valid emails only"}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            {fr
              ? `Période(s) de la structure Orfeo (${opts?.withPeriodsCount ?? 0} contacts avec période renseignée)`
              : `Orfeo structure period(s) (${opts?.withPeriodsCount ?? 0} contacts with period)`}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {months.map((label, idx) => {
              const m = idx + 1;
              const active = rules.periods.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMonth(m)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-xs">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={rules.onlyOrfeoStructure} onChange={(e) => patch({ onlyOrfeoStructure: e.target.checked })} />
            {fr ? "Liés à une structure Orfeo uniquement" : "Linked to an Orfeo structure only"}
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={rules.hasPhone} onChange={(e) => patch({ hasPhone: e.target.checked })} />
            {fr ? "Avec téléphone" : "Has phone"}
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={rules.hasNotes} onChange={(e) => patch({ hasNotes: e.target.checked })} />
            {fr ? "Avec notes Orfeo" : "Has Orfeo notes"}
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={previewMut.isPending} onClick={() => previewMut.mutate()}>
            <Search className="mr-1.5 h-3.5 w-3.5" />
            {previewMut.isPending ? (fr ? "Recherche…" : "Searching…") : fr ? "Prévisualiser" : "Preview"}
          </Button>
          <Button size="sm" disabled={!name.trim() || createMut.isPending} onClick={() => createMut.mutate()}>
            {createMut.isPending
              ? fr ? "Création…" : "Creating…"
              : previewMut.data
                ? fr ? `Créer la liste (${previewMut.data.total})` : `Create list (${previewMut.data.total})`
                : fr ? "Créer la liste filtrée" : "Create filtered list"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setRules(EMPTY_CONTACT_FILTERS); previewMut.reset(); }}>
            {fr ? "Réinitialiser" : "Reset"}
          </Button>
        </div>

        {previewMut.data && (
          <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
            <p className="text-xs font-medium">
              {fr
                ? `${previewMut.data.total} contact(s) correspondent à ces critères`
                : `${previewMut.data.total} contact(s) match these filters`}
            </p>
            {previewMut.data.sample.length > 0 && (
              <div className="max-h-52 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-1 pr-3">{fr ? "Structure" : "Structure"}</th>
                      <th className="py-1 pr-3">Email</th>
                      <th className="py-1 pr-3">{fr ? "CP / Ville" : "Postal / City"}</th>
                      <th className="py-1 pr-3">{fr ? "Catégorie / Tags" : "Category / Tags"}</th>
                      <th className="py-1">{fr ? "Périodes" : "Periods"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewMut.data.sample.map((c) => (
                      <tr key={c.id} className="border-b border-border/40 last:border-0">
                        <td className="py-1 pr-3 font-medium">{c.structure || c.name || "—"}</td>
                        <td className="py-1 pr-3 text-muted-foreground">{c.email}</td>
                        <td className="py-1 pr-3">{[c.postal, c.city].filter(Boolean).join(" ") || "—"}</td>
                        <td className="py-1 pr-3 text-muted-foreground">
                          {[c.category, ...c.tags].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="py-1">
                          {c.periods.length > 0 ? (
                            <Badge variant="outline" className="text-[10px]">
                              {c.periods.map((m) => months[m - 1]).join(", ")}
                            </Badge>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}