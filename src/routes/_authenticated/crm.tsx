import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CrmContactsBrowser, type CrmContactSort } from "@/components/CrmContactsBrowser";
import type { EngagementSummary, HeatFilter } from "@/lib/contact-engagement";
import { TasksCard } from "@/components/TasksCard";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import {
  createActivity,
  createCompany,
  createDeal,
  getCrm,
  toggleActivity,
  updateDealStage,
} from "@/lib/crm.functions";
import { getSettings, setContactFields } from "@/lib/settings.functions";

export const Route = createFileRoute("/_authenticated/crm")({
  head: () => ({
    meta: [
      { title: "Contacts et structures synchronisés avec Orfeo — Liame" },
      {
        name: "description",
        content:
          "Gérez vos entreprises, vos contacts, votre pipeline de deals et vos activités commerciales dans un CRM intégré.",
      },
      { property: "og:title", content: "Contacts et structures synchronisés avec Orfeo — Liame" },
      { property: "og:description", content: "CRM intégré : entreprises, contacts, pipeline de deals et activités." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Crm,
});

const stages = ["new", "qualified", "proposal", "won", "lost"] as const;
type Stage = (typeof stages)[number];
const activityTypes = ["note", "call", "email", "task", "meeting"] as const;

function Crm() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const fetchCrm = useServerFn(getCrm);
  const addCompany = useServerFn(createCompany);
  const addDeal = useServerFn(createDeal);
  const moveDeal = useServerFn(updateDealStage);
  const addActivity = useServerFn(createActivity);
  const flipActivity = useServerFn(toggleActivity);

  const [company, setCompany] = useState({ name: "", domain: "", industry: "", size: "", notes: "" });
  const [deal, setDeal] = useState({ title: "", value: "0", stage: "new" as Stage, companyId: "" });
  const [activity, setActivity] = useState({
    subject: "",
    type: "note" as (typeof activityTypes)[number],
    notes: "",
  });

  const { data } = useQuery({ queryKey: ["crm"], queryFn: () => fetchCrm() });
  const [contactTotal, setContactTotal] = useState<number | null>(null);
  const [engagementSummary, setEngagementSummary] = useState<EngagementSummary | null>(null);
  const [preset, setPreset] = useState<{ sort: CrmContactSort; heat: HeatFilter; seq: number } | null>(null);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["crm"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");

  const companyMutation = useMutation({
    mutationFn: () =>
      addCompany({
        data: {
          name: company.name.trim(),
          ...(company.domain.trim() ? { domain: company.domain.trim() } : {}),
          ...(company.industry.trim() ? { industry: company.industry.trim() } : {}),
          ...(company.size.trim() ? { size: company.size.trim() } : {}),
          ...(company.notes.trim() ? { notes: company.notes.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setCompany({ name: "", domain: "", industry: "", size: "", notes: "" });
      invalidate();
    },
    onError,
  });

  const dealMutation = useMutation({
    mutationFn: () =>
      addDeal({
        data: {
          title: deal.title.trim(),
          value: Number(deal.value) || 0,
          stage: deal.stage,
          ...(deal.companyId ? { companyId: deal.companyId } : {}),
        },
      }),
    onSuccess: () => {
      setDeal({ title: "", value: "0", stage: "new", companyId: "" });
      invalidate();
    },
    onError,
  });

  const stageMutation = useMutation({
    mutationFn: (payload: { id: string; stage: Stage }) => moveDeal({ data: payload }),
    onSuccess: invalidate,
    onError,
  });

  const activityMutation = useMutation({
    mutationFn: () =>
      addActivity({
        data: {
          subject: activity.subject.trim(),
          type: activity.type,
          ...(activity.notes.trim() ? { notes: activity.notes.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setActivity({ subject: "", type: "note", notes: "" });
      invalidate();
    },
    onError,
  });

  const toggleMutation = useMutation({
    mutationFn: (payload: { id: string; done: boolean }) => flipActivity({ data: payload }),
    onSuccess: invalidate,
    onError,
  });

  const companies = data?.companies ?? [];
  const deals = data?.deals ?? [];
  const activities = data?.activities ?? [];
  const contacts = data?.contacts ?? [];

  // Custom CRM fields: definitions come from Settings, values live on each contact.
  const fetchSettings = useServerFn(getSettings);
  const saveFields = useServerFn(setContactFields);
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: () => fetchSettings() });
  const definitions = settings?.fields ?? [];
  const [fieldContact, setFieldContact] = useState("");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const fieldsMutation = useMutation({
    mutationFn: () => saveFields({ data: { contactId: fieldContact, values: fieldValues } }),
    onSuccess: () => {
      toast.success(locale === "fr" ? "Champs enregistrés" : "Fields saved");
      queryClient.invalidateQueries({ queryKey: ["crm"] });
    },
    onError,
  });

  const pipelineValue = deals
    .filter((d) => d.stage !== "lost")
    .reduce((sum, d) => sum + Number(d.value ?? 0), 0);

  return (
    <AppShell>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {locale === "fr" ? "Contacts & CRM" : "Contacts & CRM"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {locale === "fr"
            ? "Recherchez vos contacts, identifiez les plus chauds ou les plus actifs, et suivez vos tâches."
            : "Search contacts, spot the hottest or most active ones, and track your tasks."}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setPreset({ sort: "created_at", heat: "all", seq: Date.now() })}
          className="text-left"
        >
          <Card className="transition-colors hover:border-primary/40" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{t("crm_stat_contacts")}</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight">{(contactTotal ?? contacts.length).toLocaleString(locale)}</p>
            </CardContent>
          </Card>
        </button>
        <button
          type="button"
          onClick={() => setPreset({ sort: "hottest", heat: "hot", seq: Date.now() })}
          className="text-left"
        >
          <Card className="transition-colors hover:border-primary/40" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{locale === "fr" ? "Contacts chauds" : "Hot contacts"}</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight">{(engagementSummary?.hot ?? 0).toLocaleString(locale)}</p>
            </CardContent>
          </Card>
        </button>
        <button
          type="button"
          onClick={() => setPreset({ sort: "most_active", heat: "active", seq: Date.now() })}
          className="text-left"
        >
          <Card className="transition-colors hover:border-primary/40" style={{ boxShadow: "var(--shadow-card)" }}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{locale === "fr" ? "Contacts actifs" : "Active contacts"}</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight">{(engagementSummary?.active ?? 0).toLocaleString(locale)}</p>
            </CardContent>
          </Card>
        </button>
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">{t("crm_stat_pipeline")}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">{`${pipelineValue.toLocaleString(locale)} €`}</p>
          </CardContent>
        </Card>
      </div>

      <CrmContactsBrowser
        fr={locale === "fr"}
        onTotal={setContactTotal}
        onSummary={setEngagementSummary}
        preset={preset}
      />
      <TasksCard fr={locale === "fr"} title={locale === "fr" ? "Mes tâches et tâches attribuées" : "My & assigned tasks"} />

      <div className="grid gap-4 md:grid-cols-2">
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>{t("crm_new_company")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={t("crm_company_name")}
              value={company.name}
              onChange={(e) => setCompany({ ...company, name: e.target.value })}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="exemple.com"
                value={company.domain}
                onChange={(e) => setCompany({ ...company, domain: e.target.value })}
              />
              <Input
                placeholder={t("crm_industry")}
                value={company.industry}
                onChange={(e) => setCompany({ ...company, industry: e.target.value })}
              />
            </div>
            <Textarea
              rows={2}
              placeholder={t("crm_notes")}
              value={company.notes}
              onChange={(e) => setCompany({ ...company, notes: e.target.value })}
            />
            <Button disabled={!company.name.trim() || companyMutation.isPending} onClick={() => companyMutation.mutate()}>
              {t("create")}
            </Button>
          </CardContent>
        </Card>

        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>{t("crm_new_deal")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder={t("crm_deal_title")}
              value={deal.title}
              onChange={(e) => setDeal({ ...deal, title: e.target.value })}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                type="number"
                min={0}
                value={deal.value}
                onChange={(e) => setDeal({ ...deal, value: e.target.value })}
              />
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={deal.stage}
                onChange={(e) => setDeal({ ...deal, stage: e.target.value as Stage })}
              >
                {stages.map((s) => (
                  <option key={s} value={s}>
                    {t(`stage_${s}`)}
                  </option>
                ))}
              </select>
              <select
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={deal.companyId}
                onChange={(e) => setDeal({ ...deal, companyId: e.target.value })}
              >
                <option value="">{t("crm_no_company")}</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <Button disabled={!deal.title.trim() || dealMutation.isPending} onClick={() => dealMutation.mutate()}>
              {t("create")}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("crm_pipeline")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-5">
            {stages.map((stage) => (
              <div key={stage} className="rounded-lg border border-border bg-surface p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t(`stage_${stage}`)}
                </p>
                <div className="space-y-2">
                  {deals
                    .filter((d) => d.stage === stage)
                    .map((d) => (
                      <div key={d.id} className="rounded-md border border-border bg-card p-2 text-sm">
                        <p className="font-medium">{d.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {Number(d.value).toLocaleString(locale)} €
                        </p>
                        <select
                          className="mt-2 w-full rounded border border-input bg-background px-1 py-1 text-xs"
                          value={d.stage}
                          onChange={(e) => stageMutation.mutate({ id: d.id, stage: e.target.value as Stage })}
                        >
                          {stages.map((s) => (
                            <option key={s} value={s}>
                              {t(`stage_${s}`)}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("crm_activities")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <Input
              placeholder={t("crm_activity_subject")}
              value={activity.subject}
              onChange={(e) => setActivity({ ...activity, subject: e.target.value })}
            />
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={activity.type}
              onChange={(e) =>
                setActivity({ ...activity, type: e.target.value as (typeof activityTypes)[number] })
              }
            >
              {activityTypes.map((a) => (
                <option key={a} value={a}>
                  {t(`act_${a}`)}
                </option>
              ))}
            </select>
            <Button
              disabled={!activity.subject.trim() || activityMutation.isPending}
              onClick={() => activityMutation.mutate()}
            >
              {t("add")}
            </Button>
          </div>
          {activities.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{t("crm_no_activity")}</p>
          ) : (
            <ul className="space-y-2">
              {activities.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border p-3 text-sm"
                >
                  <div>
                    <p className={a.done ? "font-medium line-through text-muted-foreground" : "font-medium"}>
                      {a.subject}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t(`act_${a.type}`)} · {new Date(a.created_at).toLocaleDateString(locale)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleMutation.mutate({ id: a.id, done: !a.done })}
                  >
                    {a.done ? t("reopen") : t("done")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{locale === "fr" ? "Champs personnalisés" : "Custom fields"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {locale === "fr"
              ? "Complétez vos propres informations sur un contact. Créez les champs dans Paramètres."
              : "Fill in your own information on a contact. Create the fields in Settings."}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <select
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={fieldContact}
            onChange={(e) => {
              setFieldContact(e.target.value);
              const contact = contacts.find((c) => c.id === e.target.value);
              setFieldValues((contact?.custom_fields as Record<string, string>) ?? {});
            }}
          >
            <option value="">{locale === "fr" ? "Choisir un contact" : "Pick a contact"}</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.email}
              </option>
            ))}
          </select>

          {definitions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {locale === "fr"
                ? "Aucun champ personnalisé défini pour l'instant."
                : "No custom field defined yet."}
            </p>
          ) : (
            fieldContact && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {definitions.map((d) => (
                    <label key={d.id} className="text-sm">
                      <span className="text-muted-foreground">{d.label}</span>
                      <Input
                        className="mt-1"
                        value={fieldValues[d.key] ?? ""}
                        onChange={(e) => setFieldValues({ ...fieldValues, [d.key]: e.target.value })}
                      />
                    </label>
                  ))}
                </div>
                <Button disabled={fieldsMutation.isPending} onClick={() => fieldsMutation.mutate()}>
                  {locale === "fr" ? "Enregistrer les champs" : "Save fields"}
                </Button>
              </>
            )
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
