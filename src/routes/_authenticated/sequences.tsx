import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { SequenceSettingsPanel } from "@/components/SequenceSettingsPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { analyzeSpamRisk } from "@/lib/spam-check";
import { renderPersonalizedText } from "@/lib/personalize";
import { listTeamMembers } from "@/lib/tasks.functions";
import {
  addSequenceStep,
  createSequence,
  deleteSequenceStep,
  getSequences,
  runMySequencesNow,
  setSequenceStatus,
  type SequenceCondition,
} from "@/lib/sequences.functions";

export const Route = createFileRoute("/_authenticated/sequences")({
  head: () => ({
    meta: [
      { title: "Séquences multicanal — Inboxly" },
      {
        name: "description",
        content: "Construisez des séquences de prospection email, LinkedIn, téléphone et SMS avec délais entre chaque étape.",
      },
      { property: "og:title", content: "Séquences multicanal — Inboxly" },
      { property: "og:description", content: "Séquences de prospection email, LinkedIn, téléphone et SMS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Sequences,
});

const channels = ["email", "phone", "linkedin", "sms", "task"] as const;

const conditionFields = [
  { value: "opened_previous", fr: "A ouvert l'email précédent", en: "Opened previous email" },
  { value: "clicked_previous", fr: "A cliqué dans l'email précédent", en: "Clicked previous email" },
  { value: "replied", fr: "A répondu", en: "Replied" },
  { value: "status", fr: "Qualité de l'adresse", en: "Address quality" },
  { value: "score", fr: "Score du contact", en: "Contact score" },
  { value: "tag", fr: "Étiquette", en: "Tag" },
  { value: "company", fr: "Entreprise", en: "Company" },
  { value: "custom", fr: "Champ personnalisé", en: "Custom field" },
] as const;

const operators = [
  { value: "is", fr: "est", en: "is" },
  { value: "is_not", fr: "n'est pas", en: "is not" },
  { value: "gt", fr: "supérieur à", en: "greater than" },
  { value: "lt", fr: "inférieur à", en: "less than" },
  { value: "contains", fr: "contient", en: "contains" },
  { value: "not_contains", fr: "ne contient pas", en: "does not contain" },
] as const;

function Sequences() {
  const { t, locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const fetchSequences = useServerFn(getSequences);
  const fetchTeam = useServerFn(listTeamMembers);
  const create = useServerFn(createSequence);
  const addStep = useServerFn(addSequenceStep);
  const setStatus = useServerFn(setSequenceStatus);
  const removeStep = useServerFn(deleteSequenceStep);
  const runNow = useServerFn(runMySequencesNow);

  const [name, setName] = useState("");
  const [step, setStep] = useState({
    sequenceId: "",
    channel: "email" as (typeof channels)[number],
    delayDays: 2,
    subject: "",
    body: "",
    taskAssigneeId: "",
  });
  const [logic, setLogic] = useState<"and" | "or">("and");
  const [conditions, setConditions] = useState<SequenceCondition[]>([]);
  const [previewSeed, setPreviewSeed] = useState(0);

  const { data } = useQuery({ queryKey: ["sequences"], queryFn: () => fetchSequences() });
  const { data: team } = useQuery({ queryKey: ["team-members"], queryFn: () => fetchTeam() });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["sequences"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");

  const createMutation = useMutation({
    mutationFn: () => create({ data: { name: name.trim() } }),
    onSuccess: () => {
      setName("");
      invalidate();
    },
    onError,
  });

  const stepMutation = useMutation({
    mutationFn: () =>
      addStep({
        data: {
          sequenceId: step.sequenceId,
          channel: step.channel,
          delayDays: step.delayDays,
          ...(step.subject.trim() ? { subject: step.subject.trim() } : {}),
          ...(step.body.trim() ? { body: step.body.trim() } : {}),
          conditionLogic: logic,
          conditions,
          taskAssigneeId: step.channel !== "email" && step.taskAssigneeId ? step.taskAssigneeId : null,
        },
      }),
    onSuccess: () => {
      setStep({ ...step, subject: "", body: "", taskAssigneeId: "" });
      setConditions([]);
      toast.success(t("seq_step_added"));
      invalidate();
    },
    onError,
  });

  const runMutation = useMutation({
    mutationFn: () => runNow(),
    onSuccess: (res) => {
      toast.success(
        fr
          ? `Exécution : ${res.emailsSent} email(s), ${res.tasksCreated} tâche(s), ${res.stopped} arrêt(s)`
          : `Run: ${res.emailsSent} email(s), ${res.tasksCreated} task(s), ${res.stopped} stopped`,
      );
      invalidate();
    },
    onError,
  });

  const statusMutation = useMutation({
    mutationFn: (payload: { id: string; status: "draft" | "active" | "paused" }) =>
      setStatus({ data: payload }),
    onSuccess: invalidate,
    onError,
  });

  const sequences = data?.sequences ?? [];
  const steps = data?.steps ?? [];
  const enrollments = data?.enrollments ?? [];
  const mailboxes = data?.mailboxes ?? [];
  const lists = data?.lists ?? [];
  const members = team ?? [];
  const memberById = new Map(members.map((m) => [m.id, m.name]));

  const channelLabel = (ch: string) =>
    ch === "task" ? (fr ? "Tâche manuelle" : "Manual task") : t(`ch_${ch}`);

  const spamReport = useMemo(
    () => (step.channel === "email" && (step.subject.trim() || step.body.trim()) ? analyzeSpamRisk(step.subject, step.body) : null),
    [step.channel, step.subject, step.body],
  );
  const renderedPreview = useMemo(() => {
    if (!step.subject.trim() && !step.body.trim()) return null;
    const sample = { first_name: "Claire", structure: "Théâtre du Nord", ville: "Lille" };
    return {
      subject: renderPersonalizedText(step.subject, sample),
      body: renderPersonalizedText(step.body, sample),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.subject, step.body, previewSeed]);

  return (
    <AppShell>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{t("seq_new")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("seq_sub")}</p>
          </div>
          {sequences.length > 0 && (
            <Button size="sm" variant="outline" disabled={runMutation.isPending} onClick={() => runMutation.mutate()}>
              {runMutation.isPending ? (fr ? "Exécution…" : "Running…") : fr ? "Exécuter les étapes dues" : "Run due steps"}
            </Button>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row">
          <Input placeholder={t("seq_name")} value={name} onChange={(e) => setName(e.target.value)} />
          <Button disabled={!name.trim() || createMutation.isPending} onClick={() => createMutation.mutate()}>
            {t("create")}
          </Button>
        </CardContent>
      </Card>

      {sequences.length > 0 && (
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>{t("seq_add_step")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={step.sequenceId}
                onChange={(e) => setStep({ ...step, sequenceId: e.target.value })}
              >
                <option value="">{t("seq_pick")}</option>
                {sequences.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={step.channel}
                onChange={(e) => setStep({ ...step, channel: e.target.value as (typeof channels)[number] })}
              >
                {channels.map((c) => (
                  <option key={c} value={c}>
                    {channelLabel(c)}
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min={0}
                max={180}
                value={step.delayDays}
                onChange={(e) => setStep({ ...step, delayDays: Number(e.target.value) })}
                placeholder={t("seq_delay")}
              />
            </div>
            {step.channel !== "email" && members.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">
                  {fr ? "Tâche manuelle attribuée à :" : "Assign manual task to:"}
                </span>
                <select
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={step.taskAssigneeId}
                  onChange={(e) => setStep({ ...step, taskAssigneeId: e.target.value })}
                >
                  <option value="">{fr ? "Moi-même" : "Myself"}</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
            )}
            <Input
              placeholder={step.channel === "email" ? t("camp_subject_a") : fr ? "Titre de la tâche / appel (ex. Appeler {{prenom|le programmateur}})" : "Task / call title"}
              value={step.subject}
              onChange={(e) => setStep({ ...step, subject: e.target.value })}
            />
            <Textarea
              rows={4}
              placeholder={
                fr
                  ? "Texte avec variations {Bonjour|Salut} et secours {{prenom|Madame, Monsieur}}, {{structure|votre lieu}}…"
                  : "Text with {Hello|Hi} spintax and {{first_name|there}} fallbacks…"
              }
              value={step.body}
              onChange={(e) => setStep({ ...step, body: e.target.value })}
            />
            {renderedPreview && (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="font-medium">
                    {fr ? "Aperçu spintax / personnalisation" : "Spintax / personalisation preview"}
                    {spamReport && (
                      <span className={`ml-2 font-semibold ${spamReport.level === "safe" ? "text-success" : "text-destructive"}`}>
                        · Anti-spam {spamReport.score}/100
                      </span>
                    )}
                  </p>
                  {renderedPreview.subject && <p className="font-medium">{renderedPreview.subject}</p>}
                  {renderedPreview.body && <p className="whitespace-pre-wrap text-muted-foreground">{renderedPreview.body}</p>}
                </div>
                <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => setPreviewSeed((v) => v + 1)}>
                  {fr ? "Autre variante" : "Roll"}
                </Button>
              </div>
            )}
            <div className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium">
                  {fr ? "Conditions de déclenchement" : "Trigger conditions"}
                </p>
                <select
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  value={logic}
                  onChange={(e) => setLogic(e.target.value as "and" | "or")}
                >
                  <option value="and">{fr ? "Toutes (ET)" : "All (AND)"}</option>
                  <option value="or">{fr ? "Au moins une (OU)" : "Any (OR)"}</option>
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={conditions.length >= 10}
                  onClick={() =>
                    setConditions([...conditions, { field: "opened_previous", operator: "is", value: "true" }])
                  }
                >
                  {fr ? "Ajouter une condition" : "Add condition"}
                </Button>
              </div>

              {conditions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {fr
                    ? "Sans condition, l'étape part pour tous les contacts de la séquence."
                    : "With no condition, the step goes to every contact in the sequence."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {conditions.map((condition, index) => (
                    <li key={index} className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={condition.field}
                        onChange={(e) =>
                          setConditions(
                            conditions.map((c, i) =>
                              i === index ? { ...c, field: e.target.value as SequenceCondition["field"] } : c,
                            ),
                          )
                        }
                      >
                        {conditionFields.map((f) => (
                          <option key={f.value} value={f.value}>
                            {fr ? f.fr : f.en}
                          </option>
                        ))}
                      </select>
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={condition.operator}
                        onChange={(e) =>
                          setConditions(
                            conditions.map((c, i) =>
                              i === index
                                ? { ...c, operator: e.target.value as SequenceCondition["operator"] }
                                : c,
                            ),
                          )
                        }
                      >
                        {operators.map((o) => (
                          <option key={o.value} value={o.value}>
                            {fr ? o.fr : o.en}
                          </option>
                        ))}
                      </select>
                      <Input
                        className="h-9"
                        placeholder={fr ? "Valeur" : "Value"}
                        value={condition.value}
                        onChange={(e) =>
                          setConditions(
                            conditions.map((c, i) => (i === index ? { ...c, value: e.target.value } : c)),
                          )
                        }
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => setConditions(conditions.filter((_, i) => i !== index))}
                      >
                        ✕
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Button disabled={!step.sequenceId || stepMutation.isPending} onClick={() => stepMutation.mutate()}>
              {t("seq_add_step")}
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {sequences.map((s) => {
          const own = steps.filter((st) => st.sequence_id === s.id);
          const ownEnrollments = enrollments.filter((e) => e.sequence_id === s.id);
          return (
            <Card key={s.id} style={{ boxShadow: "var(--shadow-card)" }}>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>{s.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {t(`seq_status_${s.status}`)} · {ownEnrollments.length} {fr ? "inscrit(s)" : "enrolled"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={s.status === "active" ? "outline" : "default"}
                  onClick={() =>
                    statusMutation.mutate({ id: s.id, status: s.status === "active" ? "paused" : "active" })
                  }
                >
                  {s.status === "active" ? t("pause") : t("activate")}
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {own.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("seq_no_steps")}</p>
                ) : (
                  <ol className="space-y-2">
                    {own.map((st) => (
                      <li key={st.id} className="rounded-md border border-border p-3 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium">
                            {st.step_order}. {channelLabel(st.channel)} · J+{st.delay_days}
                            {st.task_assignee_id && memberById.get(st.task_assignee_id)
                              ? ` · ${memberById.get(st.task_assignee_id)}`
                              : ""}
                          </p>
                          <button
                            className="text-xs text-destructive"
                            onClick={() =>
                              removeStep({ data: { id: st.id } }).then(invalidate).catch(onError)
                            }
                          >
                            ✕
                          </button>
                        </div>
                        {st.subject && <p className="text-muted-foreground">{st.subject}</p>}
                        {Array.isArray(st.conditions) && st.conditions.length > 0 && (
                          <p className="mt-1 text-xs text-primary">
                            {fr ? "Si " : "If "}
                            {(st.conditions as SequenceCondition[])
                              .map((c) => {
                                const field = conditionFields.find((f) => f.value === c.field);
                                const op = operators.find((o) => o.value === c.operator);
                                return `${field ? (fr ? field.fr : field.en) : c.field} ${
                                  op ? (fr ? op.fr : op.en) : c.operator
                                } ${c.value}`;
                              })
                              .join(
                                st.condition_logic === "or" ? (fr ? " OU " : " OR ") : fr ? " ET " : " AND ",
                              )}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
                <SequenceSettingsPanel
                  seq={s}
                  mailboxes={mailboxes}
                  lists={lists}
                  enrollments={ownEnrollments}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>
    </AppShell>
  );
}
