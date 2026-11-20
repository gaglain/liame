import { isHardBounce } from "./bounce";

/**
 * Addresses that already hard-bounced for these users. Re-sending to them costs
 * sender reputation, so the send queue drops them before calling the provider.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function hardBouncedAddresses(db: any, users: string[]) {
  const set = new Set<string>();
  for (const u of users) {
    const { data: cr } = await db
      .from("campaign_recipients")
      .select("email, error")
      .eq("user_id", u)
      .in("status", ["bounced", "complained"])
      .limit(50000);
    for (const r of (cr ?? []) as { email: string; error: string | null }[]) {
      if (isHardBounce(r.error)) set.add(r.email.toLowerCase());
    }
    const { data: mm } = await db
      .from("mail_messages")
      .select("to_email, cc, error")
      .eq("user_id", u)
      .eq("direction", "out")
      .not("bounced_at", "is", null)
      .limit(50000);
    for (const m of (mm ?? []) as { to_email: string; cc: string | null; error: string | null }[]) {
      if (!isHardBounce(m.error)) continue;
      for (const a of `${m.to_email ?? ""},${m.cc ?? ""}`.split(/[,;]/)) {
        const e = a.match(/[^\s<>"]+@[^\s<>"]+/)?.[0];
        if (e) set.add(e.toLowerCase());
      }
    }
  }
  return set;
}
