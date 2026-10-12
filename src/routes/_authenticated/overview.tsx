import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { getOverview } from "@/lib/overview.functions";

export const Route = createFileRoute("/_authenticated/overview")({
  head: () => ({
    meta: [
      { title: "Liame — Vue d'ensemble de l'activité" },
      { name: "description", content: "Vue d'ensemble de vos contacts, campagnes, envois et CRM." },
      { property: "og:title", content: "Liame — Vue d'ensemble de l'activité" },
      { property: "og:description", content: "Vue d'ensemble de vos contacts, campagnes, envois et CRM." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OverviewPage,
});

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string | undefined }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function OverviewPage() {
  const { t, locale } = useI18n();
  const fr = locale === "fr";
  const fetchOverview = useServerFn(getOverview);
  const { data } = useQuery({ queryKey: ["overview"], queryFn: () => fetchOverview() });

  const contacts = data?.contacts;
  const emails = data?.emails;
  const campaigns = data?.campaigns;
  const crm = data?.crm;

  const fmt = (n: number) => new Intl.NumberFormat(fr ? "fr-FR" : "en-US").format(n);

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{fr ? "Tableau de bord" : "Dashboard"}</h1>
          <p className="text-sm text-muted-foreground">
            {fr ? "Vue d'ensemble de toute votre activité." : "Overview of your entire activity."}
          </p>
        </div>
        <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
          {t("dash_unlimited")}
        </Badge>
      </div>

      {/* Contacts & vérification */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {fr ? "Contacts & vérification" : "Contacts & verification"}
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={fr ? "Contacts vérifiés" : "Verified contacts"} value={fmt(contacts?.total ?? 0)} hint={`${data?.lists ?? 0} ${fr ? "listes" : "lists"}`} />
          <Stat label={fr ? "Valides" : "Valid"} value={fmt(contacts?.valid ?? 0)} hint={contacts?.total ? `${Math.round(((contacts?.valid ?? 0) / contacts.total) * 100)}%` : undefined} />
          <Stat label={fr ? "Risqués" : "Risky"} value={fmt(contacts?.risky ?? 0)} />
          <Stat label={fr ? "Invalides / inconnus" : "Invalid / unknown"} value={fmt((contacts?.invalid ?? 0) + (contacts?.unknown ?? 0))} />
        </div>
      </section>

      {/* Campagnes & envois */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {fr ? "Campagnes & envois" : "Campaigns & sending"}
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={fr ? "Campagnes" : "Campaigns"} value={fmt(campaigns?.total ?? 0)} hint={`${campaigns?.draft ?? 0} ${fr ? "brouillons" : "drafts"} · ${campaigns?.scheduled ?? 0} ${fr ? "planifiées" : "scheduled"}`} />
          <Stat label={fr ? "Emails en file" : "Queued emails"} value={fmt(emails?.queued ?? 0)} />
          <Stat label={fr ? "Emails envoyés" : "Emails sent"} value={fmt(emails?.sent ?? 0)} />
          <Stat label={fr ? "Taux d'ouverture" : "Open rate"} value={`${emails?.openRate ?? 0}%`} hint={`${fr ? "clics" : "clicks"}: ${emails?.clickRate ?? 0}%`} />
        </div>
        {(data?.nextSendDays ?? []).length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">{fr ? "Prochains envois planifiés" : "Upcoming scheduled sends"}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2 text-xs">
              {data!.nextSendDays.map((d) => (
                <span key={d.day} className="rounded-md bg-surface px-2 py-1">
                  {d.day} · {fmt(d.count)}
                </span>
              ))}
            </CardContent>
          </Card>
        )}
      </section>

      {/* CRM */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">CRM</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={fr ? "Contacts au CRM" : "CRM contacts"} value={fmt(contacts?.inCrm ?? 0)} />
          <Stat label={fr ? "Entreprises" : "Companies"} value={fmt(crm?.companies ?? 0)} />
          <Stat label={fr ? "Deals ouverts" : "Open deals"} value={fmt(crm?.openDeals ?? 0)} hint={`${crm?.deals ?? 0} ${fr ? "au total" : "total"}`} />
          <Stat label={fr ? "Valeur pipeline" : "Pipeline value"} value={fmt(crm?.pipelineValue ?? 0)} />
        </div>
      </section>

      {/* Ressources */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {fr ? "Ressources" : "Resources"}
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={fr ? "Séquences" : "Sequences"} value={fmt(data?.sequences ?? 0)} />
          <Stat label={fr ? "Modèles d'emails" : "Email templates"} value={fmt(data?.templates ?? 0)} />
          <Stat label={fr ? "Domaines d'envoi" : "Sending domains"} value={fmt(data?.domains ?? 0)} />
          <Stat label={fr ? "Campagnes envoyées" : "Sent campaigns"} value={fmt(campaigns?.sent ?? 0)} />
        </div>
      </section>

      {/* Campagnes récentes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{fr ? "Campagnes récentes" : "Recent campaigns"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.recentCampaigns ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">
              {fr ? "Aucune campagne pour le moment." : "No campaigns yet."}{" "}
              <Link to="/campaigns" className="text-primary underline">
                {fr ? "Créer une campagne" : "Create a campaign"}
              </Link>
            </p>
          )}
          {(data?.recentCampaigns ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <Link to="/campaign/$id" params={{ id: c.id }} className="font-medium text-primary hover:underline">
                {c.name}
              </Link>
              <Badge variant="outline">{c.status}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </AppShell>
  );
}
