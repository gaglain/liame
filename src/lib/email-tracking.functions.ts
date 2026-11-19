import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type TrackRow = {
  id: string; kind: "campaign" | "mail"; source: string; to: string; cc: string | null; subject: string;
  date: string; status: string; error: string | null; opens: number; clicks: number; contactId: string | null; from: string | null;
};

const Filters = z.object({
  search: z.string().trim().max(160).default(""),
  status: z.string().max(20).default(""),
  source: z.string().max(20).default(""),
  days: z.number().int().min(1).max(3650).default(30),
});

/** Every outgoing email (campaigns, individual, forms, synced Gmail/OVH) with its real delivery state. */
export const getEmailTracking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Filters.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const since = new Date(Date.now() - data.days * 864e5).toISOString();
    const term = data.search.replace(/[,()*%]/g, " ").trim();
    const wantMail = !data.source || data.source !== "campaign";
    const wantCamp = !data.source || data.source === "campaign";

    let mq = supabase.from("mail_messages")
      .select("id, source, from_email, to_email, cc, subject, created_at, status, error, opens_count, clicks_count, contact_id, delivered_at, bounced_at, opened_at, clicked_at")
      .eq("user_id", userId).eq("direction", "out").gte("created_at", since)
      .order("created_at", { ascending: false }).limit(1000);
    if (data.source && data.source !== "campaign") mq = mq.eq("source", data.source);
    if (term) mq = mq.or(`to_email.ilike.*${term}*,cc.ilike.*${term}*,subject.ilike.*${term}*`);

    let cq = supabase.from("campaign_recipients")
      .select("id, email, status, scheduled_for, sent_at, error, opens_count, clicks_count, contact_id, campaigns(name, subject)")
      .eq("user_id", userId).gte("scheduled_for", since)
      .order("scheduled_for", { ascending: false }).limit(1000);
    if (term) cq = cq.ilike("email", `%${term}%`);

    const [m, c] = await Promise.all([wantMail ? mq : Promise.resolve({ data: [], error: null }), wantCamp ? cq : Promise.resolve({ data: [], error: null })]);
    if (m.error) throw new Error(m.error.message);
    if (c.error) throw new Error(c.error.message);

    const mailState = (r: { status: string; bounced_at: string | null; clicked_at: string | null; opened_at: string | null; delivered_at: string | null }) =>
      r.status === "failed" ? "failed" : r.bounced_at ? "bounced" : r.clicked_at ? "clicked" : r.opened_at ? "opened" : r.delivered_at ? "delivered" : r.status;

    const rows: TrackRow[] = [
      ...((m.data ?? []) as { id: string; source: string; from_email: string; to_email: string; cc: string | null; subject: string; created_at: string; status: string; error: string | null; opens_count: number; clicks_count: number; contact_id: string | null; delivered_at: string | null; bounced_at: string | null; opened_at: string | null; clicked_at: string | null }[]).map((r) => ({
        id: r.id, kind: "mail" as const, source: r.source, to: r.to_email, cc: r.cc, subject: r.subject, date: r.created_at,
        status: mailState(r), error: r.error, opens: r.opens_count ?? 0, clicks: r.clicks_count ?? 0, contactId: r.contact_id, from: r.from_email,
      })),
      ...((c.data ?? []) as unknown as { id: string; email: string; status: string; scheduled_for: string; sent_at: string | null; error: string | null; opens_count: number; clicks_count: number; contact_id: string | null; campaigns: { name: string; subject: string } | null }[])
        .map((r) => ({
          id: r.id, kind: "campaign" as const, source: "campaign", to: r.email, cc: null,
          subject: r.campaigns ? `${r.campaigns.subject} (${r.campaigns.name})` : "—", date: r.sent_at ?? r.scheduled_for,
          status: r.status, error: r.error, opens: r.opens_count ?? 0, clicks: r.clicks_count ?? 0, contactId: r.contact_id, from: null,
        })),
    ];
    const filtered = (data.status ? rows.filter((r) => r.status === data.status) : rows).sort((a, b) => b.date.localeCompare(a.date));
    const counts = rows.reduce<Record<string, number>>((acc, r) => { acc[r.status] = (acc[r.status] ?? 0) + 1; return acc; }, {});
    return { rows: filtered, counts, total: rows.length };
  });
