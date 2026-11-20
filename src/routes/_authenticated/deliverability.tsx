import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { checkDomain, getDomainChecks } from "@/lib/deliverability.functions";
import { SendingDomains } from "@/components/email/SendingDomains";
import { BounceReport } from "@/components/BounceReport";
import { WarmupCard } from "@/components/WarmupCard";
import { SpamCheckerCard } from "@/components/SpamCheckerCard";

export const Route = createFileRoute("/_authenticated/deliverability")({
  head: () => ({
    meta: [
      { title: "Délivrabilité SPF, DKIM, DMARC — Inboxly" },
      {
        name: "description",
        content:
          "Analysez votre domaine d'envoi : enregistrements MX, SPF, DKIM et DMARC, avec un score de délivrabilité sur 100.",
      },
      { property: "og:title", content: "Délivrabilité SPF, DKIM, DMARC — Inboxly" },
      { property: "og:description", content: "Audit technique du domaine d'envoi et score de délivrabilité." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Deliverability,
});

function Deliverability() {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const fetchChecks = useServerFn(getDomainChecks);
  const run = useServerFn(checkDomain);
  const [domain, setDomain] = useState("");

  const { data } = useQuery({ queryKey: ["domain-checks"], queryFn: () => fetchChecks() });

  const mutation = useMutation({
    mutationFn: () => run({ data: { domain: domain.trim() } }),
    onSuccess: (result) => {
      setDomain("");
      toast.success(`${result.domain} — ${result.score}/100`);
      queryClient.invalidateQueries({ queryKey: ["domain-checks"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Error"),
  });

  const checks = data?.checks ?? [];

  return (
    <AppShell>
      <SendingDomains />

      <WarmupCard />

      <SpamCheckerCard />

      <BounceReport />

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("del_title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("del_sub")}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row">
          <Input placeholder="exemple.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
          <Button disabled={mutation.isPending || domain.trim().length < 3} onClick={() => mutation.mutate()}>
            {mutation.isPending ? t("del_running") : t("del_run")}
          </Button>
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{t("del_history")}</CardTitle>
        </CardHeader>
        <CardContent>
          {checks.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("del_empty")}</p>
          ) : (
            <div className="space-y-3">
              {checks.map((c) => (
                <div key={c.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{c.domain}</p>
                    <span className="text-sm font-semibold">{c.score}/100</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    {(
                      [
                        ["MX", c.mx],
                        ["SPF", c.spf],
                        ["DKIM", c.dkim],
                        ["DMARC", c.dmarc],
                      ] as const
                    ).map(([label, ok]) => (
                      <span
                        key={label}
                        className={`rounded-full border px-2 py-0.5 ${
                          ok
                            ? "border-success/30 bg-success/10 text-success"
                            : "border-destructive/30 bg-destructive/10 text-destructive"
                        }`}
                      >
                        {label} {ok ? "✓" : "✕"}
                      </span>
                    ))}
                    {c.dmarc_policy && (
                      <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                        p={c.dmarc_policy}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {new Date(c.checked_at).toLocaleString(locale)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
