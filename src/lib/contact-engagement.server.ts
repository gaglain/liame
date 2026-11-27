import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildContactEngagement,
  type ContactEngagement,
  type EngagementSummary,
} from "./contact-engagement";

type RawAgg = {
  opens: number;
  clicks: number;
  links: Set<string>;
  lastActivity: string | null;
};

export async function loadContactEngagement(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ map: Map<string, ContactEngagement>; summary: EngagementSummary }> {
  const [mm, cr] = await Promise.all([
    supabase
      .from("mail_messages")
      .select("to_email, cc, opened_at, clicked_at, opens_count, clicks_count, link_clicks")
      .eq("user_id", userId)
      .eq("direction", "out")
      .in("source", ["app", "form"])
      .limit(50000),
    supabase
      .from("campaign_recipients")
      .select("email, opened_at, clicked_at, opens_count, clicks_count, last_click_url, link_clicks")
      .eq("user_id", userId)
      .not("sent_at", "is", null)
      .limit(50000),
  ]);

  if (mm.error) throw new Error(mm.error.message);
  if (cr.error) throw new Error(cr.error.message);

  const raw = new Map<string, RawAgg>();
  const add = (
    email: string,
    openedAt: string | null,
    clickedAt: string | null,
    opens: number,
    clicks: number,
    links: string[],
  ) => {
    const key = email.toLowerCase();
    const current = raw.get(key) ?? { opens: 0, clicks: 0, links: new Set<string>(), lastActivity: null };
    current.opens += opens;
    current.clicks += clicks;
    for (const url of links) current.links.add(url);
    for (const date of [openedAt, clickedAt]) {
      if (date && (!current.lastActivity || date > current.lastActivity)) {
        current.lastActivity = date;
      }
    }
    raw.set(key, current);
  };

  for (const m of mm.data ?? []) {
    const addrs = new Set(
      `${m.to_email ?? ""},${m.cc ?? ""}`
        .split(/[,;]/)
        .map((s) => (s.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "").toLowerCase())
        .filter(Boolean),
    );
    const links = Object.keys((m.link_clicks ?? {}) as Record<string, number>);
    for (const addr of addrs) {
      add(addr, m.opened_at, m.clicked_at, m.opens_count ?? 0, m.clicks_count ?? 0, links);
    }
  }

  for (const r of cr.data ?? []) {
    const lc = Object.keys((r.link_clicks ?? {}) as Record<string, number>);
    const links = lc.length ? lc : r.last_click_url ? [r.last_click_url] : [];
    add(r.email, r.opened_at, r.clicked_at, r.opens_count ?? 0, r.clicks_count ?? 0, links);
  }

  const map = new Map<string, ContactEngagement>();
  const summary: EngagementSummary = { hot: 0, warm: 0, active: 0 };
  for (const [email, agg] of raw.entries()) {
    const engagement = buildContactEngagement({
      opens: agg.opens,
      clicks: agg.clicks,
      links: agg.links.size,
      lastActivity: agg.lastActivity,
    });
    map.set(email, engagement);
    if (engagement.interestLevel === "hot") summary.hot += 1;
    else if (engagement.interestLevel === "warm") summary.warm += 1;
    if (engagement.activityCount > 0) summary.active += 1;
  }

  return { map, summary };
}