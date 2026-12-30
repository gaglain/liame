import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { loadSharedDocument, recordDocumentReading, startDocumentReading } from "./documents.server";
import { PUBLIC_SITE_URL } from "./public-url";
import { sharedDocumentPath } from "./document-views";

function structureOf(contact: { custom_fields: unknown; tags: string[] } | undefined): string {
  if (!contact) return "";
  const custom = contact.custom_fields && typeof contact.custom_fields === "object" && !Array.isArray(contact.custom_fields)
    ? (contact.custom_fields as Record<string, unknown>)
    : {};
  const structure = custom["structure"];
  return (typeof structure === "string" && structure) || contact.tags[0] || "";
}

/** Public viewer: returns null for an unknown or malformed link. */
export const getSharedDocument = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ token: z.string().max(100) }).parse(input))
  .handler(async ({ data }) => loadSharedDocument(data.token));

export const startDocumentView = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({
      token: z.string().max(100),
      reader: z.string().max(100).optional(),
      pageCount: z.number().int().min(1).max(1000),
    }).parse(input),
  )
  .handler(async ({ data }) => startDocumentReading(data.token, data.reader, data.pageCount));

export const recordDocumentView = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ viewId: z.string().max(60), pages: z.record(z.string().max(5), z.number().min(0).max(100000)) }).parse(input),
  )
  .handler(async ({ data }) => ({ ok: await recordDocumentReading(data.viewId, data.pages) }));

/** Owner: creates (once) and returns the tracked link of a library PDF. */
export const shareMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: asset, error } = await supabase
      .from("media_assets").select("id, name, mime_type, share_token").eq("id", data.id).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!asset) throw new Error("Fichier introuvable");
    if (asset.mime_type !== "application/pdf") throw new Error("Le suivi de lecture ne fonctionne qu'avec les PDF.");
    let token = asset.share_token;
    if (!token) {
      token = crypto.randomUUID().replace(/-/g, "");
      const { error: updateError } = await supabase
        .from("media_assets").update({ share_token: token }).eq("id", asset.id).eq("user_id", userId);
      if (updateError) throw new Error(updateError.message);
    }
    return { url: `${PUBLIC_SITE_URL}${sharedDocumentPath(token)}`, name: asset.name };
  });

/** Owner: readings of their PDFs, optionally for one document or one contact. */
export const getDocumentViews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ assetId: z.string().uuid().optional(), contactId: z.string().uuid().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let query = supabase
      .from("document_views")
      .select("id, asset_id, contact_id, email, source, page_count, pages, total_seconds, started_at, last_seen_at")
      .eq("user_id", userId);
    if (data.assetId) query = query.eq("asset_id", data.assetId);
    if (data.contactId) query = query.eq("contact_id", data.contactId);
    const { data: views, error } = await query.order("started_at", { ascending: false }).order("id").limit(300);
    if (error) throw new Error(error.message);
    const rows = views ?? [];
    const assetIds = [...new Set(rows.map((row) => row.asset_id))];
    const contactIds = [...new Set(rows.map((row) => row.contact_id).filter((id): id is string => !!id))];
    const [{ data: assets }, { data: contacts }] = await Promise.all([
      assetIds.length ? supabase.from("media_assets").select("id, name").in("id", assetIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      contactIds.length
        ? supabase.from("contacts").select("id, first_name, last_name, custom_fields, tags").in("id", contactIds)
        : Promise.resolve({ data: [] as { id: string; first_name: string | null; last_name: string | null; custom_fields: unknown; tags: string[] }[] }),
    ]);
    const assetName = new Map((assets ?? []).map((asset) => [asset.id, asset.name]));
    const contactById = new Map((contacts ?? []).map((contact) => [contact.id, contact]));
    return rows.map((row) => {
      const contact = row.contact_id ? contactById.get(row.contact_id) : undefined;
      const fullName = contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "";
      return {
        id: row.id,
        assetId: row.asset_id,
        assetName: assetName.get(row.asset_id) ?? "PDF",
        contactId: row.contact_id,
        contactName: fullName,
        company: structureOf(contact),
        email: row.email,
        source: row.source,
        pageCount: row.page_count,
        pages: (row.pages && typeof row.pages === "object" && !Array.isArray(row.pages) ? row.pages : {}) as Record<string, number>,
        totalSeconds: row.total_seconds,
        startedAt: row.started_at,
        lastSeenAt: row.last_seen_at,
      };
    });
  });
