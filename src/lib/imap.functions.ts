import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getImapSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("mailboxes")
      .select("id, label, from_email, imap_host, imap_port, imap_user, imap_last_sync_at, imap_error, imap_secret_ciphertext")
      .eq("user_id", context.userId).order("created_at");
    if (error) throw new Error(error.message);
    return (data ?? []).map(({ imap_secret_ciphertext, ...b }) => ({ ...b, has_password: !!imap_secret_ciphertext }));
  });

export const saveImapSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    mailboxId: z.string().uuid(),
    host: z.string().trim().min(3).max(190),
    port: z.number().int().min(1).max(65535).default(993),
    user: z.string().trim().max(190).default(""),
    password: z.string().max(500).optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { data: box } = await context.supabase.from("mailboxes").select("id, from_email, imap_secret_ciphertext")
      .eq("id", data.mailboxId).eq("user_id", context.userId).maybeSingle();
    if (!box) throw new Error("Boîte introuvable");
    const { encryptSecret, decryptSecret } = await import("@/lib/mailboxCrypto.server");
    const password = data.password || (box.imap_secret_ciphertext ? decryptSecret(box.imap_secret_ciphertext) : "");
    if (!password) throw new Error("Mot de passe requis");
    const { testImapLogin } = await import("@/lib/imap.server");
    try { await testImapLogin(data.host, data.port, data.user || box.from_email, password); }
    catch (e) { throw new Error(`Connexion refusée : ${(e as Error).message}`); }
    const { error } = await context.supabase.from("mailboxes").update({
      imap_host: data.host, imap_port: data.port, imap_user: data.user || null,
      imap_secret_ciphertext: encryptSecret(password), imap_error: null, imap_state: {},
    }).eq("id", box.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeImapSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ mailboxId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await context.supabase.from("mailboxes").update({ imap_host: null, imap_port: null, imap_user: null, imap_secret_ciphertext: null, imap_state: {} })
      .eq("id", data.mailboxId).eq("user_id", context.userId);
    return { ok: true };
  });

export const syncImapNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { syncAllImap } = await import("@/lib/imap-sync.server");
    return syncAllImap(context.supabase, context.userId);
  });
