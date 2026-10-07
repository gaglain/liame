import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { getSendingCalendar } from "@/lib/calendar.functions";
import { getOrfeoTourDates } from "@/lib/orfeo.functions";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({
    meta: [
      { title: "Calendrier d'envoi : planning par jour et par heure — Inboxly" },
      {
        name: "description",
        content:
          "Visualisez le planning réel de vos envois d'emails jour par jour et heure par heure, avec les campagnes à venir et les ouvertures et clics associés.",
      },
      { property: "og:title", content: "Calendrier d'envoi — Inboxly" },
      {
        property: "og:description",
        content: "Planning par jour et par heure, campagnes à venir et statistiques réelles d'ouvertures et de clics.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CalendarPage,
});

const WINDOWS = [7, 14, 28, 62];

function CalendarPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchCalendar = useServerFn(getSendingCalendar);

  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today);
  const [days, setDays] = useState(28);
  const [campaignId, setCampaignId] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["sending-calendar", from, days, campaignId],
    queryFn: () => fetchCalendar({ data: { from, days, ...(campaignId ? { campaignId } : {}) } }),
  });

  const fetchTour = useServerFn(getOrfeoTourDates);
  const { data: tour } = useQuery({
    queryKey: ["orfeo-tour", from, days],
    queryFn: () => fetchTour({ data: { from, days } }),
  });
  const tourEvents = tour?.events ?? [];

  const dayList = data?.days ?? [];
  const max = Math.max(1, ...dayList.map((d) => d.total));
  const selectedDay = useMemo(() => dayList.find((d) => d.date === selected) ?? null, [dayList, selected]);

  const dateFmt = new Intl.DateTimeFormat(fr ? "fr-FR" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

  // Pad the grid so weeks line up on Monday.
  const leading = dayList.length > 0 ? (new Date(`${dayList[0]!.date}T00:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const weekdays = fr
    ? ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const shift = (delta: number) => {
    const next = new Date(`${from}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + delta * days);
    setFrom(next.toISOString().slice(0, 10));
    setSelected(null);
  };

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{fr ? "Calendrier d'envoi" : "Sending calendar"}</h1>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Planning réel de vos envois, jour par jour et heure par heure (UTC), avec les campagnes à venir et leurs ouvertures et clics."
            : "Real planning of your sends, day by day and hour by hour (UTC), with upcoming campaigns and their opens and clicks."}
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: fr ? "Emails planifiés" : "Planned emails", value: data?.totals.planned ?? 0 },
          { label: fr ? "En attente" : "Pending", value: data?.totals.pending ?? 0 },
          { label: fr ? "Envoyés" : "Sent", value: data?.totals.sent ?? 0 },
          { label: fr ? "Ouvertures" : "Opens", value: data?.totals.opens ?? 0 },
          { label: fr ? "Clics" : "Clicks", value: data?.totals.clicks ?? 0 },
        ].map((stat) => (
          <Card key={stat.label} style={{ boxShadow: "var(--shadow-card)" }}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="text-2xl font-semibold">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{fr ? "Planning" : "Planning"}</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => shift(-1)}>
              {fr ? "Précédent" : "Previous"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setFrom(today)}>
              {fr ? "Aujourd'hui" : "Today"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => shift(1)}>
              {fr ? "Suivant" : "Next"}
            </Button>
            <Input
              type="date"
              className="h-8 w-40"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value || today);
                setSelected(null);
              }}
            />
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {WINDOWS.map((w) => (
                <option key={w} value={w}>
                  {w} {fr ? "jours" : "days"}
                </option>
              ))}
            </select>
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
            >
              <option value="">{fr ? "Toutes les campagnes" : "All campaigns"}</option>
              {(data?.campaigns ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading && <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>}
          {!isLoading && (
            <>
              <div className="hidden grid-cols-7 gap-2 pb-2 text-xs text-muted-foreground sm:grid">
                {weekdays.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
                {Array.from({ length: leading }, (_, i) => (
                  <span key={`pad-${i}`} className="hidden sm:block" />
                ))}
                {dayList.map((day) => {
                  const isToday = day.date === today;
                  const intensity = day.total > 0 ? Math.max(0.12, day.total / max) : 0;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelected(day.date === selected ? null : day.date)}
                      className={`rounded-md border p-2 text-left text-xs transition-colors hover:border-primary ${
                        selected === day.date ? "border-primary" : isToday ? "border-primary/50" : "border-border"
                      }`}
                      style={intensity ? { background: `color-mix(in srgb, var(--primary) ${intensity * 22}%, transparent)` } : undefined}
                    >
                      <span className="block font-medium">{dateFmt.format(new Date(`${day.date}T00:00:00Z`))}</span>
                      {day.total === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <>
                          <span className="block">
                            {day.total} {fr ? "emails" : "emails"}
                          </span>
                          <span className="block text-muted-foreground">
                            {day.sent} {fr ? "envoyés" : "sent"} · {day.pending} {fr ? "en attente" : "pending"}
                          </span>
                          <span className="block text-muted-foreground">
                            {day.opens} {fr ? "ouv." : "opens"} · {day.clicks} {fr ? "clics" : "clicks"}
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {selectedDay && (
        <Card style={{ boxShadow: "var(--shadow-card)" }}>
          <CardHeader>
            <CardTitle>
              {fr ? "Détail du " : "Details for "}
              {dateFmt.format(new Date(`${selectedDay.date}T00:00:00Z`))}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-6 gap-1 sm:grid-cols-12">
              {selectedDay.hours.map((count, hour) => (
                <div key={hour} className="rounded border border-border p-1 text-center text-[11px]">
                  <span className="block text-muted-foreground">{String(hour).padStart(2, "0")}h</span>
                  <span className={count > 0 ? "font-semibold text-primary" : "text-muted-foreground"}>{count}</span>
                </div>
              ))}
            </div>

            {selectedDay.campaigns.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {fr ? "Aucun envoi planifié ce jour-là." : "No send planned that day."}
              </p>
            ) : (
              <ul className="space-y-2">
                {selectedDay.campaigns.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="outline">
                        {c.count} {fr ? "emails" : "emails"}
                      </Badge>
                      <span>
                        {c.sent} {fr ? "envoyés" : "sent"} · {c.pending} {fr ? "en attente" : "pending"}
                      </span>
                      <Link to="/campaign/$id" params={{ id: c.id }} className="text-primary underline">
                        {fr ? "Rapport" : "Report"}
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Campagnes à venir" : "Upcoming campaigns"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.upcoming ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">
              {fr ? "Aucun envoi à venir sur cette période." : "No upcoming send in this window."}
            </p>
          )}
          {(data?.upcoming ?? []).map((u) => (
            <div
              key={u.campaignId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
            >
              <span className="font-medium">{u.name}</span>
              <span className="flex items-center gap-3 text-xs text-muted-foreground">
                <span>
                  {fr ? "Prochain envoi : " : "Next send: "}
                  {new Date(u.nextAt).toLocaleString(fr ? "fr-FR" : "en-GB", { timeZone: "UTC" })} UTC
                </span>
                <Badge variant="secondary">
                  {u.pending} {fr ? "en attente" : "pending"}
                </Badge>
                <Link to="/campaign/$id" params={{ id: u.campaignId }} className="text-primary underline">
                  {fr ? "Rapport" : "Report"}
                </Link>
              </span>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {fr
              ? "Les chiffres viennent des mêmes données réelles que les pages Envois et Suivi par contact."
              : "Figures come from the same real data as the Sends and Contact tracking pages."}
          </p>
        </CardContent>
      </Card>
      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader><CardTitle>{fr ? "Dates de tournée (Orfeo)" : "Tour dates (Orfeo)"}</CardTitle></CardHeader>
        <CardContent>
          {tourEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {fr
                ? "Aucune date sur cette période. Synchronisez la rubrique des dates ou représentations depuis la page Données Orfeo."
                : "No dates in this period. Sync the dates/performances section from the Orfeo data page."}
            </p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {tourEvents.map((e, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 py-2">
                  <Badge variant="outline">{e.date}{e.time ? ` ${e.time}` : ""}</Badge>
                  <span className="font-medium">{e.label}</span>
                  {(e.place || e.city) && <span className="text-muted-foreground">{[e.place, e.city].filter(Boolean).join(" · ")}</span>}
                  <span className="text-xs text-muted-foreground">{e.resource}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
