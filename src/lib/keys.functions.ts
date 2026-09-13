import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Keys for enrichment providers. Stored encrypted, never returned to the client. */

const Provider = z.enum(["dropcontact", "apollo", "hunter", "clearbit", "custom"]);

const KeyInput = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().max(120).default(""),
  provider: Provider.default("hunter"),
  baseUrl: z.string().trim().max(400).default(""),
  /** Empty string keeps the stored key. */
  secret: z.string().max(500).default(""),
});

export const getProviderKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("provider_keys")
      .select("id, label, provider, base_url, status, last_error, last_checked_at, created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    return { keys: data ?? [] };
  });

export const saveProviderKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => KeyInput.parse(input))
  .handler(async ({ data, context }) => {
    let ciphertext: string | undefined;
    if (data.secret.trim()) {
      const { encryptSecret } = await import("./mailboxCrypto.server");
      ciphertext = encryptSecret(data.secret.trim());
    }

    const row = {
      user_id: context.userId,
      label: data.label || data.provider,
      provider: data.provider,
      base_url: data.baseUrl.replace(/\/+$/, ""),
      status: "pending",
      last_error: null,
      updated_at: new Date().toISOString(),
      ...(ciphertext ? { secret_ciphertext: ciphertext } : {}),
    };

    if (data.id) {
      const { error } = await context.supabase
        .from("provider_keys")
        .update(row)
        .eq("id", data.id)
        .eq("user_id", context.userId);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }

    const { data: inserted, error } = await context.supabase
      .from("provider_keys")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted.id };
  });

export const deleteProviderKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("provider_keys")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Cheapest real call each provider offers, to prove the key works. */
async function probe(provider: string, token: string, baseUrl: string) {
  const test = "test@example.com";
  if (provider === "hunter") {
    const r = await fetch(`https://api.hunter.io/v2/account?api_key=${encodeURIComponent(token)}`);
    return { ok: r.ok, status: r.status, text: await r.text() };
  }
  if (provider === "apollo") {
    const r = await fetch("https://api.apollo.io/v1/auth/health", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": token },
      body: "{}",
    });
    return { ok: r.ok, status: r.status, text: await r.text() };
  }
  if (provider === "clearbit") {
    const r = await fetch(`https://person.clearbit.com/v2/people/find?email=${test}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    // 404 = key accepted, person unknown.
    return { ok: r.ok || r.status === 404 || r.status === 202, status: r.status, text: await r.text() };
  }
  if (provider === "dropcontact") {
    const r = await fetch("https://api.dropcontact.com/v1/enrich/all", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Access-Token": token },
      body: JSON.stringify({ data: [{ email: test }], siren: false, language: "fr" }),
    });
    return { ok: r.ok, status: r.status, text: await r.text() };
  }
  if (!baseUrl.startsWith("http")) return { ok: false, status: 0, text: "missing_base_url" };
  const r = await fetch(baseUrl, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  return { ok: r.ok, status: r.status, text: await r.text() };
}

export const testProviderKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row } = await supabase
      .from("provider_keys")
      .select("provider, base_url, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!row) throw new Error("provider_key_not_found");
    if (!row.secret_ciphertext) throw new Error("missing_key");

    const { decryptSecret } = await import("./mailboxCrypto.server");
    const token = decryptSecret(row.secret_ciphertext);

    let ok = false;
    let detail = "";
    try {
      const result = await probe(row.provider, token, row.base_url ?? "");
      ok = result.ok;
      detail = ok ? `HTTP ${result.status}` : `HTTP ${result.status} — ${result.text.slice(0, 240)}`;
    } catch (error) {
      detail = error instanceof Error ? error.message : "request_failed";
    }

    await supabase
      .from("provider_keys")
      .update({
        status: ok ? "connected" : "error",
        last_error: ok ? null : detail,
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", userId);

    return { ok, detail };
  });
