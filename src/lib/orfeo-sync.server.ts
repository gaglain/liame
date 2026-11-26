import { orfeoAll, importOrfeoContacts, enrichFromOrfeo, type Connection } from "./integrations.functions";
import { reconcileOrfeoNotes } from "./orfeo-notes-sync";
import { syncOrfeoStructureDetailsBatch } from "./orfeo-structure-details.server";

/** Orfeo resources copied into the app on every automatic sync. */
export const ORFEO_SYNC_RESOURCES = [
  "person", "structure", "structureperson", "entitycontactinfo", "task", "note",
  "entitycategory", "entitytag", "region", "department", "country", "project", "planning_event", "spectacle",
  "place", "venue", "project_linked_contact", "project_participant", "project_program_element", "project_status",
  "project_category", "project_contract_type", "activity_status", "activity_sub_type", "artistic_formation",
  "ensemble", "ensembleemployee", "custom_field", "user", "attachment",
];

const labelOf = (it: Record<string, any>) =>
  String(it["name"] ?? it["title"] ?? it["label"] ?? it["value"] ?? [it["first_name"], it["last_name"]].filter(Boolean).join(" ") ?? it["pk"] ?? "").slice(0, 300);

/** Preserve detail-only fields (category, tags, _detail_synced) when upserting structure list items. */
async function mergeStructureDetails(
  supabase: any,
  userId: string,
  items: Record<string, any>[],
): Promise<Record<string, any>[]> {
  const pks = items.map((it) => String(it["pk"] ?? it["id"] ?? "")).filter(Boolean);
  if (pks.length === 0) return items;
  const { data: existing } = await supabase
    .from("orfeo_records")
    .select("external_id, data")
    .eq("user_id", userId)
    .eq("resource", "structure")
    .in("external_id", pks);
  const prevByPk = new Map<string, Record<string, unknown>>();
  for (const r of existing ?? []) {
    if (r.data && typeof r.data === "object") prevByPk.set(String(r.external_id), r.data as Record<string, unknown>);
  }
  return items.map((it) => {
    const prev = prevByPk.get(String(it["pk"] ?? it["id"] ?? ""));
    if (!prev || !prev["_detail_synced"]) return it;
    const unchanged = !it["update_date"] || prev["update_date"] === it["update_date"];
    return {
      ...it,
      category: it["category"] ?? prev["category"] ?? null,
      tags: it["tags"] ?? prev["tags"] ?? [],
      ...(unchanged ? { _detail_synced: prev["_detail_synced"] } : {}),
    };
  });
}

export async function syncOrfeoConnection(supabase: any, conn: Connection & { id: string; user_id: string }) {
  const counts: Record<string, number> = {};
  const errors: string[] = [];
  for (const resource of ORFEO_SYNC_RESOURCES) {
    try {
      const items = await orfeoAll(conn, `/api/${resource}/?page_size=1000`);
      if (resource === "note") {
        await reconcileOrfeoNotes(supabase, conn.user_id, conn.id, items);
        counts[resource] = items.length;
        continue;
      }
      const now = new Date().toISOString();
      for (let i = 0; i < items.length; i += 500) {
        const slice = items.slice(i, i + 500).filter((it) => it["pk"] != null || it["id"] != null);
        const prepared = resource === "structure" ? await mergeStructureDetails(supabase, conn.user_id, slice) : slice;
        const rows = prepared.map((it) => ({
          user_id: conn.user_id, connection_id: conn.id, resource,
          external_id: String(it["pk"] ?? it["id"]), label: labelOf(it), data: it, synced_at: now,
        }));
        const { error } = await supabase.from("orfeo_records").upsert(rows, { onConflict: "user_id,resource,external_id" });
        if (error) throw new Error(error.message);
      }
      // Remove records deleted in Orfeo (only when the full list came back).
      if (items.length) await supabase.from("orfeo_records").delete()
        .eq("user_id", conn.user_id).eq("resource", resource).lt("synced_at", now);
      counts[resource] = items.length;
    } catch (e) {
      errors.push(`${resource}: ${(e as Error).message}`);
    }
  }
  let imported = 0;
  try { imported = (await importOrfeoContacts(supabase, conn.user_id, conn.id, conn, "Orfeo (nouveaux)")).imported; }
  catch (e) { errors.push(`contacts: ${(e as Error).message}`); }
  try { await enrichFromOrfeo(supabase, conn.user_id, conn.id, null); } catch (e) { errors.push(`crm: ${(e as Error).message}`); }
  await supabase.from("api_connections").update({
    last_sync_at: new Date().toISOString(), last_error: errors.length ? errors.join(" · ").slice(0, 500) : null,
  }).eq("id", conn.id);
  return { counts, imported, errors };
}

export async function syncAllOrfeo(supabase: any) {
  const { data } = await supabase.from("api_connections")
    .select("id, user_id, base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
    .eq("provider", "orfeo").not("secret_ciphertext", "is", null);
  const out = [];
  for (const c of data ?? []) out.push({ id: c.id, ...(await syncOrfeoConnection(supabase, c)) });
  return out;
}

/** Resources Orfeo can filter by `update_date__gt`: only changed rows are fetched. */
const QUICK_FILTERED = ["person", "structure", "entitycontactinfo"] as const;

/**
 * Fast incremental sync (every few minutes): changed people/structures/emails,
 * all tasks (small, unfilterable) and the newest notes. Upserts only; the full
 * 30-minute sync handles deletions.
 */
export async function quickSyncOrfeoConnection(supabase: any, conn: Connection & { id: string; user_id: string; quick_sync_mark?: string | null }) {
  const errors: string[] = [];
  const counts: Record<string, number> = {};
  const mark = conn.quick_sync_mark || new Date(Date.now() - 864e5).toISOString().slice(0, 19);
  let newMark = mark;
  // Prioritize email delivery to Orfeo: heavier contact/structure syncs may time out.
  try {
    const { syncPendingOrfeoEmails } = await import("./orfeo-mail-sync.server");
    const emailSync = await syncPendingOrfeoEmails(supabase, conn);
    counts["gmail_messages"] = emailSync.synced;
    errors.push(...emailSync.errors.map((message) => `gmail_messages: ${message}`));
  } catch (e) { errors.push(`gmail_messages: ${(e as Error).message}`); }
  const save = async (resource: string, items: Record<string, any>[]) => {
    const now = new Date().toISOString();
    for (let i = 0; i < items.length; i += 500) {
      const slice = items.slice(i, i + 500).filter((it) => it["pk"] != null);
      const prepared = resource === "structure" ? await mergeStructureDetails(supabase, conn.user_id, slice) : slice;
      const rows = prepared.map((it) => ({
        user_id: conn.user_id, connection_id: conn.id, resource, external_id: String(it["pk"]), label: labelOf(it), data: it, synced_at: now,
      }));
      const { error } = await supabase.from("orfeo_records").upsert(rows, { onConflict: "user_id,resource,external_id" });
      if (error) throw new Error(error.message);
    }
    counts[resource] = items.length;
  };
  for (const r of QUICK_FILTERED) {
    try {
      const items = await orfeoAll(conn, `/api/${r}/?page_size=1000&update_date__gt=${encodeURIComponent(mark)}`);
      await save(r, items);
      for (const it of items) { const u = String((it as any).update_date ?? ""); if (u > newMark) newMark = u; }
    } catch (e) { errors.push(`${r}: ${(e as Error).message}`); }
  }
  try { await save("task", await orfeoAll(conn, "/api/task/?page_size=1000")); } catch (e) { errors.push(`task: ${(e as Error).message}`); }
  try {
    const items = await orfeoAll(conn, "/api/note/?page_size=1000");
    await reconcileOrfeoNotes(supabase, conn.user_id, conn.id, items);
    counts['note'] = items.length;
  } catch (e) { errors.push(`note: ${(e as Error).message}`); }
  try {
    const d = await syncOrfeoStructureDetailsBatch(supabase, conn, { limit: 40 });
    counts["structure_details"] = d.updated;
  } catch (e) { errors.push(`structure_details: ${(e as Error).message}`); }
  const changed = QUICK_FILTERED.some((r) => (counts[r] ?? 0) > 0);
  let imported = 0;
  if (changed) {
    try { imported = (await importOrfeoContacts(supabase, conn.user_id, conn.id, conn, "Orfeo (nouveaux)")).imported; } catch (e) { errors.push(`contacts: ${(e as Error).message}`); }
    try { await enrichFromOrfeo(supabase, conn.user_id, conn.id, null); } catch (e) { errors.push(`crm: ${(e as Error).message}`); }
  }
  await supabase.from("api_connections").update({ quick_sync_mark: newMark, quick_sync_at: new Date().toISOString() }).eq("id", conn.id);
  return { counts, imported, errors };
}

export async function quickSyncAllOrfeo(supabase: any) {
  const { data } = await supabase.from("api_connections")
    .select("id, user_id, base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext, quick_sync_mark")
    .eq("provider", "orfeo").not("secret_ciphertext", "is", null);
  const out = [];
  for (const c of data ?? []) out.push({ id: c.id, ...(await quickSyncOrfeoConnection(supabase, c)) });
  return out;
}
