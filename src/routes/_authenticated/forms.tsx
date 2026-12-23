import { publicOrigin } from "@/lib/public-url";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Copy, Download, Plus, Trash2 } from "lucide-react";
import { ClassicEditor } from "@/components/email/ClassicEditor";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { deleteForm, duplicateForm, listForms, listSubmissions, saveForm } from "@/lib/forms.functions";
import { FIELD_TYPES, fieldSchema, formatDateAnswer, formatDatePollAnswer, isSlot, keyFromLabel, parseRecipients, renderTemplate, type DateFormat, type FieldType, type FormField, type ShareMode } from "@/lib/forms-shared";
import { DateSlotsEditor, MediaFieldEditor } from "@/components/forms/FieldExtras";
import { FormSummary } from "@/components/forms/FormSummary";
import { FormFileDownloads } from "@/components/forms/FormFileDownloads";
import { formFileNames } from "@/lib/form-files";

export const Route = createFileRoute("/_authenticated/forms")({
  head: () => ({
    meta: [
      { title: "Formulaires — Liame" },
      { name: "description", content: "Créez des formulaires partageables par lien et envoyez des emails personnalisés à chaque réponse." },
      { property: "og:title", content: "Formulaires — Liame" },
      { property: "og:description", content: "Formulaires à la Tally avec emails automatiques personnalisés." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FormsPage,
});

const TYPE_LABEL: Record<FieldType, string> = {
  text: "Texte court", textarea: "Texte long", email: "Email", phone: "Téléphone", number: "Nombre", date: "Date",
  select: "Liste déroulante", radio: "Choix unique", checkbox: "Cases à cocher", datepoll: "Sondage de dates", media: "Vidéo / audio à commenter", file: "Dépôt de fichiers", heading: "Titre de section",
};
const CRM_OPTIONS = [["", "Ne pas enregistrer"], ["email", "Email"], ["first_name", "Prénom"], ["last_name", "Nom"], ["phone", "Téléphone"], ["custom", "Champ personnalisé"]] as const;

type Draft = {
  id?: string; title: string; description: string; fields: FormField[]; isPublished: boolean;
  settings: { listId: string; mailboxId: string; notifyEmail: string; buttonLabel: string; thankYou: string; redirectUrl: string; accent: string; dateFormat: DateFormat; shareResults: ShareMode; autoReply: { enabled: boolean; subject: string; html: string } };
};
const empty = (): Draft => ({
  title: "Nouveau formulaire", description: "", isPublished: true,
  fields: [
    fieldSchema.parse({ id: crypto.randomUUID(), key: "prenom", label: "Prénom", type: "text", required: true, crmField: "first_name" }),
    fieldSchema.parse({ id: crypto.randomUUID(), key: "email", label: "Email", type: "email", required: true, placeholder: "vous@exemple.fr", crmField: "email" }),
  ],
  settings: { listId: "", mailboxId: "", notifyEmail: "", buttonLabel: "Envoyer", thankYou: "Merci, nous revenons vers vous très vite.", redirectUrl: "", accent: "", dateFormat: "dd/mm/yyyy", shareResults: "none",
    autoReply: { enabled: true, subject: "Merci {{prenom}} !", html: "<p>Bonjour {{prenom}},</p><p>Nous avons bien reçu votre réponse au formulaire « {{form_title}} ».</p>" } },
});

function FormsPage() {
  const qc = useQueryClient();
  const list = useServerFn(listForms);
  const save = useServerFn(saveForm);
  const del = useServerFn(deleteForm);
  const dup = useServerFn(duplicateForm);
  const dupM = useMutation({
    mutationFn: (id: string) => dup({ data: { id } }),
    onSuccess: () => { toast.success("Formulaire dupliqué (hors ligne, sans les réponses)"); return qc.invalidateQueries({ queryKey: ["forms"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });
  const { data } = useQuery({ queryKey: ["forms"], queryFn: () => list() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [htmlMode, setHtmlMode] = useState(false);
  const [slug, setSlug] = useState("");

  const saveM = useMutation({
    mutationFn: (d: Draft) => save({ data: { ...d, fields: d.fields.map((f) => (f.type === "datepoll" ? { ...f, options: f.options.filter(isSlot) } : f)) } }),
    onSuccess: (r) => { toast.success("Formulaire enregistré"); setDraft((d) => (d ? { ...d, id: r.id } : d)); qc.invalidateQueries({ queryKey: ["forms"] }).then(() => {
      const f = qc.getQueryData<Awaited<ReturnType<typeof listForms>>>(["forms"])?.forms.find((x) => x.id === r.id); if (f) setSlug(f.slug);
    }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });

  const open = (f: NonNullable<typeof data>["forms"][number]) => {
    const base = empty();
    setSlug(f.slug);
    setDraft({ id: f.id, title: f.title, description: f.description, isPublished: f.is_published, fields: f.fields as unknown as FormField[],
      settings: { ...base.settings, ...(f.settings as object), autoReply: { ...base.settings.autoReply, ...((f.settings as { autoReply?: object })?.autoReply ?? {}) } } });
  };

  if (!draft) {
    return (
      <AppShell>
        <div className="mb-6 flex items-center justify-between gap-4">
          <div><h1 className="text-2xl font-semibold">Formulaires</h1><p className="text-sm text-muted-foreground">Partagez un lien, recevez les réponses dans le CRM et envoyez un email personnalisé automatiquement.</p></div>
          <Button onClick={() => { setSlug(""); setDraft(empty()); }}><Plus className="mr-1 h-4 w-4" />Nouveau formulaire</Button>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(data?.forms ?? []).map((f) => (
            <Card key={f.id} className="cursor-pointer transition hover:border-primary" onClick={() => open(f)}>
              <CardHeader><CardTitle className="text-base">{f.title}</CardTitle></CardHeader>
              <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
                <span>{data?.counts[f.id] ?? 0} réponse(s) · {f.is_published ? "En ligne" : "Hors ligne"}</span>
                <span className="flex shrink-0 items-center">
                <Button size="icon" variant="ghost" aria-label={`Dupliquer ${f.title}`} title="Dupliquer" disabled={dupM.isPending} onClick={(e) => { e.stopPropagation(); dupM.mutate(f.id); }}><Copy className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={`Supprimer ${f.title}`} title="Supprimer" className="text-destructive" onClick={async (e) => { e.stopPropagation(); if (!confirm("Supprimer ce formulaire et ses réponses ?")) return; await del({ data: { id: f.id } }); qc.invalidateQueries({ queryKey: ["forms"] }); }}><Trash2 className="h-4 w-4" /></Button>
                </span>
              </CardContent>
            </Card>
          ))}
          {data && data.forms.length === 0 && <p className="text-sm text-muted-foreground">Aucun formulaire pour l'instant.</p>}
        </div>
      </AppShell>
    );
  }

  const upd = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const updS = (patch: Partial<Draft["settings"]>) => upd({ settings: { ...draft.settings, ...patch } });
  const updF = (i: number, patch: Partial<FormField>) => upd({ fields: draft.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const move = (i: number, d: number) => { const a = [...draft.fields]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j]!, a[i]!]; upd({ fields: a }); };
  const addField = (type: FieldType) => {
    const label = TYPE_LABEL[type];
    let key = keyFromLabel(label); let n = 2; while (draft.fields.some((f) => f.key === key)) key = `${keyFromLabel(label)}_${n++}`;
    const shared = type === "datepoll" || type === "media";
    // Date polls and commented media are collective by nature: show everyone's answers unless the owner already chose otherwise.
    const share = shared && draft.settings.shareResults === "none" && !draft.fields.some((f) => f.type === "datepoll" || f.type === "media");
    if (share) toast.info("Les participants verront les votes et commentaires des autres. Modifiable dans Réglages.");
    upd({
      fields: [...draft.fields, fieldSchema.parse({ id: crypto.randomUUID(), key, label, type, options: ["select", "radio", "checkbox"].includes(type) ? ["Option 1", "Option 2"] : type === "datepoll" ? [""] : [], crmField: type === "email" ? "email" : "" })],
      ...(share ? { settings: { ...draft.settings, shareResults: "names" as const } } : {}),
    });
  };
  const link = slug ? `${publicOrigin()}/f/${slug}` : "";
  const smart = link ? `${link}?email={{email}}&prenom={{first_name}}&src=campagne` : "";
  const vars = Object.fromEntries(draft.fields.map((f) => [f.key, `[${f.label}]`]));

  return (
    <AppShell>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setDraft(null)}>← Formulaires</Button>
        <Input className="max-w-md text-lg font-semibold" value={draft.title} onChange={(e) => upd({ title: e.target.value })} />
        <label className="flex items-center gap-2 text-sm"><Switch checked={draft.isPublished} onCheckedChange={(v) => upd({ isPublished: v })} />En ligne</label>
        <Button className="ml-auto" disabled={saveM.isPending} onClick={() => saveM.mutate(draft)}>{saveM.isPending ? "Enregistrement…" : "Enregistrer"}</Button>
      </div>
      <Tabs defaultValue="build">
        <TabsList>
          <TabsTrigger value="build">Questions</TabsTrigger>
          <TabsTrigger value="email">Email automatique</TabsTrigger>
          <TabsTrigger value="settings">Réglages</TabsTrigger>
          <TabsTrigger value="share">Partager</TabsTrigger>
          {draft.id && <TabsTrigger value="summary">Résumé</TabsTrigger>}
          {draft.id && <TabsTrigger value="responses">Réponses</TabsTrigger>}
        </TabsList>

        <TabsContent value="build" className="grid gap-4 lg:grid-cols-[1fr_220px]">
          <div className="space-y-3">
            <Textarea placeholder="Description affichée sous le titre" value={draft.description} onChange={(e) => upd({ description: e.target.value })} />
            {draft.fields.map((f, i) => (
              <Card key={f.id}><CardContent className="space-y-3 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-muted px-2 py-1 text-xs">{TYPE_LABEL[f.type]}</span>
                  <Input className="flex-1" value={f.label} onChange={(e) => updF(i, { label: e.target.value })} />
                  <Button size="icon" variant="ghost" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" className="text-destructive" onClick={() => upd({ fields: draft.fields.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                </div>
                {f.type !== "heading" && (
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div><Label className="text-xs">Variable</Label><Input value={f.key} onChange={(e) => updF(i, { key: keyFromLabel(e.target.value) })} /><p className="mt-1 text-xs text-muted-foreground">{`{{${f.key}}}`}</p></div>
                    <div><Label className="text-xs">Texte d'aide</Label><Input value={f.placeholder} onChange={(e) => updF(i, { placeholder: e.target.value })} /></div>
                    <div><Label className="text-xs">Enregistrer dans le CRM</Label>
                      <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.crmField} onChange={(e) => updF(i, { crmField: e.target.value })}>
                        {CRM_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select></div>
                    <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={f.required} onCheckedChange={(v) => updF(i, { required: v })} />Obligatoire</label>
                  </div>
                )}
                {["select", "radio", "checkbox"].includes(f.type) && (
                  <div><Label className="text-xs">Choix (un par ligne)</Label><Textarea value={f.options.join("\n")} onChange={(e) => updF(i, { options: e.target.value.split("\n") })} /></div>
                )}
                {f.type === "datepoll" && <DateSlotsEditor slots={f.options} onChange={(options) => updF(i, { options })} />}
                {f.type === "media" && <MediaFieldEditor field={f} onChange={(patch) => updF(i, patch)} />}
                {f.type === "file" && <p className="text-sm text-muted-foreground">Les participants pourront déposer plusieurs fichiers (50 Mo par fichier). Vous les téléchargerez dans l’onglet Réponses. Ils restent privés.</p>}
              </CardContent></Card>
            ))}
          </div>
          <Card className="h-fit"><CardHeader><CardTitle className="text-sm">Ajouter une question</CardTitle></CardHeader>
            <CardContent className="grid gap-1">{FIELD_TYPES.map((t) => <Button key={t} variant="outline" size="sm" className="justify-start" onClick={() => addField(t)}><Plus className="mr-1 h-3 w-3" />{TYPE_LABEL[t]}</Button>)}</CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="email" className="grid gap-4 lg:grid-cols-2">
          <Card><CardContent className="space-y-3 pt-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={draft.settings.autoReply.enabled} onCheckedChange={(v) => updS({ autoReply: { ...draft.settings.autoReply, enabled: v } })} />Envoyer un email à la personne qui répond</label>
            <div><Label>Boîte d'envoi</Label>
              <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.settings.mailboxId} onChange={(e) => updS({ mailboxId: e.target.value })}>
                <option value="">Boîte par défaut</option>
                {(data?.mailboxes ?? []).map((m) => <option key={m.id} value={m.id}>{m.label} — {m.from_email}</option>)}
              </select></div>
            <div><Label>Objet</Label><Input value={draft.settings.autoReply.subject} onChange={(e) => updS({ autoReply: { ...draft.settings.autoReply, subject: e.target.value } })} /></div>
            <div>
              <div className="mb-1 flex items-center justify-between"><Label>Message</Label>
                <Button size="sm" variant="ghost" onClick={() => setHtmlMode((v) => !v)}>{htmlMode ? "Éditeur visuel" : "Code HTML"}</Button></div>
              {htmlMode
                ? <Textarea rows={12} className="font-mono text-xs" value={draft.settings.autoReply.html} onChange={(e) => updS({ autoReply: { ...draft.settings.autoReply, html: e.target.value } })} />
                : <ClassicEditor key={draft.id ?? "new"} locale="fr" html={draft.settings.autoReply.html} variables={[...draft.fields.filter((f) => f.type !== "heading").map((f) => f.key), "email", "form_title"].filter((k, i, a) => k && a.indexOf(k) === i)} onChange={(h) => updS({ autoReply: { ...draft.settings.autoReply, html: h } })} />}
            </div>
            <p className="text-xs text-muted-foreground">Astuce : {"{{prenom|à vous}}"} affiche « à vous » si le champ est vide.</p>
          </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-sm">Aperçu : {renderTemplate(draft.settings.autoReply.subject, { ...vars, form_title: draft.title }, false)}</CardTitle></CardHeader>
            <CardContent><iframe title="aperçu" sandbox="" className="h-96 w-full rounded border bg-background" srcDoc={renderTemplate(draft.settings.autoReply.html, { ...vars, form_title: draft.title }, true)} /></CardContent></Card>
        </TabsContent>

        <TabsContent value="settings"><Card><CardContent className="grid gap-3 pt-4 sm:grid-cols-2">
          <div><Label>Ajouter les répondants à la liste</Label>
            <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.settings.listId} onChange={(e) => updS({ listId: e.target.value })}>
              <option value="">Aucune liste (CRM seulement)</option>
              {(data?.lists ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select></div>
          <div><Label>Mettre en copie (Cc) de chaque réponse</Label><Textarea rows={3} placeholder={"vous@exemple.fr, collegue@exemple.fr\nautre@exemple.fr"} value={draft.settings.notifyEmail} onChange={(e) => updS({ notifyEmail: e.target.value })} /><p className="text-xs text-muted-foreground mt-1">{parseRecipients(draft.settings.notifyEmail).length} destinataire(s) · séparez les adresses par une virgule ou un retour à la ligne. Chacun reçoit toutes les réponses remplies (jusqu'à 50 personnes).</p></div>

          <div><Label>Format de date affiché</Label>
            <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.settings.dateFormat} onChange={(e) => updS({ dateFormat: e.target.value as DateFormat })}>
              <option value="dd/mm/yyyy">JJ/MM/AAAA (31/12/2026)</option>
              <option value="dd/mm/yy">JJ/MM/AA (31/12/26)</option>
              <option value="mm/dd/yyyy">MM/JJ/AAAA (12/31/2026)</option>
              <option value="yyyy-mm-dd">AAAA-MM-JJ (2026-12-31)</option>
            </select><p className="text-xs text-muted-foreground mt-1">S'applique aux réponses, au récapitulatif email et aux variables {"{{date}}"}.</p></div>
          <div><Label>Sondages de dates et commentaires minutés : ce que voient les participants</Label>
            <select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.settings.shareResults} onChange={(e) => updS({ shareResults: e.target.value as ShareMode })}>
              <option value="names">Les réponses des autres, avec leur nom</option>
              <option value="totals">Les réponses des autres, sans les noms</option>
              <option value="none">Uniquement leur propre réponse</option>
            </select><p className="text-xs text-muted-foreground mt-1">Le nom affiché vient des questions Prénom / Nom du formulaire. Les emails ne sont jamais montrés.</p></div>
          <div><Label>Texte du bouton</Label><Input value={draft.settings.buttonLabel} onChange={(e) => updS({ buttonLabel: e.target.value })} /></div>
          <div><Label>Rediriger après envoi (URL, optionnel)</Label><Input placeholder="https://" value={draft.settings.redirectUrl} onChange={(e) => updS({ redirectUrl: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>Message de remerciement</Label><Textarea value={draft.settings.thankYou} onChange={(e) => updS({ thankYou: e.target.value })} /></div>
        </CardContent></Card></TabsContent>

        <TabsContent value="share"><Card><CardContent className="space-y-4 pt-4">
          {!slug ? <p className="text-sm text-muted-foreground">Enregistrez le formulaire pour obtenir son lien.</p> : <>
            <LinkRow label="Lien public" value={link} />
            <LinkRow label="Smartlink pour vos campagnes (pré-remplit email et prénom, et note la provenance)" value={smart} />
            <p className="text-xs text-muted-foreground">Ajoutez ?nom_de_variable=valeur à l'adresse pour pré-remplir n'importe quelle question, et &src=… pour savoir d'où vient la réponse.</p>
            <LinkRow label="Code d'intégration" value={`<iframe src="${link}" width="100%" height="700" style="border:0"></iframe>`} />
          </>}
        </CardContent></Card></TabsContent>

        {draft.id && <TabsContent value="summary"><SummaryTab formId={draft.id} fields={draft.fields} dateFormat={draft.settings.dateFormat} /></TabsContent>}
        {draft.id && <TabsContent value="responses"><Responses formId={draft.id} fields={draft.fields} dateFormat={draft.settings.dateFormat} /></TabsContent>}
      </Tabs>
    </AppShell>
  );
}

function LinkRow({ label, value }: { label: string; value: string }) {
  return (
    <div><Label>{label}</Label><div className="flex gap-2"><Input readOnly value={value} />
      <Button variant="outline" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copié"); }}><Copy className="h-4 w-4" /></Button></div></div>
  );
}

function Responses({ formId, fields, dateFormat }: { formId: string; fields: FormField[]; dateFormat: DateFormat }) {
  const fn = useServerFn(listSubmissions);
  const { data: rows = [] } = useQuery({ queryKey: ["form-subs", formId], queryFn: () => fn({ data: { formId } }) });
  const cols = fields.filter((f) => f.type !== "heading");
  const cell = (c: FormField, a: Record<string, string>) => {
    const v = a[c.key] ?? "";
    if (c.type === "datepoll") return formatDatePollAnswer(v, dateFormat);
    if (c.type === "file") return formFileNames(v);
    return c.type === "date" && v ? formatDateAnswer(v, dateFormat) : v;
  };
  const exportCsv = () => {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = [["Date", ...cols.map((c) => c.label), "Provenance", "Email auto"].map(q).join(","),
      ...rows.map((r) => { const a = r.answers as Record<string, string>; return [new Date(r.created_at).toLocaleString(), ...cols.map((c) => cell(c, a)), r.source, r.email_status ?? ""].map((x) => q(String(x))).join(","); })];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const el = document.createElement("a"); el.href = url; el.download = "reponses.csv"; el.click();
  };
  return (
    <Card><CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">{rows.length} réponse(s)</CardTitle>
      <Button variant="outline" size="sm" onClick={exportCsv}><Download className="mr-1 h-4 w-4" />CSV</Button></CardHeader>
      <CardContent className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Date</th>{cols.map((c) => <th key={c.id} className="p-2">{c.label}</th>)}<th className="p-2">Provenance</th><th className="p-2">Email auto</th></tr></thead>
        <tbody>{rows.map((r) => { const a = r.answers as Record<string, string>; return (
          <tr key={r.id} className="border-b"><td className="p-2 whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>{cols.map((c) => <td key={c.id} className="p-2 whitespace-pre-line">{c.type === "file" ? <FormFileDownloads submissionId={r.id} fieldKey={c.key} value={a[c.key] ?? ""} /> : cell(c, a)}</td>)}<td className="p-2">{r.source}</td><td className="p-2">{r.email_status === "sent" ? "Envoyé" : r.email_status ?? "—"}</td></tr>
        ); })}</tbody>
      </table></CardContent></Card>
  );
}

function SummaryTab({ formId, fields, dateFormat }: { formId: string; fields: FormField[]; dateFormat: DateFormat }) {
  const fn = useServerFn(listSubmissions);
  const { data: rows = [] } = useQuery({ queryKey: ["form-subs", formId], queryFn: () => fn({ data: { formId } }) });
  return <FormSummary fields={fields} dateFormat={dateFormat} answers={rows.map((r) => r.answers as Record<string, string>)} />;
}
