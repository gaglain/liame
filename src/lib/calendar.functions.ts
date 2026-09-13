import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Sending calendar: aggregates the real scheduled/sent recipients per day and hour,
 * so the planning view matches the same tracking data as the Sends page.
 */

const Input = z.object({
  /** First day of the window, YYYY-MM-DD. Defaults to today. */
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** Number of days shown, 7 to 62. */
  days: z.number().int().min(7).max(62).default(28),
  campaignId: z.string().uuid().optional(),
});

type Row = {
  campaign_id: string;
  status: string;
  scheduled_for: string | null;
  sent_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  opens_count: number | null;
  clicks_count: number | null;
};

function dayKey(iso: string) {
  return iso.slice(0, 10);
}

export const getSendingCalendar = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const start = new Date(`${data.from ?? new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    const end = new Date(start.getTime() + data.days * 86400000);

    let query = supabase
      .from("campaign_recipients")
      .select("campaign_id, status, scheduled_for, sent_at, opened_at, clicked_at, opens_count, clicks_count")
      .eq("user_id", userId)
      .gte("scheduled_for", start.toISOString())
      .lt("scheduled_for", end.toISOString())
      .limit(20000);
    if (data.campaignId) query = query.eq("campaign_id", data.campaignId);

    const [{ data: recipientRows }, { data: campaignRows }] = await Promise.all([
      query,
      supabase
        .from("campaigns")
        .select("id, name, subject, status, daily_limit, send_hour, scheduled_at, recipients_count")
        .eq("user_id", userId)
        .order("scheduled_at", { ascending: true }),
    ]);

    const rows = (recipientRows ?? []) as Row[];
    const campaigns = (campaignRows ?? []) as {
      id: string;
      name: string | null;
      subject: string | null;
      status: string | null;
      daily_limit: number | null;
      send_hour: number | null;
      scheduled_at: string | null;
      recipients_count: number | null;
    }[];
    const nameOf = new Map(campaigns.map((c) => [c.id, c.name || c.subject || "—"]));

    type DayBucket = {
      date: string;
      total: number;
      pending: number;
      sent: number;
      opens: number;
      clicks: number;
      bounced: number;
      /** 24 slots with the number of emails planned/sent at that UTC hour. */
      hours: number[];
      campaigns: { id: string; name: string; count: number; pending: number; sent: number }[];
    };

    const buckets = new Map<string, DayBucket>();
    for (let i = 0; i < data.days; i++) {
      const date = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10);
      buckets.set(date, {
        date,
        total: 0,
        pending: 0,
        sent: 0,
        opens: 0,
        clicks: 0,
        bounced: 0,
        hours: Array.from({ length: 24 }, () => 0),
        campaigns: [],
      });
    }

    for (const row of rows) {
      if (!row.scheduled_for) continue;
      const bucket = buckets.get(dayKey(row.scheduled_for));
      if (!bucket) continue;
      const hour = new Date(row.scheduled_for).getUTCHours();
      bucket.total += 1;
      bucket.hours[hour] = (bucket.hours[hour] ?? 0) + 1;
      const isPending = row.status === "pending";
      if (isPending) bucket.pending += 1;
      else bucket.sent += 1;
      if (row.status === "bounced" || row.status === "failed") bucket.bounced += 1;
      bucket.opens += row.opens_count ?? (row.opened_at ? 1 : 0);
      bucket.clicks += row.clicks_count ?? (row.clicked_at ? 1 : 0);

      let entry = bucket.campaigns.find((c) => c.id === row.campaign_id);
      if (!entry) {
        entry = { id: row.campaign_id, name: nameOf.get(row.campaign_id) ?? "—", count: 0, pending: 0, sent: 0 };
        bucket.campaigns.push(entry);
      }
      entry.count += 1;
      if (isPending) entry.pending += 1;
      else entry.sent += 1;
    }

    const days = [...buckets.values()].map((b) => ({
      ...b,
      campaigns: b.campaigns.sort((a, c) => c.count - a.count),
    }));

    const nowIso = new Date().toISOString();
    const upcoming = rows
      .filter((r) => r.status === "pending" && r.scheduled_for && r.scheduled_for >= nowIso)
      .reduce<Record<string, { campaignId: string; name: string; nextAt: string; pending: number }>>((acc, r) => {
        const key = r.campaign_id;
        const current = acc[key];
        if (!current) {
          acc[key] = {
            campaignId: key,
            name: nameOf.get(key) ?? "—",
            nextAt: r.scheduled_for!,
            pending: 1,
          };
        } else {
          current.pending += 1;
          if (r.scheduled_for! < current.nextAt) current.nextAt = r.scheduled_for!;
        }
        return acc;
      }, {});

    const totals = days.reduce(
      (acc, d) => ({
        planned: acc.planned + d.total,
        pending: acc.pending + d.pending,
        sent: acc.sent + d.sent,
        opens: acc.opens + d.opens,
        clicks: acc.clicks + d.clicks,
      }),
      { planned: 0, pending: 0, sent: 0, opens: 0, clicks: 0 },
    );

    return {
      from: start.toISOString().slice(0, 10),
      days,
      totals,
      upcoming: Object.values(upcoming).sort((a, b) => a.nextAt.localeCompare(b.nextAt)),
      campaigns: campaigns.map((c) => ({
        id: c.id,
        name: c.name || c.subject || "—",
        status: c.status ?? "draft",
        dailyLimit: c.daily_limit ?? null,
        sendHour: c.send_hour ?? null,
        scheduledAt: c.scheduled_at,
        recipients: c.recipients_count ?? 0,
      })),
    };
  });
