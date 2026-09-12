import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { getWorkspace } from "@/lib/verify.functions";
import { getCampaigns } from "@/lib/campaigns.functions";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics emailing — Inboxly" },
      {
        name: "description",
        content:
          "Suivez la qualité de vos bases, les destinataires touchés, les ouvertures, clics, bounces et désabonnements de vos campagnes.",
      },
      { property: "og:title", content: "Analytics emailing — Inboxly" },
      { property: "og:description", content: "Tableau de bord analytique des campagnes et de la qualité des bases." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Analytics,
});

function Bar({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground">
          {value} · {pct}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Analytics() {
  const { t } = useI18n();
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchCampaigns = useServerFn(getCampaigns);

  const { data: workspace } = useQuery({ queryKey: ["workspace"], queryFn: () => fetchWorkspace() });
  const { data: campaignData } = useQuery({ queryKey: ["campaigns"], queryFn: () => fetchCampaigns() });

  const stats = workspace?.stats ?? { total: 0, valid: 0, risky: 0, invalid: 0 };
  const campaigns = campaignData?.campaigns ?? [];

  const totals = campaigns.reduce(
    (acc, c) => ({
      recipients: acc.recipients + c.recipients_count,
      opens: acc.opens + c.opens,
      clicks: acc.clicks + c.clicks,
      bounces: acc.bounces + c.bounces,
      unsubscribes: acc.unsubscribes + c.unsubscribes,
    }),
    { recipients: 0, opens: 0, clicks: 0, bounces: 0, unsubscribes: 0 },
  );

  return (
    <AppShell>
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: t("an_campaigns"), value: campaigns.length },
          { label: t("camp_recipients"), value: totals.recipients },
          { label: t("stat_total"), value: stats.total },
          { label: t("stat_valid"), value: stats.valid },
        ].map((s) => (
          <Card key={s.label} style={{ boxShadow: "var(--shadow-card)" }}>
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">{s.label}</p>
              <p className="mt-1 text-3xl font-semibold tracking-tight">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>{t("an_quality")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Bar label={t("stat_valid")} value={stats.valid} total={stats.total} />
            <Bar label={t("stat_risky")} value={stats.risky} total={stats.total} />
            <Bar label={t("stat_invalid")} value={stats.invalid} total={stats.total} />
          </CardContent>
        </Card>

        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>{t("an_engagement")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Bar label={t("camp_opens")} value={totals.opens} total={totals.recipients} />
            <Bar label={t("camp_clicks")} value={totals.clicks} total={totals.recipients} />
            <Bar label={t("an_bounces")} value={totals.bounces} total={totals.recipients} />
            <Bar label={t("an_unsub")} value={totals.unsubscribes} total={totals.recipients} />
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
