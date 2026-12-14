import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { getContactTracking, getContactHistory, resendUnopened } from "@/lib/tracking.functions";

export const Route = createFileRoute("/_authenticated/contacts-tracking")({
  head: () => ({
    meta: [
      { title: "Suivi par contact — Inboxly" },
      {
        name: "description",
        content:
          "Suivi par adresse email : ouvertures, clics, dernier lien cliqué et historique complet des campagnes reçues par chaque contact.",
      },
      { property: "og:title", content: "Suivi par contact — Inboxly" },
      { property: "og:description", content: "Ouvertures, clics et historique par adresse email, liés aux statistiques d'envois." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ContactsTracking,
});

type SortKey = "email" | "sends" | "opens" | "clicks" | "last_activity" | "engagement";

function formatDate(value: string | null, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString(locale === "fr" ? "fr-FR" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function ContactsTracking() {
  const { t, locale } = useI18n();
  const fetchTracking = useServerFn(getContactTracking);
  const fetchHistory = useServerFn(getContactHistory);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("last_activity");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["contacts-tracking", search, sort, direction],
    queryFn: () =>
      fetchTracking({ data: { sort, direction, ...(search ? { search } : {}) } }),
  });

  const historyQuery = useQuery({
    queryKey: ["contact-history", selectedEmail],
    queryFn: () => fetchHistory({ data: { email: selectedEmail! } }),
    enabled: Boolean(selectedEmail),
  });

  const toggleSort = (key: SortKey) => {
    if (sort === key) setDirection((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSort(key);
      setDirection("desc");
    }
  };

  const contacts = data?.contacts ?? [];
  const totals = data?.totals;

  const queryClient = useQueryClient();
  const runResend = useServerFn(resendUnopened);
  const resendMutation = useMutation({
    mutationFn: (email?: string) => runResend({ data: email ? { email } : {} }),
    onSuccess: (result) => {
      if (!result.queued) toast.info(t("ctrack_resend_none"));
      else toast.success(`${result.sent} ${t("ctrack_resend_done")}`);
      queryClient.invalidateQueries({ queryKey: ["contacts-tracking"] });
      queryClient.invalidateQueries({ queryKey: ["contact-history"] });
      queryClient.invalidateQueries({ queryKey: ["sends"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rate = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : "—");

  return (
    <AppShell>
      <div className="gap-3 sm:flex sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("ctrack_title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("ctrack_sub")}</p>
        </div>
        <Button
          className="mt-3 sm:mt-0"
          disabled={resendMutation.isPending}
          onClick={() => resendMutation.mutate(undefined)}
        >
          {resendMutation.isPending ? t("ctrack_resend_running") : t("ctrack_resend")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: t("ctrack_contacts"), value: totals?.contacts ?? 0 },
          { label: t("ctrack_engaged"), value: totals?.engaged ?? 0 },
          { label: t("camp_opens"), value: totals?.opens ?? 0 },
          { label: t("camp_clicks"), value: totals?.clicks ?? 0 },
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
        <CardHeader className="gap-3 sm:flex sm:items-center sm:justify-between">
          <CardTitle>{t("ctrack_list")}</CardTitle>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("ctrack_search")}
            aria-label={t("ctrack_search")}
            className="sm:max-w-xs"
          />
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("email")} className="font-medium">
                      {t("ctrack_email")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("sends")} className="font-medium">
                      {t("ctrack_sends")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("opens")} className="font-medium">
                      {t("camp_opens")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("clicks")} className="font-medium">
                      {t("camp_clicks")}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("engagement")} className="font-medium">
                      {locale === "fr" ? "Engagement" : "Engagement"}
                    </button>
                  </TableHead>
                  <TableHead>{t("ctrack_open_rate")}</TableHead>
                  <TableHead>{t("ctrack_click_rate")}</TableHead>
                  <TableHead>
                    <button type="button" onClick={() => toggleSort("last_activity")} className="font-medium">
                      {t("ctrack_last_activity")}
                    </button>
                  </TableHead>
                  <TableHead>{t("ctrack_last_link")}</TableHead>
                  <TableHead className="text-right">{t("ctrack_history")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((contact) => (
                  <TableRow key={contact.email}>
                    <TableCell className="font-medium">{contact.email}</TableCell>
                    <TableCell className="text-muted-foreground">{contact.sends}</TableCell>
                    <TableCell>
                      {contact.opens > 0 ? (
                        <Badge variant="outline" className="border-primary/40 bg-accent text-accent-foreground">
                          {contact.opened}/{contact.sends} · {contact.opens}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {contact.clicks > 0 ? (
                        <Badge variant="outline" className="border-primary/50 bg-primary/10 text-primary">
                          {contact.clicked}/{contact.sends} · {contact.clicks}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          contact.engagement >= 60
                            ? "border-success/30 bg-success/12 text-success"
                            : contact.engagement >= 30
                              ? "border-warning/40 bg-warning/15 text-warning-foreground"
                              : "text-muted-foreground"
                        }
                        title={locale === "fr" ? "Ouvertures 40 % · clics 40 % · récence 20 %" : "Opens 40% · clicks 40% · recency 20%"}
                      >
                        {contact.engagement}/100
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{rate(contact.opened, contact.sends)}</TableCell>
                    <TableCell className="text-muted-foreground">{rate(contact.clicked, contact.sends)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(contact.last_activity, locale)}
                    </TableCell>
                    <TableCell className="max-w-55 truncate text-muted-foreground">
                      {contact.last_click_url ? (
                        <div className="space-y-1">
                          <a
                            href={contact.last_click_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-primary hover:underline"
                          >
                            {contact.last_click_url}
                          </a>
                          <Link to="/link-clicks" search={{ url: contact.last_click_url }} className="text-xs font-medium text-primary hover:underline">
                            {locale === "fr" ? "Voir les contacts ayant cliqué" : "View contacts who clicked"}
                          </Link>
                        </div>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="space-x-2 text-right whitespace-nowrap">
                      <Button variant="outline" size="sm" onClick={() => setSelectedEmail(contact.email)}>
                        {t("ctrack_view_history")}
                      </Button>
                      {contact.opened < contact.sends && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={resendMutation.isPending}
                          onClick={() => resendMutation.mutate(contact.email)}
                        >
                          {t("ctrack_resend_one")}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {contacts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                      {isLoading ? t("sends_loading") : t("ctrack_empty")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedEmail)} onOpenChange={(open) => !open && setSelectedEmail(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {t("ctrack_history_for")} {selectedEmail}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("sends_campaign")}</TableHead>
                  <TableHead>{t("sends_sent_at")}</TableHead>
                  <TableHead>{t("st_opened")}</TableHead>
                  <TableHead>{t("st_clicked")}</TableHead>
                  <TableHead className="text-right">{t("col_status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(historyQuery.data?.history ?? []).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      {item.campaign_id ? (
                      <Link
                        to="/campaign/$id"
                        params={{ id: item.campaign_id }}
                        className="font-medium text-primary hover:underline"
                      >
                        {item.campaigns?.name ?? "—"}
                      </Link>
                      ) : (
                        <span className="font-medium">{item.campaigns?.name ?? "—"} <span className="text-xs text-muted-foreground">· {item.campaigns?.subject}</span></span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(item.sent_at, locale)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {item.opened_at
                        ? `${formatDate(item.opened_at, locale)} (${item.opens_count ?? 1}×)`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {item.clicked_at
                        ? `${formatDate(item.clicked_at, locale)} (${item.clicks_count ?? 1}×)`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline">{t(`st_${item.status}`)}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {(historyQuery.data?.history ?? []).length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      {historyQuery.isLoading ? t("sends_loading") : t("ctrack_history_empty")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
