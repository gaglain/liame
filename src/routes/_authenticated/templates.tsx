import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { listQuickTemplates, saveQuickTemplate, deleteQuickTemplate } from "@/lib/quick-templates.functions";
import { createOrfeoSpectacle } from "@/lib/orfeo.functions";

export const Route = createFileRoute("/_authenticated/templates")({
  head: () => ({
    meta: [
      { title: "Modèles d'emails — Liame" },
      { name: "description", content: "Créez vos modèles d'emails et liez-les à vos listes, spectacles et artistes." },
      { property: "og:title", content: "Modèles d'emails — Liame" },
      { property: "og:description", content: "Modèles d'emails liés aux listes, spectacles et artistes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TemplatesPage,
});

type Att = { name: string; path: string; size: number; type?: string };
type Draft = { id?: string; name: string; subject: string; html: string; attachments: Att[]; link: string };
const empty: Draft = { name: "", subject: "", html: "", attachments: [], link: "" };
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function TemplatesPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const list = useServerFn(listQuickTemplates);
  const save = useServerFn(saveQuickTemplate);
  const del = useServerFn(deleteQuickTemplate);
  const createShow = useServerFn(createOrfeoSpectacle);
  const q = useQuery({ queryKey: ["quick-templates"], queryFn: () => list() });
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showOpen, setShowOpen] = useState(false);
  const [showName, setShowName] = useState("");
  const [showArtist, setShowArtist] = useState("");
  const [busy, setBusy] = useState(false);

  const data = q.data;
  const linkLabel = useMemo(() => {
    const m = new Map<string, string>();
    data?.lists.forEach((l) => m.set(`list:${l.id}`, `${fr ? "Liste" : "List"} · ${l.name}`));
    data?.targets.forEach((t) => m.set(`rec:${t.id}`, `${t.kind === "spectacle" ? (fr ? "Spectacle" : "Show") : (fr ? "Artiste" : "Artist")} · ${t.label}`));
    return m;
  }, [data, fr]);
  const keyOf = (t: { list_id: string | null; orfeo_record_id: string | null }) => t.list_id ? `list:${t.list_id}` : t.orfeo_record_id ? `rec:${t.orfeo_record_id}` : "";
  const rows = (data?.templates ?? []).filter((t) => !filter || keyOf(t) === filter);
  const refresh = () => qc.invalidateQueries({ queryKey: ["quick-templates"] });

  async function onSave() {
    if (!draft || !draft.name.trim()) { toast.error(fr ? "Donnez un nom au modèle" : "Name required"); return; }
    setBusy(true);
    try {
      await save({ data: {
        id: draft.id, name: draft.name, subject: draft.subject, html: draft.html, attachments: draft.attachments,
        listId: draft.link.startsWith("list:") ? draft.link.slice(5) : null,
        orfeoRecordId: draft.link.startsWith("rec:") ? draft.link.slice(4) : null,
      } });
      toast.success(fr ? "Modèle enregistré" : "Template saved");
      setDraft(null); refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function onDelete(id: string) {
    if (!confirm(fr ? "Supprimer ce modèle ?" : "Delete this template?")) return;
    try { await del({ data: { id } }); refresh(); } catch (e) { toast.error((e as Error).message); }
  }
  async function onCreateShow() {
    if (!showName.trim()) return;
    setBusy(true);
    try {
      await createShow({ data: { name: showName, ensembleRecordId: showArtist || null } });
      toast.success(fr ? "Spectacle créé dans Orfeo" : "Show created in Orfeo");
      setShowOpen(false); setShowName(""); setShowArtist(""); refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const LinkSelect = ({ value, onChange, all }: { value: string; onChange: (v: string) => void; all: string }) => (
    <select className={sel} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{all}</option>
      <optgroup label={fr ? "Listes de diffusion" : "Lists"}>{data?.lists.map((l) => <option key={l.id} value={`list:${l.id}`}>{l.name}</option>)}</optgroup>
      <optgroup label={fr ? "Spectacles" : "Shows"}>{data?.targets.filter((t) => t.kind === "spectacle").map((t) => <option key={t.id} value={`rec:${t.id}`}>{t.label}</option>)}</optgroup>
      <optgroup label={fr ? "Artistes" : "Artists"}>{data?.targets.filter((t) => t.kind === "ensemble").map((t) => <option key={t.id} value={`rec:${t.id}`}>{t.label}</option>)}</optgroup>
    </select>
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{fr ? "Modèles d'emails" : "Email templates"}</h1>
            <p className="text-sm text-muted-foreground">{fr ? "Vos modèles, liés à une liste, un spectacle ou un artiste. Ils sont proposés dans « Écrire un email »." : "Templates linked to a list, show or artist, offered in the composer."}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setShowOpen(true)}><Plus className="mr-1 h-4 w-4" />{fr ? "Nouveau spectacle" : "New show"}</Button>
            <Button onClick={() => setDraft({ ...empty })}><Plus className="mr-1 h-4 w-4" />{fr ? "Nouveau modèle" : "New template"}</Button>
          </div>
        </div>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <CardTitle className="text-base">{rows.length} {fr ? "modèle(s)" : "template(s)"}</CardTitle>
            <div className="w-72"><LinkSelect value={filter} onChange={setFilter} all={fr ? "Tous les modèles" : "All templates"} /></div>
          </CardHeader>
          <CardContent className="space-y-2">
            {q.isLoading && <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>}
            {!q.isLoading && !rows.length && <p className="text-sm text-muted-foreground">{fr ? "Aucun modèle pour l'instant." : "No templates yet."}</p>}
            {rows.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0">
                  <div className="font-medium">{t.name}</div>
                  <div className="truncate text-sm text-muted-foreground">{t.subject || (fr ? "(sans objet)" : "(no subject)")}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {keyOf(t) && <Badge variant="secondary">{linkLabel.get(keyOf(t)) ?? (fr ? "Lien" : "Link")}</Badge>}
                    {t.attachments.length > 0 && <Badge variant="outline"><Paperclip className="mr-1 h-3 w-3" />{t.attachments.length}</Badge>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" aria-label={fr ? "Modifier" : "Edit"} onClick={() => setDraft({ id: t.id, name: t.name, subject: t.subject, html: t.html_body, attachments: t.attachments, link: keyOf(t) })}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label={fr ? "Supprimer" : "Delete"} onClick={() => onDelete(t.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{draft?.id ? (fr ? "Modifier le modèle" : "Edit template") : (fr ? "Nouveau modèle" : "New template")}</DialogTitle></DialogHeader>
          {draft && <div className="space-y-3">
            <div><Label>{fr ? "Nom" : "Name"}</Label><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div><Label>{fr ? "Lié à" : "Linked to"}</Label><LinkSelect value={draft.link} onChange={(v) => setDraft({ ...draft, link: v })} all={fr ? "Aucun lien" : "None"} /></div>
            <div><Label>{fr ? "Objet" : "Subject"}</Label><Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></div>
            <div><Label>{fr ? "Texte (HTML accepté)" : "Body (HTML allowed)"}</Label><Textarea rows={10} value={draft.html} onChange={(e) => setDraft({ ...draft, html: e.target.value })} /></div>
            {draft.attachments.length > 0 && <div className="flex flex-wrap gap-1">{draft.attachments.map((a) => (
              <Badge key={a.path} variant="outline" className="gap-1"><Paperclip className="h-3 w-3" />{a.name}
                <button type="button" aria-label="x" onClick={() => setDraft({ ...draft, attachments: draft.attachments.filter((x) => x.path !== a.path) })}>×</button></Badge>))}</div>}
            <p className="text-xs text-muted-foreground">{fr ? "Pour ajouter des pièces jointes, écrivez un email dans la Messagerie puis « Enregistrer comme modèle »." : "To add attachments, compose an email and use “Save as template”."}</p>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setDraft(null)}>{fr ? "Annuler" : "Cancel"}</Button><Button disabled={busy} onClick={onSave}>{fr ? "Enregistrer" : "Save"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showOpen} onOpenChange={setShowOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{fr ? "Nouveau spectacle dans Orfeo" : "New show in Orfeo"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>{fr ? "Nom du spectacle" : "Show name"}</Label><Input value={showName} onChange={(e) => setShowName(e.target.value)} /></div>
            <div><Label>{fr ? "Artiste / ensemble" : "Artist"}</Label>
              <select className={sel} value={showArtist} onChange={(e) => setShowArtist(e.target.value)}>
                <option value="">{fr ? "Aucun" : "None"}</option>
                {data?.targets.filter((t) => t.kind === "ensemble").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setShowOpen(false)}>{fr ? "Annuler" : "Cancel"}</Button><Button disabled={busy || !showName.trim()} onClick={onCreateShow}>{fr ? "Créer" : "Create"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
