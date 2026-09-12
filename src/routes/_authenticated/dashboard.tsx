import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getWorkspace, verifyEmails } from "@/lib/verify.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useI18n, reasonKey } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Vérificateur d'emails — Inboxly" },
      {
        name: "description",
        content:
          "Vérifiez vos adresses email en masse, suivez le score de qualité 0-100 de chaque contact et vos crédits.",
      },
      { property: "og:title", content: "Vérificateur d'emails — Inboxly" },
      {
        property: "og:description",
        content: "Tableau de bord de vérification d'emails et de qualité de base de contacts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function statusVariant(status: string) {
  if (status === "valid") return "bg-success/12 text-success border-success/30";
  if (status === "risky") return "bg-warning/15 text-warning-foreground border-warning/40";
  if (status === "invalid") return "bg-destructive/10 text-destructive border-destructive/30";
  return "bg-muted text-muted-foreground border-border";
}

function Dashboard() {
  const { t, locale, setLocale } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const runVerify = useServerFn(verifyEmails);
  const [emails, setEmails] = useState("");
  const [listName, setListName] = useState("");

  const { data } = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace(),
  });

  const mutation = useMutation({
    mutationFn: (payload: { emails: string; listName?: string }) => runVerify({ data: payload }),
    onSuccess: (result) => {
      setEmails("");
      setListName("");
      toast.success(
        locale === "fr"
          ? `${result.verified} adresse(s) vérifiée(s)`
          : `${result.verified} address(es) verified`,
      );
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Error";
      toast.error(message.includes("insufficient_credits") ? t("no_credits") : message);
    },
  });

  const contacts = data?.contacts ?? [];
  const stats = data?.stats ?? { total: 0, valid: 0, risky: 0, invalid: 0 };

  const exportCsv = () => {
    const rows = [
      ["email", "status", "score", "reason", "verified_at"],
      ...contacts.map((c) => [c.email, c.status, String(c.score), c.reason ?? "", c.verified_at ?? ""]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "inboxly-verification.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/auth" });
  };

  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <span className="text-lg font-semibold tracking-tight">{t("brand")}</span>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
              {t("dash_credits")}: {data?.profile?.credits ?? "—"}
            </Badge>
            <button
              onClick={() => setLocale(locale === "fr" ? "en" : "fr")}
              className="rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground"
            >
              {locale === "fr" ? "EN" : "FR"}
            </button>
            <Button variant="ghost" size="sm" onClick={signOut}>
              {t("signout")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            { label: t("stat_total"), value: stats.total },
            { label: t("stat_valid"), value: stats.valid },
            { label: t("stat_risky"), value: stats.risky },
            { label: t("stat_invalid"), value: stats.invalid },
          ].map((s) => (
            <Card key={s.label} style={{ boxShadow: "var(--shadow-card)" }}>
              <CardContent className="pt-6">
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>{t("dash_title")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("dash_sub")}</p>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={7}
              value={emails}
              maxLength={60000}
              placeholder={"jean@exemple.com\nmarie@exemple.fr"}
              onChange={(e) => setEmails(e.target.value)}
            />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                value={listName}
                maxLength={80}
                placeholder={t("dash_list_name")}
                onChange={(e) => setListName(e.target.value)}
              />
              <Button
                disabled={mutation.isPending || emails.trim().length === 0}
                onClick={() =>
                  mutation.mutate({
                    emails,
                    ...(listName.trim() ? { listName: listName.trim() } : {}),
                  })
                }
              >
                {mutation.isPending ? t("dash_running") : t("dash_run")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("dash_results")}</CardTitle>
            {contacts.length > 0 && (
              <Button variant="outline" size="sm" onClick={exportCsv}>
                {t("dash_export")}
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {contacts.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("dash_empty")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">{t("col_email")}</th>
                      <th className="py-2 pr-4 font-medium">{t("col_status")}</th>
                      <th className="py-2 pr-4 font-medium">{t("col_score")}</th>
                      <th className="py-2 pr-4 font-medium">{t("col_reason")}</th>
                      <th className="py-2 font-medium">{t("col_date")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.map((c) => (
                      <tr key={c.id} className="border-b border-border/60">
                        <td className="py-2 pr-4 font-medium">{c.email}</td>
                        <td className="py-2 pr-4">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusVariant(c.status)}`}>
                            {t(`st_${c.status}`)}
                          </span>
                        </td>
                        <td className="py-2 pr-4">{c.score}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{t(reasonKey(c.reason))}</td>
                        <td className="py-2 text-muted-foreground">
                          {c.verified_at ? new Date(c.verified_at).toLocaleString(locale) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
