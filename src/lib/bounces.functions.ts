import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isHardBounce } from "./bounce";

type BounceItem = {
  email: string; contactId: string | null; name: string; structure: string;
  reason: string; date: string; hard: boolean; kind: "bounced" | "complained"; origin: string;
};

/** Every address that rejected a delivery: hard/soft class, provider reason, date and contact link. */
export const listBounces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const map = new Map<string, BounceItem>();
    const add = (i: BounceItem) => {
      const prev = map.get(i.email);
      if (!prev || i.date > prev.date) map.set(i.email, i);
    };

    const [cr, mm] = await Promise.all([
      supabase.from("campaign_recipients").select("email, status, error, sent_at, created_at")
        .eq("user_id", userId).in("status", ["bounced", "complained"]).limit(50000),
      supabase.from("mail_messages").select("to_email, cc, error, bounced_at, created_at, contact_id, source, subject")
        .eq("user_id", userId).eq("direction", "out").not("bounced_at", "is", null).limit(50000),
    ]);
    if (cr.error) throw new Error(cr.error.message);
    if (mm.error) throw new Error(mm.error.message);

    for (const r of (cr.data ?? []) as { email: string; status: string; error: string | null; sent_at: string | null; created_at: string }[]) {
      const email = r.email.toLowerCase();
      add({
        email, contactId: null, name: "", structure: "",
        reason: r.error ?? (r.status === "complained" ? "signalé comme spam" : "rejet sans motif"),
        date: r.sent_at ?? r.created_at, hard: isHardBounce(r.error),
        kind: r.status === "complained" ? "complained" : "bounced", origin: "campagne",
      });
    }
    for (const m of (mm.data ?? []) as { to_email: string; cc: string | null; error: string | null; bounced_at: string | null; created_at: string; contact_id: string | null; source: string; subject: string }[]) {
      const when = m.bounced_at ?? m.created_at;
      const reason = m.error ?? "rejet sans motif";
      for (const a of `${m.to_email ?? ""},${m.cc ?? ""}`.split(/[,;]/)) {
        const email = a.match(/[^\s<>"]+@[^\s<>"]+/)?.[0]?.toLowerCase();
        if (!email) continue;
        add({
          email, contactId: m.contact_id, name: "", structure: "",
          reason, date: when, hard: isHardBounce(m.error),
          kind: "bounced", origin: m.source === "form" ? "formulaire" : m.source === "app" ? "email individuel" : m.source === "gmail" ? "Gmail" : m.source === "imap" ? "boîte OVH" : m.source,
        });
      }
    }

    const emails = [...map.keys()];
    for (let i = 0; i < emails.length; i += 300) {
      const { data: cs } = await supabase.from("contacts").select("id, email, first_name, last_name, tags, custom_fields")
        .eq("user_id", userId).in("email", emails.slice(i, i + 300));
      for (const c of (cs ?? []) as { id: string; email: string; first_name: string | null; last_name: string | null; tags: string[] | null; custom_fields: unknown }[]) {
        const item = map.get(c.email.toLowerCase());
        if (!item) continue;
        const cf = (c.custom_fields ?? {}) as Record<string, string>;
        item.contactId = c.id;
        item.name = [c.first_name, c.last_name].filter(Boolean).join(" ");
        item.structure = String(cf["structure"] ?? "").trim() || (c.tags ?? [])[0] || "";
      }
    }

    const rows = [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
    return {
      items: rows.slice(0, 2000),
      total: rows.length,
      hard: rows.filter((r) => r.hard && r.kind === "bounced").length,
      soft: rows.filter((r) => !r.hard && r.kind === "bounced").length,
      complained: rows.filter((r) => r.kind === "complained").length,
    };
  });
