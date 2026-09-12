import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { generateCampaign } from "@/lib/ai.functions";
import { saveCampaign } from "@/lib/campaigns.functions";

export const Route = createFileRoute("/_authenticated/ai")({
  head: () => ({
    meta: [
      { title: "Agent IA de campagnes — Inboxly" },
      {
        name: "description",
        content:
          "Générez une campagne email complète en moins de 5 minutes : objet A/B, préheader, corps du message, appel à l'action et titre de landing page.",
      },
      { property: "og:title", content: "Agent IA de campagnes — Inboxly" },
      { property: "og:description", content: "Génération de campagnes email complètes par IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AiAgent,
});

const tones = ["professional", "friendly", "direct", "premium"] as const;

type Generated = {
  name: string;
  subject_a: string;
  subject_b: string;
  preheader: string;
  body: string;
  cta: string;
  landing_headline: string;
};

function AiAgent() {
  const { t, locale } = useI18n();
  const generate = useServerFn(generateCampaign);
  const save = useServerFn(saveCampaign);

  const [goal, setGoal] = useState("");
  const [audience, setAudience] = useState("");
  const [tone, setTone] = useState<(typeof tones)[number]>("professional");
  const [result, setResult] = useState<Generated | null>(null);

  const generateMutation = useMutation({
    mutationFn: () =>
      generate({
        data: {
          goal: goal.trim(),
          tone,
          language: locale,
          ...(audience.trim() ? { audience: audience.trim() } : {}),
        },
      }),
    onSuccess: (data) => setResult(data),
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Error";
      toast.error(
        message === "rate_limited"
          ? t("ai_rate_limited")
          : message === "payment_required"
            ? t("ai_payment")
            : message,
      );
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          name: result!.name,
          subject: result!.subject_a,
          subjectB: result!.subject_b,
          preheader: result!.preheader,
          body: `${result!.body}\n\n${result!.cta}`,
        },
      }),
    onSuccess: () => toast.success(t("camp_saved")),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Error"),
  });

  return (
    <AppShell>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("ai_title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("ai_sub")}</p>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            rows={3}
            placeholder={t("ai_goal")}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              placeholder={t("ai_audience")}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            />
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={tone}
              onChange={(e) => setTone(e.target.value as (typeof tones)[number])}
            >
              {tones.map((tn) => (
                <option key={tn} value={tn}>
                  {t(`tone_${tn}`)}
                </option>
              ))}
            </select>
          </div>
          <Button
            disabled={generateMutation.isPending || goal.trim().length < 3}
            onClick={() => generateMutation.mutate()}
          >
            {generateMutation.isPending ? t("ai_running") : t("ai_run")}
          </Button>
        </CardContent>
      </Card>

      {result && (
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{result.name}</CardTitle>
            <Button size="sm" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {t("ai_save")}
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <span className="font-semibold">A · </span>
              {result.subject_a}
            </p>
            <p>
              <span className="font-semibold">B · </span>
              {result.subject_b}
            </p>
            <p className="text-muted-foreground">{result.preheader}</p>
            <pre className="whitespace-pre-wrap rounded-md border border-border bg-surface p-4 font-sans">
              {result.body}
            </pre>
            <p className="font-medium text-primary">{result.cta}</p>
            <p className="text-muted-foreground">
              {t("ai_landing")}: {result.landing_headline}
            </p>
          </CardContent>
        </Card>
      )}
    </AppShell>
  );
}
