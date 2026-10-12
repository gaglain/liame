import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { syncImapMailbox } from "@/lib/imap.server";
import { decryptSecret } from "@/lib/mailboxCrypto.server";

/** Sync every mailbox with reading settings (one user, or all when userId is omitted). */
export async function syncAllImap(db: SupabaseClient<Database>, userId?: string) {
  let q = db.from("mailboxes").select("id, user_id, from_email, imap_host, imap_port, imap_user, imap_state, imap_secret_ciphertext").not("imap_host", "is", null);
  if (userId) q = q.eq("user_id", userId);
  const { data: boxes } = await q;
  let saved = 0, bounced = 0;
  const errors: string[] = [];
  for (const b of boxes ?? []) {
    if (!b.imap_host || !b.imap_secret_ciphertext) continue;
    try {
      const r = await syncImapMailbox(db, { ...b, imap_host: b.imap_host }, decryptSecret(b.imap_secret_ciphertext));
      saved += r.saved; bounced += r.bounced;
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      errors.push(`${b.from_email}: ${msg}`);
      await db.from("mailboxes").update({ imap_error: msg, imap_last_sync_at: new Date().toISOString() }).eq("id", b.id);
    }
  }
  return { saved, bounced, errors };
}
