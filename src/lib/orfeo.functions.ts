import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { ORFEO_NOTE_EDIT_ERROR, orfeoNotePath } from "./orfeo-note-rules";
import { buildTaskFicheResolver, matchOrfeoUser, matchesOrfeoTaskSearch, normalizeOrfeoTaskTargetType, resolveOrfeoPatchContentType, resolveOrfeoTaskTarget, type OrfeoTaskTarget, type OrfeoUserRef } from "./orfeo-task-rules";

/**
 * Features built on synced Orfeo data (orfeo_records): places of contacts,
 * tour dates for the calendar, and pushing suppressions back to Orfeo.
 */

type Rec = { id: string; resource: string; external_id: string; label: string; data: Record<string, unknown> };

async function loadRecords(supabase: any, userId: string): Promise<Rec[]> {
  const all: Rec[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase
      .from("orfeo_records")
      .select("id, resource, external_id, label, data")
      .eq("user_id", userId)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...((data ?? []) as Rec[]));
    if (!data || data.length < 1000) break;
  }
  return all;
}

/** Flatten nested objects one level deep: { address: { city } } → address.city */
function flat(obj: Record<string, unknown>, prefix = "", out: Record<string, unknown> = {}, depth = 0) {
  for (const [k, v] of Object.entries(obj ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v) && depth < 2) flat(v as Record<string, unknown>, key, out, depth + 1);
    else out[key] = v;
  }
  return out;
}

function pick(f: Record<string, unknown>, patterns: RegExp[]): string {
  for (const p of patterns) {
    for (const [k, v] of Object.entries(f)) {
      const leaf = k.split(".").pop()!.toLowerCase();
      if (p.test(leaf) && (typeof v === "string" || typeof v === "number") && String(v).trim()) return String(v).trim();
    }
  }
  return "";
}

const CITY = [/^(city|ville|town|commune|locality)$/, /city|ville/];
const POSTAL = [/^(postal_?code|zip(_?code)?|code_?postal|cp|postcode)$/, /postal|zip/];
const REGION = [/^(region|région|state|province)$/, /region/];
const DEPT = [/^(department|departement|département|dept)$/, /depart/];
const COUNTRY = [/^(country|pays)$/, /country|pays/];
const PLACE = [/^(venue|lieu|place|structure|organization|organisation|company|societe|société)(_name)?$/, /venue|lieu|structure|organi/];

function emailsIn(f: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const v of Object.values(f)) {
    if (typeof v === "string" && /^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(v.trim())) out.push(v.trim().toLowerCase());
  }
  return out;
}

export const getContactPlaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const records = await loadRecords(supabase, userId);
    const byEmail = new Map<string, { city: string; postal: string; region: string; dept: string; country: string; place: string; orfeoId: string; resource: string }>();
    for (const r of records) {
      const f = flat(r.data);
      const info = {
        city: pick(f, CITY),
        postal: pick(f, POSTAL),
        region: pick(f, REGION),
        dept: pick(f, DEPT),
        country: pick(f, COUNTRY),
        place: pick(f, PLACE),
        orfeoId: r.external_id,
        resource: r.resource,
      };
      if (!info.dept && /^\d{5}$/.test(info.postal)) info.dept = info.postal.slice(0, 2);
      for (const e of emailsIn(f)) if (!byEmail.has(e)) byEmail.set(e, info);
    }

    const contacts: { id: string; email: string; first_name: string | null; last_name: string | null; status: string; custom_fields: unknown }[] = [];
    for (let from = 0; from < 200000; from += 1000) {
      const { data, error } = await supabase
        .from("contacts")
        .select("id, email, first_name, last_name, status, custom_fields")
        .eq("user_id", userId)
        .order("id")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      contacts.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }

    return {
      contacts: contacts.map((c) => {
        const cf = flat((c.custom_fields as Record<string, unknown>) ?? {});
        const o = byEmail.get(c.email);
        const city = pick(cf, CITY) || o?.city || "";
        const postal = pick(cf, POSTAL) || o?.postal || "";
        let dept = pick(cf, DEPT) || o?.dept || "";
        if (!dept && /^\d{5}$/.test(postal)) dept = postal.slice(0, 2);
        return {
          id: c.id,
          email: c.email,
          name: [c.first_name, c.last_name].filter(Boolean).join(" "),
          status: c.status,
          city,
          postal,
          dept,
          region: pick(cf, REGION) || o?.region || "",
          country: pick(cf, COUNTRY) || o?.country || "",
          place: [pick(cf, PLACE), o?.place ?? ""].find((v) => v && !/^\d+$/.test(v)) ?? "",
          inOrfeo: Boolean(o),
        };
      }),
    };
  });

const DATE_KEYS = /^(date|date_?debut|date_?start|start|start_?date|starts_?at|begin|debut|date_?representation|datetime|day|jour)$/i;

export const getOrfeoTourDates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: z.number().int().min(1).max(400) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const records = await loadRecords(context.supabase, context.userId);
    const start = data.from;
    const endD = new Date(`${data.from}T00:00:00Z`);
    endD.setUTCDate(endD.getUTCDate() + data.days);
    const end = endD.toISOString().slice(0, 10);
    const events: { date: string; time: string; label: string; resource: string; place: string; city: string }[] = [];
    for (const r of records) {
      const f = flat(r.data);
      for (const [k, v] of Object.entries(f)) {
        const leaf = k.split(".").pop()!;
        if (!DATE_KEYS.test(leaf) || typeof v !== "string") continue;
        const m = v.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
        if (!m) continue;
        const day = m[1]!;
        if (day < start || day >= end) continue;
        events.push({ date: day, time: m[2] ?? "", label: r.label, resource: r.resource, place: pick(f, PLACE), city: pick(f, CITY) });
        break;
      }
    }
    events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return { events: events.slice(0, 2000) };
  });

/** Unsubscribed / invalid addresses, matched to their Orfeo record when known. */
export const getSuppressions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const map = new Map<string, string>();
    const { data: invalid } = await supabase
      .from("contacts")
      .select("email")
      .eq("user_id", userId)
      .eq("status", "invalid")
      .limit(50000);
    for (const c of invalid ?? []) map.set(c.email, "invalid");
    const { data: unsub } = await supabase
      .from("campaign_recipients")
      .select("email, status")
      .eq("user_id", userId)
      .in("status", ["unsubscribed", "bounced", "complained"])
      .limit(50000);
    for (const r of unsub ?? []) map.set(r.email.toLowerCase(), r.status);

    const records = await loadRecords(supabase, userId);
    const owner = new Map<string, { resource: string; id: string }>();
    for (const r of records) for (const e of emailsIn(flat(r.data))) if (!owner.has(e)) owner.set(e, { resource: r.resource, id: r.external_id });

    return {
      items: [...map.entries()].map(([email, reason]) => ({
        email,
        reason,
        orfeoResource: owner.get(email)?.resource ?? null,
        orfeoId: owner.get(email)?.id ?? null,
      })),
    };
  });

/**
 * Write the suppression back to Orfeo: PATCH /api/<resource>/<id>/ with the
 * JSON body chosen by the user (Orfeo field names vary by account).
 */
export const pushSuppressionsToOrfeo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        connectionId: z.string().uuid(),
        bodyUnsubscribed: z.string().max(2000),
        bodyInvalid: z.string().max(2000),
        items: z
          .array(z.object({ email: z.string(), reason: z.string(), orfeoResource: z.string(), orfeoId: z.string() }))
          .max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: connection } = await context.supabase
      .from("api_connections")
      .select("base_url, auth_scheme, auth_header, secret_ciphertext")
      .eq("id", data.connectionId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!connection) throw new Error("connection_not_found");
    const parse = (s: string) => {
      try {
        return JSON.parse(s) as Record<string, unknown>;
      } catch {
        throw new Error("Corps JSON invalide");
      }
    };
    const bodyU = parse(data.bodyUnsubscribed);
    const bodyI = parse(data.bodyInvalid);
    const { decryptSecret } = await import("./mailboxCrypto.server");
    const token = connection.secret_ciphertext ? decryptSecret(connection.secret_ciphertext) : "";
    const origin = new URL(connection.base_url).origin;

    let ok = 0;
    const errors: string[] = [];
    for (const it of data.items) {
      const url = new URL(`${origin}/api/${encodeURIComponent(it.orfeoResource)}/${encodeURIComponent(it.orfeoId)}/`);
      const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
      if (connection.auth_scheme === "token") headers["Authorization"] = `Token ${token}`;
      else if (connection.auth_scheme === "api_key_header") headers[connection.auth_header || "X-Api-Key"] = token;
      else if (connection.auth_scheme === "query") url.searchParams.set("api_key", token);
      else headers["Authorization"] = `Bearer ${token}`;
      const init = {
        method: "PATCH",
        headers,
        body: JSON.stringify(it.reason === "invalid" || it.reason === "bounced" ? bodyI : bodyU),
      };
      let res = await fetch(url, init);
      for (let a = 0; res.status === 429 && a < 8; a++) {
        const ra = Number(res.headers.get("retry-after"));
        await new Promise((r) => setTimeout(r, Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 + 300 : 1500 * (a + 1), 15000)));
        res = await fetch(url, init);
      }
      if (res.ok) ok++;
      else {
        const t = (await res.text()).slice(0, 200).replace(/<[^>]+>/g, " ");
        if (errors.length < 5) errors.push(`${it.email} : ${res.status} ${res.status === 403 ? "accès refusé par Orfeo (droit d'écriture manquant)" : t}`);
      }
    }
    return { ok, failed: data.items.length - ok, errors };
  });

/* ------------------------------------------------------------------ *
 * Two-way sync: tasks & notes on a CRM contact, manual full sync.
 * ------------------------------------------------------------------ */

async function orfeoConn(supabase: any, userId: string) {
  const { data } = await supabase.from("api_connections")
    .select("id, user_id, base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext, last_sync_at, last_error")
    .eq("user_id", userId).eq("provider", "orfeo").order("created_at").limit(1).maybeSingle();
  if (!data) throw new Error("Aucune connexion Orfeo");
  return data;
}

async function orfeoWrite(conn: any, method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) {
  const { callConnection, shortReason } = await import("./integrations.functions");
  const r = await callConnection(conn, `${new URL(conn.base_url).origin}${path}`, "token", undefined, { method, body, maxRetries: 6, timeoutMs: 15000 });
  if (!r.ok) {
    if (r.status === 429) throw new Error("Orfeo ralentit temporairement les requêtes. Patientez quelques secondes puis réessayez.");
    const why = r.status === 403 ? "votre clé Orfeo n'a pas le droit de modifier" : shortReason(r.status, r.text);
    throw new Error(`Orfeo a refusé (${r.status}) : ${why}`);
  }
  return JSON.parse(r.text || "{}") as Record<string, any>;
}

function contactObjectIds(c: { custom_fields: any }) {
  const cf = (c.custom_fields ?? {}) as Record<string, string>;
  const person = cf["orfeo_person_id"] || cf["orfeo_id"] || "";
  const structure = cf["orfeo_structure_id"] || "";
  return { person, structure, ids: [...new Set([person, structure].filter(Boolean))] };
}

export const getContactOrfeoActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ contactId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: c } = await supabase.from("contacts").select("custom_fields").eq("id", data.contactId).eq("user_id", userId).maybeSingle();
    if (!c) throw new Error("Contact introuvable");
    const { person, structure, ids } = contactObjectIds(c);
    if (!ids.length) return { linked: false, person, structure, tasks: [], notes: [] };
    const { data: recs, error } = await supabase.from("orfeo_records")
      .select("resource, external_id, data").eq("user_id", userId).in("resource", ["task", "note"])
      .in("data->>object_id", ids).limit(500);
    if (error) throw new Error(error.message);
    const rows = (recs ?? []) as { resource: string; external_id: string; data: any }[];
    const tasks = rows.filter((r) => r.resource === "task").map((r) => ({
      id: r.external_id, title: String(r.data.title ?? ""), done: Boolean(r.data.done), due_date: r.data.due_date ?? null,
      assigned: r.data.assigned_to?.display_name ?? null, by: r.data.created_by?.display_name ?? null,
      targetType: String(r.data.content_type ?? "").toLowerCase() === "entity" && structure && String(r.data.object_id ?? "") === structure
        ? ("structure" as const)
        : normalizeOrfeoTaskTargetType(r.data.content_type),
    })).sort((a, b) => Number(a.done) - Number(b.done) || String(b.due_date ?? "").localeCompare(String(a.due_date ?? "")));
    const notes = rows.filter((r) => r.resource === "note").map((r) => ({
      id: r.external_id, content: String(r.data.content ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim(),
      date: r.data.creation_date ?? null, by: r.data.created_by?.display_name ?? null,
    })).sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
    return { linked: true, person, structure, tasks, notes };
  });

async function storeRecord(supabase: any, userId: string, connId: string, resource: string, it: Record<string, any>) {
  if (it['pk'] == null) throw new Error("Orfeo a répondu sans identifiant ; relancez la synchronisation avant de réessayer.");
  const { error } = await supabase.from("orfeo_records").upsert({
    user_id: userId, connection_id: connId, resource, external_id: String(it["pk"]),
    label: String(it["title"] ?? it["content"] ?? it["pk"]).slice(0, 300), data: it, synced_at: new Date().toISOString(),
  }, { onConflict: "user_id,resource,external_id" });
  if (error) throw new Error("Enregistré dans Orfeo, mais la copie Liame n'a pas été actualisée. Relancez la synchronisation, sans recréer cet élément.");
}

export const addOrfeoTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    contactId: z.string().uuid(), title: z.string().trim().min(1).max(250),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    target: z.enum(["structure", "contact"]).optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: c } = await supabase.from("contacts").select("custom_fields").eq("id", data.contactId).eq("user_id", userId).maybeSingle();
    if (!c) throw new Error("Contact introuvable");
    const { person, structure } = contactObjectIds(c);
    const link = resolveOrfeoTaskTarget({ person, structure }, data.target);
    const conn = await orfeoConn(supabase, userId);
    const { data: prof } = await supabase.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
    const author = (prof?.full_name || prof?.email || "").trim();
    const created = await orfeoWrite(conn, "POST", "/api/task/", {
      // Orfeo requires a due date; default to today when none is given.
      // Orfeo credits the API key owner, so sign the title with the real author.
      title: (author ? `[${author}] ${data.title}` : data.title).slice(0, 250), due_date: data.dueDate ?? new Date().toISOString().slice(0, 10), done: false,
      content_type: link.content_type, object_id: link.object_id,
    });
    await storeRecord(supabase, userId, conn.id, "task", created);
    return { ok: true };
  });

/** Create one distinct Orfeo task per selected contact and keep each mirrored row in sync. */
export const addOrfeoTasksBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    contactIds: z.array(z.string().uuid()).min(1),
    title: z.string().trim().min(1).max(220),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    target: z.enum(["structure", "contact"]).default("structure"),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const contactIds = [...new Set(data.contactIds)];
    const contacts: { id: string; email: string; custom_fields: unknown }[] = [];
    for (let from = 0; from < contactIds.length; from += 200) {
      const { data: rows, error } = await supabase.from("contacts").select("id, email, custom_fields")
        .eq("user_id", userId).in("id", contactIds.slice(from, from + 200));
      if (error) throw new Error(error.message);
      contacts.push(...(rows ?? []));
    }
    const byId = new Map(contacts.map((contact) => [contact.id, contact]));
    const conn = await orfeoConn(supabase, userId);
    const { data: prof } = await supabase.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
    const author = (prof?.full_name || prof?.email || "").trim();
    let created = 0;
    const failed: { contactId: string; email: string; error: string }[] = [];
    for (const contactId of contactIds) {
      const contact = byId.get(contactId);
      try {
        if (!contact) throw new Error("Contact introuvable");
        const link = resolveOrfeoTaskTarget(contactObjectIds(contact), data.target);
        const task = await orfeoWrite(conn, "POST", "/api/task/", {
          title: (author ? `[${author}] ${data.title}` : data.title).slice(0, 250),
          due_date: data.dueDate, done: false,
          content_type: link.content_type, object_id: link.object_id,
        });
        await storeRecord(supabase, userId, conn.id, "task", task);
        created += 1;
      } catch (error) {
        failed.push({ contactId, email: contact?.email ?? contactId, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return { created, failed };
  });

export const setOrfeoTaskDone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ taskId: z.string().regex(/^\d+$/), done: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const conn = await orfeoConn(supabase, userId);
    const link = await recordLink(supabase, userId, "task", data.taskId).catch(() => null);
    const payload = link ? { ...link, done: data.done } : { done: data.done };
    const updated = await orfeoWrite(conn, "PATCH", `/api/task/${data.taskId}/`, payload);
    await storeRecord(supabase, userId, conn.id, "task", updated);
    return { ok: true };
  });

export const addOrfeoNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ contactId: z.string().uuid(), content: z.string().trim().min(1).max(4000) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: c } = await supabase.from("contacts").select("custom_fields").eq("id", data.contactId).eq("user_id", userId).maybeSingle();
    if (!c) throw new Error("Contact introuvable");
    const { person, structure } = contactObjectIds(c);
    const objectId = Number(structure || person);
    if ((!structure && !person) || !Number.isFinite(objectId)) throw new Error("Ce contact n'est pas relié à Orfeo");
    const conn = await orfeoConn(supabase, userId);
    const { data: prof } = await supabase.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
    const author = (prof?.full_name || prof?.email || "").trim();
    const text = author ? `[${author}] ${data.content}` : data.content;
    const created = await orfeoWrite(conn, "POST", "/api/note/", {
      content: text.replace(/[<>&]/g, (m) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[m]!),
      content_type: structure ? "structure" : "contact", object_id: objectId,
    });
    await storeRecord(supabase, userId, conn.id, "note", created);
    return { ok: true };
  });

export const runOrfeoSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const conn = await orfeoConn(context.supabase, context.userId);
    const { syncOrfeoConnection } = await import("./orfeo-sync.server");
    return syncOrfeoConnection(context.supabase, conn);
  });

export const getOrfeoSyncStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try { const c = await orfeoConn(context.supabase, context.userId); return { connected: true, last_sync_at: c.last_sync_at as string | null, last_error: c.last_error as string | null }; }
    catch { return { connected: false, last_sync_at: null, last_error: null }; }
  });

/** Orfeo requires the linked object on every task/note update. */
async function recordLink(supabase: any, userId: string, resource: string, id: string) {
  const { data } = await supabase.from("orfeo_records").select("data").eq("user_id", userId).eq("resource", resource).eq("external_id", id).maybeSingle();
  const d = (data?.data ?? {}) as Record<string, any>;
  if (d["object_id"] == null) throw new Error("Élément Orfeo introuvable, relancez la synchronisation");
  const rawType = String(d["content_type"] ?? "").trim().toLowerCase();
  let resolvedKind: OrfeoTaskTarget | null = null;
  if (!rawType || rawType === "entity" || rawType === "person") {
    const { data: targets } = await supabase
      .from("orfeo_records")
      .select("resource")
      .eq("user_id", userId)
      .in("resource", ["structure", "person"])
      .eq("external_id", String(d["object_id"]))
      .limit(2);
    const resList = (targets ?? []).map((t: { resource: string }) => t.resource);
    if (resList.includes("structure")) resolvedKind = "structure";
    else if (resList.includes("person")) resolvedKind = "contact";
  }
  return { object_id: d["object_id"], content_type: resolveOrfeoPatchContentType(d["content_type"], resolvedKind) };
}

export const updateOrfeoTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    taskId: z.string().regex(/^\d+$/), title: z.string().trim().min(1).max(250),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const conn = await orfeoConn(supabase, userId);
    const link = await recordLink(supabase, userId, "task", data.taskId);
    const updated = await orfeoWrite(conn, "PATCH", `/api/task/${data.taskId}/`, { ...link, title: data.title, due_date: data.dueDate });
    await storeRecord(supabase, userId, conn.id, "task", updated);
    return { ok: true };
  });

export const updateOrfeoNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ noteId: z.string().regex(/^\d+$/), content: z.string().trim().min(1).max(4000) }).parse(i))
  .handler(async () => {
    throw new Error(ORFEO_NOTE_EDIT_ERROR);
  });

/** List Orfeo tasks linked to structures or contacts for the global CRM view. */
export const listOrfeoTasks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    done: z.boolean().default(false),
    assignee: z.string().max(40).default("me"),
    search: z.string().max(120).optional(),
    limit: z.number().int().min(1).max(300).default(150),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: profile }, { data: senders }, { data: userRecs }] = await Promise.all([
      supabase.from("profiles").select("full_name, email").eq("id", userId).maybeSingle(),
      supabase.from("mailboxes").select("from_email").eq("user_id", userId),
      supabase.from("orfeo_records").select("external_id, data").eq("user_id", userId).eq("resource", "user").limit(200),
    ]);
    const rawRows: { external_id: string; data: any }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await supabase.from("orfeo_records")
        .select("external_id, data").eq("user_id", userId).eq("resource", "task")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      if (!page?.length) break;
      rawRows.push(...(page as { external_id: string; data: any }[]));
      if (page.length < 1000) break;
    }
    const linked = rawRows
      .map((r) => {
        const rawContentType = String(r.data?.content_type ?? "").toLowerCase();
        const targetType = normalizeOrfeoTaskTargetType(rawContentType);
        const objectId = r.data?.object_id != null ? String(r.data.object_id) : "";
        return {
          id: r.external_id,
          title: String(r.data?.title ?? ""),
          done: Boolean(r.data?.done),
          due_date: (r.data?.due_date as string | null) ?? null,
          assigned: (r.data?.assigned_to?.display_name as string | null) ?? null,
          assignedPk: r.data?.assigned_to?.pk != null ? String(r.data.assigned_to.pk) : null,
          by: (r.data?.created_by?.display_name as string | null) ?? null,
          targetType,
          isAmbiguousEntity: rawContentType === "entity",
          objectId,
          fallbackName: (r.data?.structure_person?.structure as string | null) ?? null,
        };
      })
      .filter((t) => (t.targetType === "structure" || t.targetType === "contact") && t.objectId);

    const userMap = new Map<string, OrfeoUserRef>();
    for (const u of (userRecs ?? []) as { external_id: string; data: any }[]) {
      const name = String(u.data?.display_name ?? "").trim();
      if (name) userMap.set(u.external_id, { pk: u.external_id, name, email: u.data?.email ?? null });
    }
    const assigneesMap = new Map<string, string>();
    for (const t of linked) {
      if (t.assignedPk && t.assigned) {
        assigneesMap.set(t.assignedPk, t.assigned);
        if (!userMap.has(t.assignedPk)) userMap.set(t.assignedPk, { pk: t.assignedPk, name: t.assigned });
      }
    }
    const emails = [
      profile?.email ?? "",
      ...((senders ?? []) as { from_email: string | null }[]).map((s) => s.from_email ?? ""),
    ].filter(Boolean);
    const matchedOrfeoUser = matchOrfeoUser({ fullName: profile?.full_name ?? null, emails }, [...userMap.values()]);
    const assignees = [...assigneesMap.entries()]
      .map(([pk, name]) => ({ pk, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));

    const scoped =
      data.assignee === "all"
        ? linked
        : data.assignee === "me"
          ? matchedOrfeoUser
            ? linked.filter((t) => t.assignedPk === matchedOrfeoUser.pk)
            : []
          : linked.filter((t) => t.assignedPk === data.assignee);

    const todoCount = scoped.filter((t) => !t.done).length;
    const doneCount = scoped.length - todoCount;
    const byState = scoped.filter((t) => t.done === data.done);

    // Resolve structure/person names from orfeo_records in batches.
    const structIds = [...new Set(byState.filter((t) => t.targetType === "structure" || t.isAmbiguousEntity).map((t) => t.objectId))];
    const personIds = [...new Set(byState.filter((t) => t.targetType === "contact").map((t) => t.objectId))];
    const labels = new Map<string, string>();
    const loadLabels = async (resource: "structure" | "person", ids: string[]) => {
      for (let i = 0; i < ids.length; i += 400) {
        const { data: recs } = await supabase.from("orfeo_records")
          .select("external_id, label").eq("user_id", userId).eq("resource", resource)
          .in("external_id", ids.slice(i, i + 400));
        for (const r of (recs ?? []) as { external_id: string; label: string | null }[]) {
          if (r.label) labels.set(`${resource}:${r.external_id}`, r.label);
        }
      }
    };
    await Promise.all([loadLabels("structure", structIds), loadLabels("person", personIds)]);

    const enriched = byState.map((t) => {
      const resolvedTarget = t.isAmbiguousEntity && labels.has(`structure:${t.objectId}`) ? ("structure" as const) : t.targetType;
      return {
        ...t,
        targetType: resolvedTarget,
        entityName: labels.get(`${resolvedTarget === "structure" ? "structure" : "person"}:${t.objectId}`) ?? t.fallbackName ?? null,
      };
    });
    const q = (data.search ?? "").trim();
    const filtered = q ? enriched.filter((t) => matchesOrfeoTaskSearch(t, q)) : enriched;
    filtered.sort((a, b) => {
      const da = a.due_date ?? (data.done ? "" : "9999-12-31");
      const db = b.due_date ?? (data.done ? "" : "9999-12-31");
      return data.done ? db.localeCompare(da) : da.localeCompare(db);
    });

    const slice = filtered.slice(0, data.limit);
    const sliceStructIds = [...new Set(slice.filter((t) => t.targetType === "structure").map((t) => t.objectId))];
    const slicePersonIds = [...new Set(slice.filter((t) => t.targetType === "contact").map((t) => t.objectId))];
    // Structure ↔ person links let a task reach a fiche even when its own object has no Liame contact.
    const inChunks = async <T,>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: unknown }>) => {
      const out: T[] = [];
      for (let i = 0; i < ids.length; i += 300) out.push(...(((await run(ids.slice(i, i + 300))).data ?? []) as T[]));
      return out;
    };
    type LinkRow = { data: { person?: unknown; structure?: unknown } };
    const linkRows = [
      ...(await inChunks<LinkRow>(sliceStructIds, (ids) => supabase.from("orfeo_records").select("data").eq("user_id", userId).eq("resource", "structureperson").in("data->>structure", ids).limit(1000))),
      ...(await inChunks<LinkRow>(slicePersonIds, (ids) => supabase.from("orfeo_records").select("data").eq("user_id", userId).eq("resource", "structureperson").in("data->>person", ids).limit(1000))),
    ];
    const links = linkRows
      .map((r) => ({ person: String(r.data?.person ?? ""), structure: String(r.data?.structure ?? "") }))
      .filter((l) => l.person && l.structure);
    const candidateIds = [...new Set([...sliceStructIds, ...slicePersonIds, ...links.flatMap((l) => [l.person, l.structure])])];
    type ContactRow = { id: string; email: string | null; first_name: string | null; last_name: string | null; custom_fields: any };
    const contactRows = new Map<string, ContactRow>();
    for (const field of ["orfeo_structure_id", "orfeo_person_id", "orfeo_id"]) {
      const found = await inChunks<ContactRow>(candidateIds, (ids) => supabase.from("contacts").select("id, email, first_name, last_name, custom_fields").eq("user_id", userId).in(`custom_fields->>${field}`, ids).order("id").limit(1000));
      for (const c of found) contactRows.set(c.id, c);
    }
    const resolveFiche = buildTaskFicheResolver(
      [...contactRows.values()].map((c) => ({
        id: c.id,
        email: c.email ?? null,
        name: [c.first_name, c.last_name].filter(Boolean).join(" ").trim() || null,
        structure: typeof c.custom_fields?.structure === "string" && c.custom_fields.structure ? (c.custom_fields.structure as string) : null,
        orfeoStructureId: String(c.custom_fields?.orfeo_structure_id ?? ""),
        orfeoPersonId: String(c.custom_fields?.orfeo_person_id ?? ""),
        orfeoId: String(c.custom_fields?.orfeo_id ?? ""),
      })),
      links,
    );

    return {
      tasks: slice.map((t) => {
        const linkedContact = t.targetType === "structure" || t.targetType === "contact" ? resolveFiche(t.targetType, t.objectId) : null;
        return {
          id: t.id,
          title: t.title,
          done: t.done,
          due_date: t.due_date,
          assigned: t.assigned,
          by: t.by,
          targetType: t.targetType as "structure" | "contact",
          objectId: t.objectId,
          entityName: t.entityName,
          structureName: t.targetType === "structure" ? (t.entityName ?? linkedContact?.structure ?? null) : (linkedContact?.structure ?? t.fallbackName ?? null),
          contactName: t.targetType === "contact" ? (t.entityName ?? linkedContact?.name ?? null) : (linkedContact?.name ?? null),
          contactId: linkedContact?.id ?? null,
          contactEmail: linkedContact?.email ?? null,
        };
      }),
      total: filtered.length,
      todoCount,
      doneCount,
      hasMore: filtered.length > slice.length,
      matchedOrfeoUser: matchedOrfeoUser ? { pk: matchedOrfeoUser.pk, name: matchedOrfeoUser.name } : null,
      assignees,
    };
  });

/** Read-only fiche of an Orfeo structure or person that has no Liame contact yet. */
export const getOrfeoEntityCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ objectId: z.string().regex(/^\d+$/), kind: z.enum(["structure", "contact"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const resource = data.kind === "structure" ? "structure" : "person";
    const own = () => supabase.from("orfeo_records").select("external_id, data").eq("user_id", userId);
    const [{ data: rec }, { data: infos }, { data: linkRecs }, { data: activity }] = await Promise.all([
      own().eq("resource", resource).eq("external_id", data.objectId).maybeSingle(),
      own().eq("resource", "entitycontactinfo").eq("data->>entity", data.objectId).limit(100),
      own().eq("resource", "structureperson").eq(data.kind === "structure" ? "data->>structure" : "data->>person", data.objectId).limit(200),
      own().in("resource", ["task", "note"]).eq("data->>object_id", data.objectId).limit(300).select("resource, external_id, data"),
    ]);
    if (!rec) throw new Error("Fiche Orfeo introuvable, relancez la synchronisation");
    const d = (rec.data ?? {}) as Record<string, any>;
    const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const name = data.kind === "structure" ? text(d["name"]) : [text(d["first_name"]), text(d["last_name"])].filter(Boolean).join(" ");
    const address = [text(d["address1"]), text(d["address2"]), [text(d["zipcode"]), text(d["city"])].filter(Boolean).join(" ")].filter(Boolean);
    const links = ((linkRecs ?? []) as { data: Record<string, any> }[]).map((l) => l.data ?? {});
    const otherIds = [...new Set(links.map((l) => String(l[data.kind === "structure" ? "person" : "structure"] ?? "")).filter(Boolean))];
    const otherResource = data.kind === "structure" ? "person" : "structure";
    const [{ data: others }, { data: contacts }] = await Promise.all([
      otherIds.length ? own().eq("resource", otherResource).in("external_id", otherIds.slice(0, 200)) : Promise.resolve({ data: [] as any[] }),
      otherIds.length
        ? supabase.from("contacts").select("id, custom_fields").eq("user_id", userId)
            .in(data.kind === "structure" ? "custom_fields->>orfeo_person_id" : "custom_fields->>orfeo_structure_id", otherIds.slice(0, 200)).limit(500)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const otherName = new Map<string, string>();
    for (const o of (others ?? []) as { external_id: string; data: Record<string, any> }[]) {
      otherName.set(o.external_id, data.kind === "structure"
        ? [text(o.data?.["first_name"]), text(o.data?.["last_name"])].filter(Boolean).join(" ")
        : text(o.data?.["name"]));
    }
    const contactOf = new Map<string, string>();
    for (const c of (contacts ?? []) as { id: string; custom_fields: any }[]) {
      const k = String(c.custom_fields?.[data.kind === "structure" ? "orfeo_person_id" : "orfeo_structure_id"] ?? "");
      if (k && !contactOf.has(k)) contactOf.set(k, c.id);
    }
    const infoOf = (rows: any[]) => rows.map((x) => ({ type: text(x?.["type"]), value: text(x?.["value"]) })).filter((x) => x.value);
    const strip = (h: string) => h.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
    const acts = (activity ?? []) as unknown as { resource: string; external_id: string; data: Record<string, any> }[];
    return {
      name: name || (data.kind === "structure" ? "Structure" : "Contact"),
      kind: data.kind,
      address,
      infos: infoOf(((infos ?? []) as { data: any }[]).map((x) => x.data)),
      related: links.map((l) => {
        const id = String(l[data.kind === "structure" ? "person" : "structure"] ?? "");
        return { id, name: otherName.get(id) || "—", title: text(l["title"]), contactId: contactOf.get(id) ?? null, infos: infoOf(Array.isArray(l["contact_infos"]) ? l["contact_infos"] : []) };
      }).filter((r) => r.id),
      tasks: acts.filter((a) => a.resource === "task").map((a) => ({ id: a.external_id, title: text(a.data?.["title"]), done: Boolean(a.data?.["done"]), due: (a.data?.["due_date"] as string | null) ?? null }))
        .sort((x, y) => Number(x.done) - Number(y.done) || String(y.due ?? "").localeCompare(String(x.due ?? ""))),
      notes: acts.filter((a) => a.resource === "note").map((a) => ({ id: a.external_id, content: strip(String(a.data?.["content"] ?? "")), date: (a.data?.["creation_date"] as string | null) ?? null, by: (a.data?.["created_by"]?.["display_name"] as string | null) ?? null }))
        .sort((x, y) => String(y.date ?? "").localeCompare(String(x.date ?? ""))),
    };
  });

export const deleteOrfeoTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ taskId: z.string().regex(/^\d+$/) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const conn = await orfeoConn(supabase, userId);
    const { data: record, error } = await supabase.from("orfeo_records")
      .select("id").eq("user_id", userId).eq("connection_id", conn.id)
      .eq("resource", "task").eq("external_id", data.taskId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!record) throw new Error("Tâche Orfeo introuvable");
    await orfeoWrite(conn, "DELETE", `/api/task/${data.taskId}/`);
    const { error: removalError } = await supabase.from("orfeo_records").delete()
      .eq("id", record.id).eq("user_id", userId);
    if (removalError) throw new Error("Tâche supprimée dans Orfeo ; relancez la synchronisation pour actualiser Liame.");
    return { ok: true };
  });

export const deleteOrfeoNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ noteId: z.string().regex(/^\d+$/) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const conn = await orfeoConn(supabase, userId);
    const { data: record, error } = await supabase.from("orfeo_records")
      .select("id").eq("user_id", userId).eq("connection_id", conn.id)
      .eq("resource", "note").eq("external_id", data.noteId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!record) throw new Error("Note Orfeo introuvable");
    await orfeoWrite(conn, "DELETE", orfeoNotePath(data.noteId));
    const { error: removalError } = await supabase.from("orfeo_records").delete()
      .eq("id", record.id).eq("user_id", userId);
    if (removalError) throw new Error("Note supprimée dans Orfeo ; relancez la synchronisation pour actualiser Liame.");
    return { ok: true };
  });

/** Edit a contact in the app and push the same change to its Orfeo person/structure. */
export const updateContactEverywhere = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    contactId: z.string().uuid(),
    first_name: z.string().trim().max(120), last_name: z.string().trim().max(120), phone: z.string().trim().max(40),
    structure: z.string().trim().max(200), address: z.string().trim().max(250), zipcode: z.string().trim().max(20), city: z.string().trim().max(120),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: c } = await supabase.from("contacts").select("custom_fields, tags").eq("id", data.contactId).eq("user_id", userId).maybeSingle();
    if (!c) throw new Error("Contact introuvable");
    const cf = { ...((c.custom_fields ?? {}) as Record<string, any>) };
    if (data.structure) cf["structure"] = data.structure;
    cf["adresse"] = data.address; cf["code_postal"] = data.zipcode; cf["ville"] = data.city;
    const tags = data.structure ? [data.structure, ...((c.tags ?? []) as string[]).slice(1)] : (c.tags ?? []);
    const { error } = await supabase.from("contacts").update({
      first_name: data.first_name || null, last_name: data.last_name || null, phone: data.phone || null, custom_fields: cf, tags,
    }).eq("id", data.contactId);
    if (error) throw new Error(error.message);

    const { person, structure } = contactObjectIds(c);
    const orfeo: string[] = []; const failed: string[] = [];
    if (!person && !structure) return { orfeo, failed, linked: false };
    const conn = await orfeoConn(supabase, userId);
    const tryWrite = async (what: string, fn: () => Promise<void>) => { try { await fn(); orfeo.push(what); } catch (e) { failed.push(`${what} : ${(e as Error).message}`); } };
    if (person) {
      await tryWrite("personne", async () => {
        const u = await orfeoWrite(conn, "PATCH", `/api/person/${person}/`, { first_name: data.first_name, last_name: data.last_name, address1: data.address, zipcode: data.zipcode, city: data.city });
        await storeRecord(supabase, userId, conn.id, "person", u);
      });
      if (data.phone) await tryWrite("téléphone", async () => {
        const { data: rec } = await supabase.from("orfeo_records").select("external_id").eq("user_id", userId).eq("resource", "entitycontactinfo")
          .eq("data->>entity", person).eq("data->>type", "phone").limit(1).maybeSingle();
        const u = rec
          ? await orfeoWrite(conn, "PATCH", `/api/entitycontactinfo/${rec.external_id}/`, { value: data.phone })
          : await orfeoWrite(conn, "POST", "/api/entitycontactinfo/", { type: "phone", value: data.phone, entity: Number(person) });
        await storeRecord(supabase, userId, conn.id, "entitycontactinfo", u);
      });
    }
    if (structure && data.structure) await tryWrite("structure", async () => {
      const u = await orfeoWrite(conn, "PATCH", `/api/structure/${structure}/`, { name: data.structure, ...(person ? {} : { address1: data.address, zipcode: data.zipcode, city: data.city }) });
      await storeRecord(supabase, userId, conn.id, "structure", u);
    });
    return { orfeo, failed, linked: true };
  });

/** Create a show in Orfeo (optionally under an existing artist/ensemble) and mirror it locally. */
export const createOrfeoSpectacle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({
    name: z.string().trim().min(1).max(200),
    ensembleRecordId: z.string().uuid().nullable().default(null),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const conn = await orfeoConn(supabase, userId);
    let ensemble: number | undefined;
    if (data.ensembleRecordId) {
      const { data: e } = await supabase.from("orfeo_records").select("external_id").eq("id", data.ensembleRecordId)
        .eq("user_id", userId).eq("resource", "ensemble").maybeSingle();
      if (!e) throw new Error("Artiste introuvable");
      ensemble = Number(e.external_id);
    }
    const created = await orfeoWrite(conn, "POST", "/api/spectacle/", { name: data.name, ...(ensemble ? { ensemble } : {}) });
    await storeRecord(supabase, userId, conn.id, "spectacle", { ...created, title: created['name'] ?? data.name });
    return { ok: true };
  });
