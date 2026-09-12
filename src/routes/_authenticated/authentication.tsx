import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import {
  SPF_INCLUDES,
  addSendingDomain,
  deleteSendingDomain,
  getDomainReputation,
  getSendingDomains,
  updateDomainPolicy,
  verifyAllSendingDomains,
  verifySendingDomain,
} from "@/lib/domains.functions";

const PROVIDERS = [
  { value: "brevo", label: "Brevo" },
  { value: "resend", label: "Resend / Amazon SES" },
  { value: "sendgrid", label: "SendGrid" },
  { value: "mailgun", label: "Mailgun" },
  { value: "mailjet", label: "Mailjet" },
  { value: "google", label: "Google Workspace" },
  { value: "microsoft", label: "Microsoft 365" },
  { value: "smtp", label: "SMTP / autre" },
] as const;
type ProviderKey = (typeof PROVIDERS)[number]["value"];

export const Route = createFileRoute("/_authenticated/authentication")({
  head: () => ({
    meta: [
      { title: "SPF, DKIM, DMARC et réputation — Inboxly" },
      {
        name: "description",
        content:
          "Générez vos enregistrements SPF, DKIM et DMARC, copiez-les chez votre hébergeur DNS et suivez la réputation de vos domaines d'envoi avec une vérification automatique.",
      },
      { property: "og:title", content: "SPF, DKIM, DMARC et réputation — Inboxly" },
      {
        property: "og:description",
        content: "Authentification du domaine d'envoi et suivi de réputation en un clic.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthenticationPage,
});

function RecordRow({ type, host, value }: { type: string; host: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">
          {type} · {host}
        </span>
        <button
          className="rounded border border-border bg-card px-2 py-0.5"
          onClick={() => {
            void navigator.clipboard.writeText(value);
            toast.success("Copié");
          }}
        >
          Copier
        </button>
      </div>
      <p className="mt-1 break-all text-muted-foreground">{value}</p>
    </div>
  );
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const max = 100;
  const step = 100 / (points.length - 1);
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${(i * step).toFixed(1)} ${(30 - (p / max) * 28).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" className="h-8 w-28" preserveAspectRatio="none">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" className="text-primary" />
    </svg>
  );
}

function AuthenticationPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();

  const fetchDomains = useServerFn(getSendingDomains);
  const fetchReputation = useServerFn(getDomainReputation);
  const add = useServerFn(addSendingDomain);
  const verify = useServerFn(verifySendingDomain);
  const verifyAll = useServerFn(verifyAllSendingDomains);
  const savePolicy = useServerFn(updateDomainPolicy);
  const remove = useServerFn(deleteSendingDomain);

  const [domain, setDomain] = useState("");
  const [provider, setProvider] = useState<ProviderKey>("brevo");
  const [policies, setPolicies] = useState<Record<string, { policy: string; spfMode: string; include: string }>>({});

  const { data } = useQuery({ queryKey: ["sending-domains"], queryFn: () => fetchDomains() });
  const { data: reputation } = useQuery({ queryKey: ["domain-reputation"], queryFn: () => fetchReputation() });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["sending-domains"] });
    queryClient.invalidateQueries({ queryKey: ["domain-reputation"] });
  };
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");

  const addMutation = useMutation({
    mutationFn: () => add({ data: { domain: domain.trim(), provider } }),
    onSuccess: (r) => {
      setDomain("");
      toast.success(
        fr
          ? `${r.domain} ajouté — DNS vérifié en direct : ${r.result.score}/100`
          : `${r.domain} added — live DNS check: ${r.result.score}/100`,
      );
      invalidate();
    },
    onError,
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => verify({ data: { id } }),
    onSuccess: (r) => {
      toast.success(`${r.domain} — ${r.score}/100`);
      invalidate();
    },
    onError,
  });

  const verifyAllMutation = useMutation({
    mutationFn: () => verifyAll(),
    onSuccess: (r) => {
      toast.success(
        fr ? `${r.count} domaine(s) vérifié(s) automatiquement.` : `${r.count} domain(s) checked automatically.`,
      );
      invalidate();
    },
    onError,
  });

  const policyMutation = useMutation({
    mutationFn: (vars: {
      id: string;
      policy: "none" | "quarantine" | "reject";
      spfMode: "softfail" | "fail";
      spfInclude?: string;
    }) =>
      savePolicy({ data: vars }),
    onSuccess: () => {
      toast.success(fr ? "Enregistrements régénérés." : "Records regenerated.");
      invalidate();
    },
    onError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: invalidate,
    onError,
  });

  const domains = data?.domains ?? [];
  const repDomains = reputation?.domains ?? [];
  const globalScore =
    domains.length > 0 ? Math.round(domains.reduce((sum, d) => sum + d.score, 0) / domains.length) : 0;

  return (
    <AppShell>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>{fr ? "Authentification & réputation" : "Authentication & reputation"}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {fr
                  ? "Générez SPF, DKIM et DMARC pour chaque domaine d'envoi, copiez les enregistrements chez votre hébergeur DNS, puis lancez la vérification automatique."
                  : "Generate SPF, DKIM and DMARC for each sending domain, copy the records at your DNS host, then run the automatic check."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
                {fr ? "Score global" : "Global score"} {globalScore}/100
              </Badge>
              <Button
                disabled={verifyAllMutation.isPending || domains.length === 0}
                onClick={() => verifyAllMutation.mutate()}
              >
                {verifyAllMutation.isPending
                  ? fr
                    ? "Vérification…"
                    : "Checking…"
                  : fr
                    ? "Vérifier automatiquement"
                    : "Check automatically"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row">
          <Input placeholder="exemple.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
          <select
            className="rounded-md border border-border bg-card px-2 py-2 text-sm"
            value={provider}
            onChange={(e) => setProvider(e.target.value as ProviderKey)}
            aria-label={fr ? "Service d'envoi" : "Sending service"}
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
                {SPF_INCLUDES[p.value] ? ` — include:${SPF_INCLUDES[p.value]}` : ""}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            disabled={addMutation.isPending || domain.trim().length < 3}
            onClick={() => addMutation.mutate()}
          >
            {fr ? "Ajouter le domaine" : "Add domain"}
          </Button>
        </CardContent>
      </Card>

      {domains.length === 0 && (
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {fr
              ? "Aucun domaine d'envoi. Ajoutez-en un pour générer vos enregistrements."
              : "No sending domain yet. Add one to generate your records."}
          </CardContent>
        </Card>
      )}

      {domains.map((d) => {
        const current = policies[d.id] ?? {
          policy: d.dmarc_value.match(/p=(none|quarantine|reject)/i)?.[1]?.toLowerCase() ?? "quarantine",
          spfMode: d.spf_value.includes("-all") ? "fail" : "softfail",
          include: d.spf_include ?? "",
        };
        return (
          <Card key={d.id} style={{ boxShadow: "var(--shadow-card)" }}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{d.domain}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {d.from_email}
                    {d.verified_at
                      ? ` · ${fr ? "vérifié le" : "checked"} ${new Date(d.verified_at).toLocaleString(locale)}`
                      : ` · ${fr ? "jamais vérifié" : "never checked"}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{d.score}/100</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={verifyMutation.isPending}
                    onClick={() => verifyMutation.mutate(d.id)}
                  >
                    {fr ? "Vérifier" : "Check"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(d.id)}>
                    ✕
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                {(
                  [
                    ["MX", d.mx],
                    ["SPF", d.spf],
                    ["DKIM", d.dkim],
                    ["DMARC", d.dmarc],
                  ] as const
                ).map(([lbl, ok]) => (
                  <span
                    key={lbl}
                    className={`rounded-full border px-2 py-0.5 ${
                      ok
                        ? "border-success/30 bg-success/10 text-success"
                        : "border-destructive/30 bg-destructive/10 text-destructive"
                    }`}
                  >
                    {lbl} {ok ? "✓" : "✕"}
                  </span>
                ))}
                <span
                  className={`rounded-full border px-2 py-0.5 ${
                    d.blacklisted_count > 0
                      ? "border-destructive/30 bg-destructive/10 text-destructive"
                      : "border-success/30 bg-success/10 text-success"
                  }`}
                >
                  {fr ? "Blocklists" : "Blocklists"} {d.blacklisted_count > 0 ? `${d.blacklisted_count} ✕` : "✓"}
                </span>
              </div>

              <div className="grid gap-2 rounded-lg border border-border bg-surface p-3 text-xs sm:grid-cols-2">
                <p>
                  <span className="text-muted-foreground">{fr ? "Serveurs MX trouvés" : "MX hosts found"} : </span>
                  {((d.mx_hosts ?? []) as string[]).join(", ") || (fr ? "aucun" : "none")}
                </p>
                <p>
                  <span className="text-muted-foreground">{fr ? "IP résolues" : "Resolved IPs"} : </span>
                  {((d.resolved_ips ?? []) as string[]).join(", ") || (fr ? "aucune" : "none")}
                </p>
                <p>
                  <span className="text-muted-foreground">
                    {fr ? "include SPF publié" : "SPF include published"} :{" "}
                  </span>
                  {d.spf_include
                    ? d.spf_include_found
                      ? `include:${d.spf_include} ✓`
                      : `include:${d.spf_include} ${fr ? "absent" : "missing"} ✕`
                    : fr
                      ? "non défini"
                      : "not set"}
                </p>
                <p>
                  <span className="text-muted-foreground">{fr ? "Requêtes SPF" : "SPF lookups"} : </span>
                  {d.spf_lookups}/10 {d.spf_lookups > 10 ? "✕" : "✓"}
                </p>
                <p>
                  <span className="text-muted-foreground">{fr ? "Clé DKIM publiée" : "Published DKIM key"} : </span>
                  {d.dkim_key_bits > 0 ? `${d.dkim_key_bits} bits` : fr ? "introuvable" : "not found"}
                </p>
                <p>
                  <span className="text-muted-foreground">{fr ? "Taux de rebond réel" : "Real bounce rate"} : </span>
                  {Number(d.bounce_rate).toFixed(2)}% · {fr ? "plaintes" : "complaints"}{" "}
                  {Number(d.complaint_rate).toFixed(2)}%
                </p>
                {((d.blacklists ?? []) as string[]).length > 0 && (
                  <p className="sm:col-span-2 text-destructive">
                    {fr ? "Listé sur" : "Listed on"} : {((d.blacklists ?? []) as string[]).join(", ")}
                  </p>
                )}
                {d.last_error && (
                  <p className="sm:col-span-2 text-destructive">
                    {fr
                      ? "Aucun enregistrement DNS trouvé pour ce domaine — vérifiez qu'il existe et que les enregistrements sont publiés."
                      : "No DNS records found for this domain — check it exists and the records are published."}
                  </p>
                )}
              </div>


              <div className="grid gap-2">
                <RecordRow type="TXT" host={d.domain} value={d.spf_value} />
                <RecordRow
                  type="TXT"
                  host={`${d.dkim_selector}._domainkey.${d.domain}`}
                  value={`v=DKIM1; k=rsa; p=${d.dkim_public_key ?? ""}`}
                />
                <RecordRow type="TXT" host={`_dmarc.${d.domain}`} value={d.dmarc_value} />
                {d.tracking_cname && <RecordRow type="CNAME" host={`track.${d.domain}`} value={d.tracking_cname} />}
              </div>

              <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3">
                <label className="flex flex-col gap-1 text-xs">
                  {fr ? "Politique DMARC" : "DMARC policy"}
                  <select
                    className="rounded-md border border-border bg-card px-2 py-1.5 text-sm"
                    value={current.policy}
                    onChange={(e) =>
                      setPolicies((p) => ({ ...p, [d.id]: { ...current, policy: e.target.value } }))
                    }
                  >
                    <option value="none">p=none ({fr ? "observation" : "monitor"})</option>
                    <option value="quarantine">p=quarantine</option>
                    <option value="reject">p=reject ({fr ? "strict" : "strict"})</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  {fr ? "Rigueur SPF" : "SPF strictness"}
                  <select
                    className="rounded-md border border-border bg-card px-2 py-1.5 text-sm"
                    value={current.spfMode}
                    onChange={(e) =>
                      setPolicies((p) => ({ ...p, [d.id]: { ...current, spfMode: e.target.value } }))
                    }
                  >
                    <option value="softfail">~all (softfail)</option>
                    <option value="fail">-all (fail)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  {fr ? "include SPF du service d'envoi" : "Sending service SPF include"}
                  <Input
                    className="h-9 w-56 text-sm"
                    placeholder="spf.brevo.com"
                    value={current.include}
                    onChange={(e) =>
                      setPolicies((p) => ({ ...p, [d.id]: { ...current, include: e.target.value } }))
                    }
                  />
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={policyMutation.isPending}
                  onClick={() =>
                    policyMutation.mutate({
                      id: d.id,
                      policy: current.policy as "none" | "quarantine" | "reject",
                      spfMode: current.spfMode as "softfail" | "fail",
                      spfInclude: current.include,
                    })
                  }
                >
                  {fr ? "Régénérer les enregistrements" : "Regenerate records"}
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Suivi de réputation" : "Reputation tracking"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Évolution du score d'authentification de chaque domaine à chaque vérification."
              : "How each domain's authentication score evolves at every check."}
          </p>
        </CardHeader>
        <CardContent>
          {repDomains.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {fr ? "Lancez une vérification pour démarrer le suivi." : "Run a check to start tracking."}
            </p>
          ) : (
            <div className="space-y-3">
              {repDomains.map((r) => (
                <div
                  key={r.domain}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4"
                >
                  <div>
                    <p className="font-medium">{r.domain}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.checks} {fr ? "vérifications" : "checks"} · {new Date(r.checkedAt).toLocaleString(locale)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {fr ? "Authentification" : "Authentication"} {r.authScore}/60 ·{" "}
                      {r.blacklisted > 0
                        ? `${fr ? "listé sur" : "listed on"} ${r.blacklists.join(", ")}`
                        : fr
                          ? "aucune blocklist"
                          : "no blocklist"}{" "}
                      · {fr ? "rebonds" : "bounces"} {r.bounceRate.toFixed(2)}% · {fr ? "plaintes" : "complaints"}{" "}
                      {r.complaintRate.toFixed(2)}%
                    </p>
                  </div>
                  <Sparkline points={r.points} />
                  <div className="text-right">
                    <p className="text-sm font-semibold">{r.score}/100</p>
                    <p
                      className={`text-xs ${
                        r.trend > 0 ? "text-success" : r.trend < 0 ? "text-destructive" : "text-muted-foreground"
                      }`}
                    >
                      {r.trend > 0 ? "+" : ""}
                      {r.trend}
                    </p>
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
