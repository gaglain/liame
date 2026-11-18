import { outgoingMailRows } from "./mail-rows";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const SearchInput = z.object({
  search: z.string().trim().max(160).optional(),
  sort: z.enum(["email", "sends", "opens", "clicks", "last_activity", "engagement"]).default("last_activity"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});

export type ContactTrackingRow = {
  email: string;
  sends: number;
  opened: number;
  clicked: number;
  opens: number;
  clicks: number;
  last_sent_at: string | null;
  last_opened_at: string | null;
  last_clicked_at: string | null;
  last_click_url: string | null;
  last_activity: string | null;
  engagement: number;
};

/** Per-address engagement aggregates across every campaign send. */
export const getContactTracking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SearchInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    let query = supabase
      .from("campaign_recipients")
      .select("email, status, sent_at, opened_at, clicked_at, opens_count, clicks_count, last_click_url")
      .eq("user_id", userId)
      .limit(50000);

    if (data.search) query = query.ilike("email", `%${data.search}%`);

    const { data: recRows, error } = await query;
    if (error) throw new Error(error.message);
    const mailRows = (await outgoingMailRows(supabase, userId)).filter((r) => !data.search || r.email.includes(data.search.toLowerCase()));
    const rows = [...(recRows ?? []), ...mailRows];

    const byEmail = new Map<string, ContactTrackingRow>();
    for (const row of rows ?? []) {
      const existing = byEmail.get(row.email) ?? {
        email: row.email,
        sends: 0,
        opened: 0,
        clicked: 0,
        opens: 0,
        clicks: 0,
        last_sent_at: null,
        last_opened_at: null,
        last_clicked_at: null,
        last_click_url: null,
        last_activity: null,
        engagement: 0,
      };
      existing.sends += 1;
      if (row.opened_at) existing.opened += 1;
      if (row.clicked_at) existing.clicked += 1;
      existing.opens += row.opens_count ?? 0;
      existing.clicks += row.clicks_count ?? 0;
      const latest = (a: string | null, b: string | null) =>
        a && b ? (a > b ? a : b) : (a ?? b);
      existing.last_sent_at = latest(existing.last_sent_at, row.sent_at);
      existing.last_opened_at = latest(existing.last_opened_at, row.opened_at);
      existing.last_clicked_at = latest(existing.last_clicked_at, row.clicked_at);
      if (row.clicked_at && row.last_click_url) {
        if (!existing.last_clicked_at || row.clicked_at >= existing.last_clicked_at) {
          existing.last_click_url = row.last_click_url;
        }
      }
      byEmail.set(row.email, existing);
    }

    const contacts = Array.from(byEmail.values()).map((c) => ({
      ...c,
      last_activity: [c.last_clicked_at, c.last_opened_at, c.last_sent_at]
        .filter((v): v is string => Boolean(v))
        .sort()
        .at(-1) ?? null,
      // Score 0-100 : 40 % taux d'ouverture, 40 % taux de clic, 20 % récence.
      engagement: (() => {
        const last = [c.last_clicked_at, c.last_opened_at].filter(Boolean).sort().at(-1);
        const days = last ? (Date.now() - new Date(last).getTime()) / 86400000 : Infinity;
        const recency = days <= 7 ? 1 : days <= 30 ? 0.6 : days <= 90 ? 0.3 : 0;
        return Math.round(100 * (0.4 * (c.opened / c.sends) + 0.4 * (c.clicked / c.sends) + 0.2 * recency));
      })(),
    }));

    const dir = data.direction === "asc" ? 1 : -1;
    contacts.sort((a, b) => {
      switch (data.sort) {
        case "email":
          return a.email.localeCompare(b.email) * dir;
        case "sends":
          return (a.sends - b.sends) * dir;
        case "opens":
          return (a.opens - b.opens) * dir;
        case "clicks":
          return (a.clicks - b.clicks) * dir;
        case "engagement":
          return (a.engagement - b.engagement) * dir;
        default:
          return ((a.last_activity ?? "").localeCompare(b.last_activity ?? "")) * dir;
      }
    });

    return {
      contacts: contacts.slice(0, 2000),
      totals: {
        contacts: contacts.length,
        opens: contacts.reduce((sum, c) => sum + c.opens, 0),
        clicks: contacts.reduce((sum, c) => sum + c.clicks, 0),
        engaged: contacts.filter((c) => c.opens > 0 || c.clicks > 0).length,
      },
    };
  });

const EmailInput = z.object({ email: z.string().trim().email().max(320) });

/** Full send/open/click history for one address, newest first. */
export const getContactHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => EmailInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const email = data.email.toLowerCase();

    const { data: rows, error } = await supabase
      .from("campaign_recipients")
      .select(
        "id, status, variant, scheduled_for, sent_at, opened_at, clicked_at, opens_count, clicks_count, last_click_url, error, campaign_id, campaigns(name, subject)",
      )
      .eq("user_id", userId)
      .eq("email", email)
      .order("scheduled_for", { ascending: false, nullsFirst: false })
      .limit(500);

    if (error) throw new Error(error.message);
    const mails = (await outgoingMailRows(supabase, userId, email)).map((m) => ({
      id: m.id, status: m.status, variant: "", scheduled_for: m.sent_at, sent_at: m.sent_at, opened_at: m.opened_at,
      clicked_at: m.clicked_at, opens_count: m.opens_count, clicks_count: m.clicks_count, last_click_url: null, error: m.error,
      campaign_id: "", campaigns: { name: m.subject, subject: m.source === "app" ? "Email individuel" : m.source === "form" ? "Formulaire" : "Envoyé hors de l'app" },
    }));
    const history = [...(rows ?? []), ...mails].sort((a, b) => String(b.sent_at ?? b.scheduled_for).localeCompare(String(a.sent_at ?? a.scheduled_for)));
    return { email, history };
  });

const ResendInput = z.object({
  email: z.string().trim().email().max(320).optional(),
  olderThanHours: z.number().int().min(0).max(2160).default(24),
  max: z.number().int().min(1).max(500).default(200),
});

/**
 * Re-queue and send again every message that was delivered but never opened.
 * Creates fresh recipient rows (new tracking token) so the relaunch is measured
 * separately, then dispatches them immediately.
 */
export const resendUnopened = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ResendInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const cutoff = new Date(Date.now() - data.olderThanHours * 3600_000).toISOString();

    let query = supabase
      .from("campaign_recipients")
      .select("id, campaign_id, contact_id, email, variant, sent_at")
      .eq("user_id", userId)
      .is("opened_at", null)
      .not("sent_at", "is", null)
      .lte("sent_at", cutoff)
      .order("sent_at", { ascending: true })
      .limit(data.max);

    if (data.email) query = query.eq("email", data.email.toLowerCase());

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) return { queued: 0, sent: 0, failed: 0, skipped: 0 };

    // Skip addresses that already have a pending relaunch for the same campaign.
    const { data: pending } = await supabase
      .from("campaign_recipients")
      .select("campaign_id, email")
      .eq("user_id", userId)
      .eq("status", "pending")
      .limit(5000);
    const pendingKeys = new Set((pending ?? []).map((p) => `${p.campaign_id}:${p.email}`));

    const now = new Date();
    const seen = new Set<string>();
    const inserts: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      const key = `${row.campaign_id}:${row.email}`;
      if (seen.has(key) || pendingKeys.has(key)) continue;
      seen.add(key);
      inserts.push({
        user_id: userId,
        campaign_id: row.campaign_id,
        contact_id: row.contact_id,
        email: row.email,
        variant: row.variant,
        status: "pending",
        scheduled_for: now.toISOString(),
        send_day: now.toISOString().slice(0, 10),
        track_token: crypto.randomUUID().replace(/-/g, ""),
      });
    }

    if (inserts.length === 0) return { queued: 0, sent: 0, failed: 0, skipped: 0 };

    const { error: insertError } = await supabase.from("campaign_recipients").insert(inserts as never);
    if (insertError) throw new Error(insertError.message);

    const { dispatchDueEmails } = await import("@/lib/send-engine.server");
    const result = await dispatchDueEmails({ userId, max: inserts.length });
    return { queued: inserts.length, ...result };
  });
