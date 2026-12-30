import { listOrfeoRecords } from "@/lib/integrations.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { VisualBuilder } from "@/components/email/VisualBuilder";
import { ClassicEditor } from "@/components/email/ClassicEditor";
import { Attachments, type Attachment } from "@/components/email/Attachments";
import { blocksToHtml, blocksToText, type EmailBlock } from "@/components/email/blocks";
import { MediaLibrary } from "@/components/email/MediaLibrary";
import {
  deleteCampaign,
  getCampaigns,
  pauseCampaign,
  saveCampaign,
  scheduleCampaign,
} from "@/lib/campaigns.functions";
import {
  createProject,
  deleteProject,
  deleteTemplate,
  getLibrary,
  saveTemplate,
} from "@/lib/library.functions";
import { getMailboxes } from "@/lib/mailboxes.functions";

export const Route = createFileRoute("/_authenticated/campaigns")({
  head: () => ({
    meta: [
      { title: "Campagnes email — Liame" },
      {
        name: "description",
        content:
          "Créez vos campagnes avec un éditeur visuel drag-and-drop ou un éditeur classique, ajoutez des pièces jointes et limitez l'envoi à X emails par jour.",
      },
      { property: "og:title", content: "Campagnes email — Liame" },
      {
        property: "og:description",
        content: "Éditeur visuel, pièces jointes, planification et quota d'envoi journalier.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Campaigns,
});

type Mode = "visual" | "classic";

function Campaigns() {
  const { t, locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const fetchCampaigns = useServerFn(getCampaigns);
  const save = useServerFn(saveCampaign);
  const schedule = useServerFn(scheduleCampaign);
  const pause = useServerFn(pauseCampaign);
  const remove = useServerFn(deleteCampaign);

  const [mode, setMode] = useState<Mode>("visual");
  const [blocks, setBlocks] = useState<EmailBlock[]>([]);
  const [classicHtml, setClassicHtml] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    subject: "",
    subjectB: "",
    preheader: "",
    fromName: "",
    replyTo: "",
    listId: "",
    projectId: "",
    scheduledAt: "",
    dailyLimit: "100",
    sendHour: "9",
    sequenceId: "",
    sequenceDelayDays: "0",
    senderIdentityId: "",
    mailboxId: "",
    orfeoRecordId: "",
    abEnabled: false,
    abSplit: "50",
    bodyB: "",
  });

  const { data } = useQuery({ queryKey: ["campaigns"], queryFn: () => fetchCampaigns() });
  const fetchLibrary = useServerFn(getLibrary);
  const { data: library } = useQuery({ queryKey: ["library"], queryFn: () => fetchLibrary() });
  const fetchMailboxes = useServerFn(getMailboxes);
  const { data: mailboxData } = useQuery({ queryKey: ["mailboxes"], queryFn: () => fetchMailboxes() });
  const mailboxes = mailboxData?.mailboxes ?? [];
  const fetchOrfeo = useServerFn(listOrfeoRecords);
  const { data: orfeoData } = useQuery({ queryKey: ["orfeo-records"], queryFn: () => fetchOrfeo() });
  const [newProject, setNewProject] = useState("");
  const [filterProject, setFilterProject] = useState("");
  const [templateName, setTemplateName] = useState("");
  const addProject = useServerFn(createProject);
  const removeProject = useServerFn(deleteProject);
  const storeTemplate = useServerFn(saveTemplate);
  const removeTemplate = useServerFn(deleteTemplate);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["campaigns"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");

  const html = mode === "visual" ? blocksToHtml(blocks, form.preheader) : classicHtml;
  const plain = mode === "visual" ? blocksToText(blocks) : classicHtml.replace(/<[^>]+>/g, " ").trim();

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          ...(editId ? { id: editId } : {}),
          name: form.name.trim(),
          subject: form.subject.trim(),
          body: plain || form.subject.trim(),
          htmlBody: html,
          editorMode: mode === "visual" ? ("visual" as const) : ("classic" as const),
          design: mode === "visual" ? (blocks as unknown as Record<string, unknown>[]) : [],
          attachments,
          dailyLimit: Math.max(1, Number(form.dailyLimit) || 100),
          sendHour: Math.min(23, Math.max(0, Number(form.sendHour) || 0)),
          sequenceDelayDays: Math.min(365, Math.max(0, Number(form.sequenceDelayDays) || 0)),
          ...(form.sequenceId ? { sequenceId: form.sequenceId } : {}),
          ...(form.subjectB.trim() ? { subjectB: form.subjectB.trim() } : {}),
          ...(form.preheader.trim() ? { preheader: form.preheader.trim() } : {}),
          ...(form.fromName.trim() ? { fromName: form.fromName.trim() } : {}),
          ...(form.replyTo.trim() ? { replyTo: form.replyTo.trim() } : {}),
          ...(form.listId ? { listId: form.listId } : {}),
          ...(form.projectId ? { projectId: form.projectId } : {}),
          ...(form.scheduledAt ? { scheduledAt: form.scheduledAt } : {}),
          ...(form.senderIdentityId ? { senderIdentityId: form.senderIdentityId } : {}),
          ...(form.mailboxId ? { mailboxId: form.mailboxId } : {}),
          ...(form.orfeoRecordId ? { orfeoRecordId: form.orfeoRecordId } : {}),
          abEnabled: form.abEnabled,
          abSplit: Math.min(95, Math.max(5, Number(form.abSplit) || 50)),
          ...(form.abEnabled && form.bodyB.trim() ? { bodyB: form.bodyB.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setForm((prev) => ({
        ...prev,
        name: "",
        subject: "",
        subjectB: "",
        preheader: "",
        fromName: "",
        replyTo: "",
        listId: "",
        scheduledAt: "",
      }));
      setBlocks([]);
      setClassicHtml("");
      setAttachments([]);
      setEditId(null);
      toast.success(t("camp_saved"));
      invalidate();
    },
    onError,
  });

  const scheduleMutation = useMutation({
    mutationFn: (vars: { id: string; dailyLimit: number; sendHour: number }) =>
      schedule({ data: { id: vars.id, dailyLimit: vars.dailyLimit, sendHour: vars.sendHour } }),
    onSuccess: (result) => {
      toast.success(
        fr
          ? `${result.recipients} destinataires planifiés · ${result.dailyLimit}/jour à ${String(result.sendHour).padStart(2, "0")}h sur ${result.days} jour(s), fin le ${result.lastDay}`
          : `${result.recipients} recipients scheduled · ${result.dailyLimit}/day at ${String(result.sendHour).padStart(2, "0")}:00 over ${result.days} day(s), ends ${result.lastDay}`,
      );
      invalidate();
    },
    onError,
  });

  const pauseMutation = useMutation({
    mutationFn: (id: string) => pause({ data: { id } }),
    onSuccess: invalidate,
    onError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: invalidate,
    onError,
  });

  const invalidateLibrary = () => queryClient.invalidateQueries({ queryKey: ["library"] });

  const projectMutation = useMutation({
    mutationFn: (name: string) => addProject({ data: { name } }),
    onSuccess: () => {
      setNewProject("");
      invalidateLibrary();
    },
    onError,
  });

  const projectDeleteMutation = useMutation({
    mutationFn: (id: string) => removeProject({ data: { id } }),
    onSuccess: () => {
      invalidateLibrary();
      invalidate();
    },
    onError,
  });

  const templateMutation = useMutation({
    mutationFn: () =>
      storeTemplate({
        data: {
          name: templateName.trim() || form.name.trim() || (fr ? "Modèle sans titre" : "Untitled template"),
          subject: form.subject.trim(),
          editorMode: mode,
          htmlBody: html,
          design: mode === "visual" ? (blocks as unknown as Record<string, unknown>[]) : [],
          attachments,
          ...(form.preheader.trim() ? { preheader: form.preheader.trim() } : {}),
          ...(form.projectId ? { projectId: form.projectId } : {}),
        },
      }),
    onSuccess: () => {
      setTemplateName("");
      toast.success(fr ? "Modèle enregistré." : "Template saved.");
      invalidateLibrary();
    },
    onError,
  });

  const templateDeleteMutation = useMutation({
    mutationFn: (id: string) => removeTemplate({ data: { id } }),
    onSuccess: invalidateLibrary,
    onError,
  });

  const sectionMutation = useMutation({
    mutationFn: (section: { name: string; blocks: EmailBlock[] }) => storeTemplate({
      data: {
        name: `[section] ${section.name}`,
        subject: "",
        editorMode: "visual",
        htmlBody: blocksToHtml(section.blocks),
        design: section.blocks as unknown as Record<string, unknown>[],
        attachments: [],
      },
    }),
    onSuccess: () => {
      toast.success(fr ? "Section enregistrée." : "Section saved.");
      invalidateLibrary();
    },
    onError,
  });

  const campaigns = data?.campaigns ?? [];
  const lists = data?.lists ?? [];
  const sequences = data?.sequences ?? [];
  const senders = data?.senders ?? [];
  const projects = library?.projects ?? [];
  const templates = library?.templates ?? [];
  const media = library?.media ?? [];
  const mediaFolders = library?.folders ?? [];
  const projectName = (id: string | null) => projects.find((p) => p.id === id)?.name ?? null;
  const listName = (id: string | null) => lists.find((l) => l.id === id)?.name ?? null;

  const startEdit = (c: (typeof campaigns)[number]) => {
    setEditId(c.id);
    const isVisual = c.editor_mode !== "classic";
    setMode(isVisual ? "visual" : "classic");
    if (isVisual) setBlocks(((c.design as unknown as EmailBlock[]) ?? []).slice(0, 200));
    else setClassicHtml(c.html_body ?? c.body ?? "");
    setAttachments(((c.attachments as unknown as Attachment[]) ?? []).slice(0, 10));
    setForm({
      name: c.name ?? "",
      subject: c.subject ?? "",
      subjectB: c.subject_b ?? "",
      preheader: c.preheader ?? "",
      fromName: c.from_name ?? "",
      replyTo: c.reply_to ?? "",
      listId: c.list_id ?? "",
      projectId: c.project_id ?? "",
      scheduledAt: c.scheduled_at ? new Date(c.scheduled_at).toISOString().slice(0, 16) : "",
      dailyLimit: String(c.daily_limit ?? 100),
      sendHour: String(c.send_hour ?? 9),
      sequenceId: c.sequence_id ?? "",
      sequenceDelayDays: String(c.sequence_delay_days ?? 0),
      senderIdentityId: c.sender_identity_id ?? "",
      mailboxId: c.mailbox_id ?? "",
      orfeoRecordId: c.orfeo_record_id ?? "",
      abEnabled: Boolean(c.ab_enabled),
      abSplit: String(c.ab_split ?? 50),
      bodyB: c.body_b ?? "",
    });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    toast.success(fr ? "Campagne chargée pour modification." : "Campaign loaded for editing.");
  };

  const cancelEdit = () => {
    setEditId(null);
    setBlocks([]);
    setClassicHtml("");
    setAttachments([]);
    setForm((prev) => ({
      ...prev,
      name: "",
      subject: "",
      subjectB: "",
      preheader: "",
      fromName: "",
      replyTo: "",
      listId: "",
      scheduledAt: "",
      bodyB: "",
    }));
  };
  const visibleCampaigns = filterProject
    ? campaigns.filter((c) => (filterProject === "none" ? !c.project_id : c.project_id === filterProject))
    : campaigns;

  const applyTemplate = (template: (typeof templates)[number]) => {
    setMode(template.editor_mode === "classic" ? "classic" : "visual");
    if (template.editor_mode === "classic") setClassicHtml(template.html_body ?? "");
    else setBlocks((template.design as unknown as EmailBlock[]) ?? []);
    setAttachments(((template.attachments as unknown as Attachment[]) ?? []).slice(0, 10));
    setForm((prev) => ({
      ...prev,
      subject: template.subject || prev.subject,
      preheader: template.preheader ?? prev.preheader,
      projectId: template.project_id ?? prev.projectId,
    }));
    toast.success(fr ? "Modèle chargé." : "Template loaded.");
  };

  return (
    <AppShell>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>
            {editId ? (fr ? "Modifier la campagne" : "Edit campaign") : t("camp_new")}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Composez avec l'éditeur visuel ou l'éditeur classique, ajoutez vos pièces jointes et fixez un quota d'envoi journalier."
              : "Compose with the visual or classic editor, add attachments and set a daily sending quota."}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              placeholder={t("camp_name")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              placeholder={t("camp_preheader")}
              value={form.preheader}
              onChange={(e) => setForm({ ...form, preheader: e.target.value })}
            />
            <Input
              placeholder={t("camp_subject_a")}
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
            />
            <Input
              placeholder={t("camp_subject_b")}
              value={form.subjectB}
              onChange={(e) => setForm({ ...form, subjectB: e.target.value })}
            />
            <Input
              placeholder={fr ? "Nom de l'expéditeur" : "Sender name"}
              value={form.fromName}
              onChange={(e) => setForm({ ...form, fromName: e.target.value })}
            />
            <Input
              placeholder={fr ? "Répondre à (email)" : "Reply-to (email)"}
              value={form.replyTo}
              onChange={(e) => setForm({ ...form, replyTo: e.target.value })}
            />
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.senderIdentityId}
              onChange={(e) => setForm({ ...form, senderIdentityId: e.target.value })}
            >
              <option value="">{fr ? "Adresse d'envoi (Paramètres)" : "Sending address (Settings)"}</option>
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.from_name ? `${s.from_name} · ` : ""}
                  {s.from_email}
                  {s.is_default ? (fr ? " (défaut)" : " (default)") : ""}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.mailboxId}
              onChange={(e) => setForm({ ...form, mailboxId: e.target.value })}
            >
              <option value="">{fr ? "Boîte d'envoi (par défaut)" : "Sending mailbox (default)"}</option>
              {mailboxes.map((box) => (
                <option key={box.id} value={box.id}>
                  {box.from_email} · {box.provider === "smtp" ? "SMTP" : box.provider}
                  {box.is_default ? (fr ? " (défaut)" : " (default)") : ""}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.listId}
              onChange={(e) => setForm({ ...form, listId: e.target.value })}
            >
              <option value="">{t("camp_all_contacts")}</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.projectId}
              onChange={(e) => setForm({ ...form, projectId: e.target.value })}
            >
              <option value="">{fr ? "Sans projet" : "No project"}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.orfeoRecordId}
              onChange={(e) => setForm({ ...form, orfeoRecordId: e.target.value })}
              title={fr ? "Variables : {{orfeo.titre}}, {{orfeo.<champ>}}" : "Variables: {{orfeo.titre}}, {{orfeo.<field>}}"}
            >
              <option value="">{fr ? "Sans fiche Orfeo (spectacle, lieu…)" : "No Orfeo record"}</option>
              {(orfeoData?.records ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.resource} · {r.label}
                </option>
              ))}
            </select>
            <Input
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
            />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              {fr ? "Maximum par jour" : "Max per day"}
              <Input
                type="number"
                min={1}
                className="w-28"
                value={form.dailyLimit}
                onChange={(e) => setForm({ ...form, dailyLimit: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              {fr ? "Heure d'envoi" : "Sending hour"}
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={form.sendHour}
                onChange={(e) => setForm({ ...form, sendHour: e.target.value })}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={String(h)}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              {fr ? "Séquence" : "Sequence"}
              <select
                className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                value={form.sequenceId}
                onChange={(e) => setForm({ ...form, sequenceId: e.target.value })}
              >
                <option value="">{fr ? "Aucune" : "None"}</option>
                {sequences.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              {fr ? "Décalage (jours)" : "Delay (days)"}
              <Input
                type="number"
                min={0}
                className="w-28"
                value={form.sequenceDelayDays}
                onChange={(e) => setForm({ ...form, sequenceDelayDays: e.target.value })}
              />
            </label>
          </div>

          <div className="space-y-3 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-border"
                  checked={form.abEnabled}
                  onChange={(e) => setForm({ ...form, abEnabled: e.target.checked })}
                />
                {fr ? "Test A/B d'envoi" : "A/B send test"}
              </label>
              {form.abEnabled && (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  {fr ? "Part de la version A (%)" : "Share for version A (%)"}
                  <Input
                    type="number"
                    min={5}
                    max={95}
                    className="w-24"
                    value={form.abSplit}
                    onChange={(e) => setForm({ ...form, abSplit: e.target.value })}
                  />
                </label>
              )}
            </div>
            {form.abEnabled ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {fr
                    ? "La version B utilise l'objet B ci-dessus et, si vous le renseignez, le texte alternatif suivant."
                    : "Version B uses subject B above and, when filled in, the alternative text below."}
                </p>
                <Textarea
                  rows={4}
                  placeholder={fr ? "Texte de la version B (optionnel)" : "Version B text (optional)"}
                  value={form.bodyB}
                  onChange={(e) => setForm({ ...form, bodyB: e.target.value })}
                />
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                {fr
                  ? "Activez le test A/B pour comparer deux objets et deux messages sur la même audience."
                  : "Turn on the A/B test to compare two subjects and two messages on the same audience."}
              </p>
            )}
          </div>

          <div className="flex gap-2">
            <Button size="sm" variant={mode === "visual" ? "default" : "outline"} onClick={() => setMode("visual")}>
              {fr ? "Éditeur visuel" : "Visual builder"}
            </Button>
            <Button size="sm" variant={mode === "classic" ? "default" : "outline"} onClick={() => setMode("classic")}>
              {fr ? "Éditeur classique" : "Classic editor"}
            </Button>
          </div>

          {mode === "visual" ? (
            <VisualBuilder
              blocks={blocks}
              onChange={setBlocks}
              preheader={form.preheader}
              locale={locale}
              savedSections={templates.filter(template => template.name.startsWith("[section] ")).map(template => ({
                id: template.id,
                name: template.name.slice(10),
                blocks: (template.design as unknown as EmailBlock[]) ?? [],
              }))}
              onSaveSection={(name, sectionBlocks) => sectionMutation.mutate({ name, blocks: sectionBlocks })}
            />
          ) : (
            <ClassicEditor html={classicHtml} onChange={setClassicHtml} locale={locale} />
          )}

          <Attachments items={attachments} onChange={setAttachments} locale={locale} />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={
                saveMutation.isPending || !form.name.trim() || !form.subject.trim() || (!plain && blocks.length === 0)
              }
              onClick={() => saveMutation.mutate()}
            >
              {editId ? (fr ? "Enregistrer les modifications" : "Save changes") : t("camp_save")}
            </Button>
            {editId && (
              <Button variant="outline" onClick={cancelEdit}>
                {fr ? "Annuler la modification" : "Cancel editing"}
              </Button>
            )}
            <Input
              className="w-56"
              placeholder={fr ? "Nom du modèle" : "Template name"}
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
            />
            <Button
              variant="outline"
              disabled={templateMutation.isPending || (!plain && blocks.length === 0)}
              onClick={() => templateMutation.mutate()}
            >
              {fr ? "Enregistrer comme modèle" : "Save as template"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Projets" : "Projects"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Regroupez vos campagnes, modèles et fichiers par projet."
              : "Group your campaigns, templates and files by project."}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              className="w-64"
              placeholder={fr ? "Nouveau projet" : "New project"}
              value={newProject}
              onChange={(e) => setNewProject(e.target.value)}
            />
            <Button
              disabled={!newProject.trim() || projectMutation.isPending}
              onClick={() => projectMutation.mutate(newProject.trim())}
            >
              {fr ? "Créer" : "Create"}
            </Button>
          </div>
          {projects.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {projects.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
                >
                  {p.name}
                  <span className="text-xs text-muted-foreground">
                    {campaigns.filter((c) => c.project_id === p.id).length}
                  </span>
                  <button
                    className="text-xs text-destructive"
                    onClick={() => projectDeleteMutation.mutate(p.id)}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Modèles d'email" : "Email templates"}</CardTitle>
        </CardHeader>
        <CardContent>
          {templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Aucun modèle. Composez un email puis cliquez sur « Enregistrer comme modèle »."
                : "No template yet. Compose an email then click “Save as template”."}
            </p>
          ) : (
            <div className="space-y-2">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{tpl.name.startsWith("[section] ") ? `${fr ? "Section" : "Section"} · ${tpl.name.slice(10)}` : tpl.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {tpl.subject || "—"}
                      {projectName(tpl.project_id) ? ` · ${projectName(tpl.project_id)}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => applyTemplate(tpl)}>
                      {fr ? "Utiliser" : "Use"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => templateDeleteMutation.mutate(tpl.id)}
                    >
                      {t("delete")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Bibliothèque de médias" : "Media library"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Classez vos images et PDF dans des dossiers, puis copiez le lien d'une image pour l'insérer dans un bloc."
              : "Organize images and PDFs into folders, then copy an image link to use it in a block."}
          </p>
        </CardHeader>
        <CardContent>
          <MediaLibrary items={media} folders={mediaFolders} locale={locale} {...(form.projectId ? { projectId: form.projectId } : {})} />
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("camp_list")}</CardTitle>
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={filterProject}
            onChange={(e) => setFilterProject(e.target.value)}
          >
            <option value="">{fr ? "Tous les projets" : "All projects"}</option>
            <option value="none">{fr ? "Sans projet" : "No project"}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent>
          {visibleCampaigns.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("camp_empty")}</p>
          ) : (
            <div className="space-y-3">
              {visibleCampaigns.map((c) => (
                <div key={c.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{c.name}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {fr ? "Objet" : "Subject"} : {c.subject}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {fr ? "Liste" : "List"} : {listName(c.list_id) ?? t("camp_all_contacts")}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {projectName(c.project_id) ? `${projectName(c.project_id)} · ` : ""}
                        {t(`camp_status_${c.status}`)} · {c.recipients_count} {t("camp_recipients")} ·{" "}
                        {c.daily_limit}/{fr ? "jour" : "day"} · {String(c.send_hour).padStart(2, "0")}
                        {fr ? "h" : ":00"} · {c.opens} {t("camp_opens")} ({c.recipients_count ? Math.round((c.opens / c.recipients_count) * 100) : 0} %) · {c.clicks} {t("camp_clicks")} ({c.recipients_count ? Math.round((c.clicks / c.recipients_count) * 100) : 0} %)
                        {c.attachments && Array.isArray(c.attachments) && c.attachments.length > 0
                          ? ` · ${c.attachments.length} ${fr ? "pièce(s) jointe(s)" : "attachment(s)"}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={scheduleMutation.isPending}
                        onClick={() =>
                          scheduleMutation.mutate({
                            id: c.id,
                            dailyLimit: c.daily_limit || 100,
                            sendHour: c.send_hour ?? 9,
                          })
                        }
                      >
                        {fr ? "Planifier l'envoi" : "Schedule sending"}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => startEdit(c)}>
                        {fr ? "Modifier" : "Edit"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewId(previewId === c.id ? null : c.id)}
                      >
                        {previewId === c.id
                          ? fr
                            ? "Masquer le message"
                            : "Hide message"
                          : fr
                            ? "Voir le message"
                            : "View message"}
                      </Button>
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/campaign/$id" params={{ id: c.id }}>
                          {fr ? "Résultats" : "Results"}
                        </Link>
                      </Button>
                      {c.status === "scheduled" && (
                        <Button size="sm" variant="outline" onClick={() => pauseMutation.mutate(c.id)}>
                          {fr ? "Mettre en pause" : "Pause"}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => deleteMutation.mutate(c.id)}>
                        {t("delete")}
                      </Button>
                    </div>
                  </div>
                  {previewId === c.id && (
                    <div className="mt-3 space-y-2 rounded-md border border-border bg-surface p-3">
                      {c.preheader && (
                        <p className="text-xs text-muted-foreground">
                          {t("camp_preheader")} : {c.preheader}
                        </p>
                      )}
                      {c.html_body ? (
                        <iframe
                          title={c.name}
                          srcDoc={c.html_body}
                          className="h-[420px] w-full rounded-md border border-border bg-card"
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap text-sm text-foreground">{c.body}</pre>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
