import { createFileRoute } from "@tanstack/react-router";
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
import {
  deleteCampaign,
  getCampaigns,
  queueCampaign,
  saveCampaign,
} from "@/lib/campaigns.functions";

export const Route = createFileRoute("/_authenticated/campaigns")({
  head: () => ({
    meta: [
      { title: "Campagnes email — Inboxly" },
      {
        name: "description",
        content:
          "Créez vos campagnes email : objet, A/B testing, préheader, planification et envoi par lots de 1 000 destinataires.",
      },
      { property: "og:title", content: "Campagnes email — Inboxly" },
      { property: "og:description", content: "Créateur de campagnes email avec A/B testing et planification." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Campaigns,
});

function Campaigns() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const fetchCampaigns = useServerFn(getCampaigns);
  const save = useServerFn(saveCampaign);
  const queue = useServerFn(queueCampaign);
  const remove = useServerFn(deleteCampaign);

  const [form, setForm] = useState({
    name: "",
    subject: "",
    subjectB: "",
    preheader: "",
    body: "",
    listId: "",
    scheduledAt: "",
  });

  const { data } = useQuery({ queryKey: ["campaigns"], queryFn: () => fetchCampaigns() });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["campaigns"] });
  const onError = (error: unknown) =>
    toast.error(error instanceof Error ? error.message : "Error");

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          name: form.name.trim(),
          subject: form.subject.trim(),
          body: form.body.trim(),
          ...(form.subjectB.trim() ? { subjectB: form.subjectB.trim() } : {}),
          ...(form.preheader.trim() ? { preheader: form.preheader.trim() } : {}),
          ...(form.listId ? { listId: form.listId } : {}),
          ...(form.scheduledAt ? { scheduledAt: form.scheduledAt } : {}),
        },
      }),
    onSuccess: () => {
      setForm({ name: "", subject: "", subjectB: "", preheader: "", body: "", listId: "", scheduledAt: "" });
      toast.success(t("camp_saved"));
      invalidate();
    },
    onError,
  });

  const queueMutation = useMutation({
    mutationFn: (id: string) => queue({ data: { id } }),
    onSuccess: (result) => {
      toast.success(
        locale === "fr"
          ? `${result.recipients} destinataire(s) en file, ${result.batches} lot(s) de 1 000`
          : `${result.recipients} recipient(s) queued in ${result.batches} batch(es) of 1,000`,
      );
      invalidate();
    },
    onError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: invalidate,
    onError,
  });

  const campaigns = data?.campaigns ?? [];
  const lists = data?.lists ?? [];

  return (
    <AppShell>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("camp_new")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("camp_sub")}</p>
        </CardHeader>
        <CardContent className="space-y-3">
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
            <Input
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
            />
          </div>
          <Textarea
            rows={8}
            placeholder={t("camp_body")}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
          <Button
            disabled={
              saveMutation.isPending ||
              !form.name.trim() ||
              !form.subject.trim() ||
              !form.body.trim()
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
                      {c.opens} {t("camp_opens")} · {c.clicks} {t("camp_clicks")}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={queueMutation.isPending || c.status === "queued"}
                      onClick={() => queueMutation.mutate(c.id)}
                    >
                      {t("camp_queue")}
                    </Button>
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
