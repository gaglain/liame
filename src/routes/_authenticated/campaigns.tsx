import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

export const Route = createFileRoute("/_authenticated/campaigns")({
  head: () => ({
    meta: [
      { title: "Campagnes email — Inboxly" },
      {
        name: "description",
        content:
          "Créez vos campagnes avec un éditeur visuel drag-and-drop ou un éditeur classique, ajoutez des pièces jointes et limitez l'envoi à X emails par jour.",
      },
      { property: "og:title", content: "Campagnes email — Inboxly" },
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
  });

  const { data } = useQuery({ queryKey: ["campaigns"], queryFn: () => fetchCampaigns() });
  const fetchLibrary = useServerFn(getLibrary);
  const { data: library } = useQuery({ queryKey: ["library"], queryFn: () => fetchLibrary() });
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

  const campaigns = data?.campaigns ?? [];
  const lists = data?.lists ?? [];
  const sequences = data?.sequences ?? [];
  const projects = library?.projects ?? [];
  const templates = library?.templates ?? [];
  const media = library?.media ?? [];
  const projectName = (id: string | null) => projects.find((p) => p.id === id)?.name ?? null;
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
          <CardTitle>{t("camp_new")}</CardTitle>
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

          <div className="flex gap-2">
            <Button size="sm" variant={mode === "visual" ? "default" : "outline"} onClick={() => setMode("visual")}>
              {fr ? "Éditeur visuel" : "Visual builder"}
            </Button>
            <Button size="sm" variant={mode === "classic" ? "default" : "outline"} onClick={() => setMode("classic")}>
              {fr ? "Éditeur classique" : "Classic editor"}
            </Button>
          </div>

          {mode === "visual" ? (
            <VisualBuilder blocks={blocks} onChange={setBlocks} preheader={form.preheader} locale={locale} />
          ) : (
            <ClassicEditor html={classicHtml} onChange={setClassicHtml} locale={locale} />
          )}

          <Attachments items={attachments} onChange={setAttachments} locale={locale} />

          <Button
            disabled={
              saveMutation.isPending || !form.name.trim() || !form.subject.trim() || (!plain && blocks.length === 0)
            }
            onClick={() => saveMutation.mutate()}
          >
            {t("camp_save")}
          </Button>
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("camp_list")}</CardTitle>
        </CardHeader>
        <CardContent>
          {campaigns.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("camp_empty")}</p>
          ) : (
            <div className="space-y-3">
              {campaigns.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{c.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{c.subject}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t(`camp_status_${c.status}`)} · {c.recipients_count} {t("camp_recipients")} ·{" "}
                      {c.daily_limit}/{fr ? "jour" : "day"} · {String(c.send_hour).padStart(2, "0")}
                      {fr ? "h" : ":00"} · {c.opens} {t("camp_opens")} · {c.clicks} {t("camp_clicks")}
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
                    <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(c.id)}>
                      {t("delete")}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
