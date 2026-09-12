import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Public contacts API for external tools (Orfeo, Make, Zapier…).
 * Auth: header `x-api-key: inb_…` created in Settings. The key is hashed and
 * resolved to a single owner; every read and write is scoped to that owner.
 */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function authenticate(request: Request) {
  const header = request.headers.get("x-api-key") ?? request.headers.get("authorization") ?? "";
  const key = header.replace(/^Bearer\s+/i, "").trim();
  if (!key.startsWith("inb_")) return null;

  const hash = createHash("sha256").update(key).digest("hex");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("api_keys")
    .select("id, user_id")
    .eq("key_hash", hash)
    .maybeSingle();
  if (!data) return null;

  await supabaseAdmin.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return { userId: data.user_id, supabaseAdmin };
}

const PushBody = z.object({
  listName: z.string().trim().max(120).optional(),
  contacts: z
    .array(
      z.object({
        email: z.string().trim().email().max(190),
        firstName: z.string().trim().max(120).optional(),
        lastName: z.string().trim().max(120).optional(),
        company: z.string().trim().max(160).optional(),
        phone: z.string().trim().max(60).optional(),
        inCrm: z.boolean().optional(),
        customFields: z.record(z.string(), z.string().max(500)).optional(),
      }),
    )
    .min(1)
    .max(5000),
});

export const Route = createFileRoute("/api/public/v1/contacts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authenticate(request);
        if (!auth) return json({ error: "invalid_api_key" }, 401);

        const url = new URL(request.url);
        const limit = Math.min(Number(url.searchParams.get("limit") ?? 500) || 500, 2000);
        const status = url.searchParams.get("status");

        let query = auth.supabaseAdmin
          .from("contacts")
          .select("id, email, first_name, last_name, company, status, score, in_crm, list_id, created_at")
          .eq("user_id", auth.userId)
          .order("created_at", { ascending: false })
          .limit(limit);
        if (status) query = query.eq("status", status);

        const { data, error } = await query;
        if (error) return json({ error: error.message }, 500);
        return json({ contacts: data ?? [] });
      },

      POST: async ({ request }) => {
        const auth = await authenticate(request);
        if (!auth) return json({ error: "invalid_api_key" }, 401);

        let parsed;
        try {
          parsed = PushBody.parse(await request.json());
        } catch {
          return json({ error: "invalid_body" }, 400);
        }

        const emails = [...new Set(parsed.contacts.map((c) => c.email.toLowerCase()))];
        const { data: existing } = await auth.supabaseAdmin
          .from("contacts")
          .select("email")
          .eq("user_id", auth.userId)
          .in("email", emails);
        const known = new Set((existing ?? []).map((c) => c.email));

        let listId: string | null = null;
        if (parsed.listName) {
          const { data: list, error } = await auth.supabaseAdmin
            .from("contact_lists")
            .insert({ user_id: auth.userId, name: parsed.listName })
            .select("id")
            .single();
          if (error) return json({ error: error.message }, 500);
          listId = list.id;
        }

        const rows = parsed.contacts
          .filter((c) => !known.has(c.email.toLowerCase()))
          .map((c) => ({
            user_id: auth.userId,
            list_id: listId,
            email: c.email.toLowerCase(),
            first_name: c.firstName ?? null,
            last_name: c.lastName ?? null,
            company: c.company ?? null,
            phone: c.phone ?? null,
            status: "unknown",
            in_crm: c.inCrm ?? false,
            custom_fields: (c.customFields ?? {}) as never,
          }));

        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await auth.supabaseAdmin.from("contacts").insert(rows.slice(i, i + 500));
          if (error) return json({ error: error.message }, 500);
        }

        return json({ imported: rows.length, skipped: emails.length - rows.length, listId });
      },
    },
  },
});
