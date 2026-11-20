import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { interestScore, interestLevel } from "./interest";

type Agg = { email: string; sent: number; opens: number; clicks: number; links: Set<string>; lastSent: string; lastActivity: string | null; synced: number };

/** Contacts ranked by interest, from tracked emails (individual, form, campaign) sent in the period. */
export const listProspects = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    days: z.number().int().min(0).max(3650).default(30),
    structure: z.string().max(200).default(""),
    email: z.string().max(200).default(""),
    level: z.enum(["all", "hot", "warm", "cold", "unreachable"]).default("all"),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const since = data.days ? new Date(Date.now() - data.days * 86400000).toISOString() : "1970-01-01T00:00:00Z";
    const [mm, cr, sy, br, mb] = await Promise.all([
      supabase.from("mail_messages").select("to_email, cc, created_at, opened_at, clicked_at, opens_count, clicks_count, link_clicks")
        .eq("user_id", userId).eq("direction", "out").in("source", ["app", "form"]).gte("created_at", since).limit(50000),
      supabase.from("campaign_recipients").select("email, sent_at, opened_at, clicked_at, opens_count, clicks_count, last_click_url, link_clicks")
        .eq("user_id", userId).not("sent_at", "is", null).gte("sent_at", since).limit(50000),
      supabase.from("mail_messages").select("to_email, cc, created_at")
        .eq("user_id", userId).eq("direction", "out").in("source", ["gmail", "imap", "inbound"]).gte("created_at", since).limit(50000),
      // A dead address stays dead: rejections are read over all time, not just the chosen period.
      supabase.from("campaign_recipients").select("email").eq("user_id", userId).in("status", ["bounced", "complained"]).limit(50000),
      supabase.from("mail_messages").select("to_email, cc").eq("user_id", userId).eq("direction", "out").not("bounced_at", "is", null).limit(50000),
    ]);
    if (sy.error) throw new Error(sy.error.message);
    if (mm.error) throw new Error(mm.error.message);
    if (cr.error) throw new Error(cr.error.message);
    if (br.error) throw new Error(br.error.message);
    if (mb.error) throw new Error(mb.error.message);
    const bounced = new Set<string>();
    for (const r of (br.data ?? []) as { email: string }[]) bounced.add(r.email.toLowerCase());
    for (const m of (mb.data ?? []) as { to_email: string; cc: string | null }[]) {
      for (const a of `${m.to_email ?? ""},${m.cc ?? ""}`.split(/[,;]/)) {
        const e = a.match(/[^\s<>"]+@[^\s<>"]+/)?.[0];
        if (e) bounced.add(e.toLowerCase());
      }
    }
    const map = new Map<string, Agg>();
    const add = (email: string, sentAt: string, opened: string | null, clicked: string | null, opens: number, clicks: number, links: string[]) => {
      const e = email.toLowerCase();
      const a = map.get(e) ?? { email: e, sent: 0, opens: 0, clicks: 0, links: new Set<string>(), lastSent: sentAt, lastActivity: null, synced: 0 };
      a.sent++; a.opens += opens; a.clicks += clicks; links.forEach((l) => a.links.add(l));
      if (sentAt > a.lastSent) a.lastSent = sentAt;
      for (const d of [opened, clicked]) if (d && (!a.lastActivity || d > a.lastActivity)) a.lastActivity = d;
      map.set(e, a);
    };
    for (const m of mm.data ?? []) {
      const addrs = new Set(`${m.to_email ?? ""},${m.cc ?? ""}`.split(/[,;]/).map((s) => (s.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "").toLowerCase()).filter(Boolean));
      const links = Object.keys((m.link_clicks ?? {}) as Record<string, number>);
      for (const a of addrs) add(a, m.created_at, m.opened_at, m.clicked_at, m.opens_count ?? 0, m.clicks_count ?? 0, links);
    }
    for (const r of cr.data ?? []) add(r.email, r.sent_at!, r.opened_at, r.clicked_at, r.opens_count ?? 0, r.clicks_count ?? 0, Object.keys((r.link_clicks ?? {}) as Record<string, number>).length ? Object.keys(r.link_clicks as Record<string, number>) : r.last_click_url ? [r.last_click_url] : []);

    for (const m of sy.data ?? []) {
      const addrs = new Set(`${m.to_email ?? ""},${m.cc ?? ""}`.split(/[,;]/).map((x) => (x.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "").toLowerCase()).filter(Boolean));
      for (const e of addrs) {
        const a = map.get(e) ?? { email: e, sent: 0, opens: 0, clicks: 0, links: new Set<string>(), lastSent: m.created_at, lastActivity: null, synced: 0 };
        a.synced++; if (m.created_at > a.lastSent) a.lastSent = m.created_at;
        map.set(e, a);
      }
    }
    const emails = [...map.keys()];
    const contacts = new Map<string, { id: string; name: string; structure: string }>();
    for (let i = 0; i < emails.length; i += 300) {
      const { data: cs } = await supabase.from("contacts").select("id, email, first_name, last_name, tags, custom_fields").eq("user_id", userId).in("email", emails.slice(i, i + 300));
      for (const c of cs ?? []) {
        const cf = (c.custom_fields ?? {}) as Record<string, string>;
        contacts.set(c.email, { id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" "), structure: String(cf["structure"] ?? "").trim() || (c.tags ?? [])[0] || "" });
      }
    }
    const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const sq = norm(data.structure.trim()), eq = data.email.trim().toLowerCase();
    const rows = [...map.values()].map((a) => {
      const c = contacts.get(a.email);
      const unreachable = bounced.has(a.email);
      const score = unreachable ? 0 : interestScore({ opens: a.opens, clicks: a.clicks, links: a.links.size });
      return { email: a.email, contactId: c?.id ?? null, name: c?.name ?? "", structure: c?.structure ?? "", sent: a.sent, synced: a.synced, opens: a.opens, clicks: a.clicks, links: a.links.size, lastSent: a.lastSent, lastActivity: a.lastActivity, score, level: unreachable ? "unreachable" : interestLevel(score) };
    }).filter((r) => (!sq || norm(r.structure).includes(sq)) && (!eq || r.email.includes(eq)) && (data.level === "all" || r.level === data.level))
      .sort((x, y) => y.score - x.score || (y.lastActivity ?? "").localeCompare(x.lastActivity ?? ""));
    const totals = rows.reduce((t, r) => ({ sent: t.sent + r.sent, synced: t.synced + r.synced, opens: t.opens + r.opens, clicks: t.clicks + r.clicks, links: t.links + r.links, unreachable: t.unreachable + (r.level === "unreachable" ? 1 : 0) }), { sent: 0, synced: 0, opens: 0, clicks: 0, links: 0, unreachable: 0 });
    return { rows: rows.slice(0, 2000), total: rows.length, totals };
  });
