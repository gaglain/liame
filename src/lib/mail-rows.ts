/** Outgoing individual / form / mailbox emails expanded to one row per recipient (To + Cc),
 *  shaped like campaign_recipients so per-contact stats count every email sent. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function outgoingMailRows(supabase: any, userId: string, email?: string) {
  let q = supabase
    .from("mail_messages")
    .select("id, contact_id, to_email, cc, subject, source, status, created_at, opened_at, clicked_at, bounced_at, opens_count, clicks_count, error")
    .eq("user_id", userId)
    .eq("direction", "out")
    .order("created_at", { ascending: false })
    .limit(50000);
  if (email) {
    const em = email.replace(/[,()*]/g, "");
    q = q.or(`to_email.ilike.*${em}*,cc.ilike.*${em}*`);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const out: {
    id: string; email: string; contact_id: string | null; status: string; sent_at: string; opened_at: string | null;
    clicked_at: string | null; opens_count: number; clicks_count: number; last_click_url: null; subject: string; source: string; error: string | null;
  }[] = [];
  for (const m of data ?? []) {
    const addrs = `${m.to_email ?? ""},${m.cc ?? ""}`.split(/[,;]/)
      .map((s: string) => (s.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "").toLowerCase()).filter(Boolean);
    for (const a of new Set<string>(addrs)) {
      if (email && a !== email.toLowerCase()) continue;
      out.push({
        id: m.id, email: a, contact_id: m.contact_id, status: m.bounced_at ? "bounced" : m.status, sent_at: m.created_at,
        opened_at: m.opened_at, clicked_at: m.clicked_at, opens_count: m.opens_count ?? 0, clicks_count: m.clicks_count ?? 0,
        last_click_url: null, subject: m.subject, source: m.source, error: m.error,
      });
    }
  }
  return out;
}
