import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Two directions of integration:
 *  - api_connections: this app calls an external tool (Orfeo, any custom API)
 *    to pull contacts in.
 *  - api_keys: external tools (Orfeo, Make, Zapier…) call this app's public API
 *    to push contacts in. Only the hash is stored; the key is shown once.
 */

const ConnectionInput = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().max(120).default(""),
  provider: z.enum(["orfeo", "custom"]).default("custom"),
  baseUrl: z.string().trim().url().max(400),
  contactsPath: z.string().trim().max(400).default(""),
  authScheme: z.enum(["bearer", "token", "api_key_header", "query"]).default("bearer"),
  authHeader: z.string().trim().max(80).default("Authorization"),
  /** Token / API key. Empty string keeps the stored one. */
  secret: z.string().max(500).default(""),
});

export const getIntegrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: connections }, { data: keys }] = await Promise.all([
      context.supabase
        .from("api_connections")
        .select(
          "id, label, provider, base_url, contacts_path, auth_scheme, auth_header, status, last_error, last_sync_at, imported_count, created_at",
        )
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("api_keys")
        .select("id, label, key_prefix, last_used_at, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }),
    ]);
    return { connections: connections ?? [], keys: keys ?? [] };
  });

export const saveIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ConnectionInput.parse(input))
  .handler(async ({ data, context }) => {
    let ciphertext: string | undefined;
    if (data.secret.trim()) {
      const { encryptSecret } = await import("./mailboxCrypto.server");
      ciphertext = encryptSecret(data.secret.trim());
    }

    const row = {
      user_id: context.userId,
      label: data.label || new URL(data.baseUrl).hostname,
      provider: data.provider,
      base_url: data.baseUrl.replace(/\/+$/, ""),
      contacts_path: data.contactsPath,
      auth_scheme: data.authScheme,
      auth_header: data.authHeader || "Authorization",
      status: "pending",
      last_error: null,
      updated_at: new Date().toISOString(),
      ...(ciphertext ? { secret_ciphertext: ciphertext } : {}),
    };

    if (data.id) {
      const { error } = await context.supabase
        .from("api_connections")
        .update(row)
        .eq("id", data.id)
        .eq("user_id", context.userId);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }

    const { data: inserted, error } = await context.supabase
      .from("api_connections")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted.id };
  });

export const deleteIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("api_connections")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ------------------------------------------------------------------ *
 * Calling the external API
 * ------------------------------------------------------------------ */

export type Connection = {
  base_url: string;
  contacts_path: string;
  auth_scheme: string;
  auth_header: string;
  secret_ciphertext: string | null;
};

type AuthScheme = "bearer" | "token" | "api_key_header" | "query";

const AUTH_SCHEMES: AuthScheme[] = ["bearer", "token", "api_key_header", "query"];

export async function callConnection(connection: Connection, path: string, scheme?: AuthScheme, header?: string, init?: { method: string; body?: unknown; maxRetries?: number; timeoutMs?: number }) {
  const { decryptSecret } = await import("./mailboxCrypto.server");
  const token = connection.secret_ciphertext ? decryptSecret(connection.secret_ciphertext) : "";
  const url = new URL(
    path.startsWith("http") ? path : `${connection.base_url}/${path.replace(/^\/+/, "")}`,
  );
  const headers: Record<string, string> = { Accept: "application/json" };
  const used = scheme ?? ((connection.auth_scheme as AuthScheme) || "bearer");
  const headerName = header || connection.auth_header || "X-Api-Key";

  if (token) {
    if (used === "bearer") headers["Authorization"] = `Bearer ${token}`;
    else if (used === "token") headers["Authorization"] = `Token ${token}`;
    else if (used === "api_key_header") headers[headerName] = token;
    else url.searchParams.set("api_key", token);
  }

  const req: RequestInit = { headers };
  if (init) {
    req.method = init.method;
    if (init.body !== undefined) { headers["Content-Type"] = "application/json"; req.body = JSON.stringify(init.body); }
    if (init.timeoutMs) req.signal = AbortSignal.timeout(init.timeoutMs);
  }
  const maxRetries = init?.maxRetries ?? 8;
  let response = await fetch(url, req);
  for (let attempt = 0; response.status === 429 && attempt < maxRetries; attempt++) {
    const ra = Number(response.headers.get("retry-after"));
    const wait = Number.isFinite(ra) && ra > 0 ? ra * 1000 + 300 : 1500 * (attempt + 1);
    await new Promise((r) => setTimeout(r, Math.min(wait, 15000)));
    response = await fetch(url, init?.timeoutMs ? { ...req, signal: AbortSignal.timeout(init.timeoutMs) } : req);
  }
  const text = await response.text();
  return {
    ok: response.ok,
    status: response.status,
    text,
    // Servers advertise the expected scheme here (e.g. "Token", "Bearer").
    authenticate: response.headers.get("www-authenticate") ?? "",
  };
}

/** Paths commonly exposing contacts, tried when the user left the field empty. */
const CANDIDATE_PATHS = [
  "/api/contact/",
  "/api/person/",
  "/api/contacts/",
  "/api/contacts",
  "/api/v1/contacts",
  "/api/v1/contacts/",
  "/api/clients/",
  "/api/customers/",
];

function parseJson(text: string): unknown | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Never surface raw HTML pages (login screens, tracking scripts) to the user. */
export function shortReason(status: number, text: string): string {
  const trimmed = text.trim();
  const isHtml = trimmed.startsWith("<") || /<html/i.test(trimmed.slice(0, 200));
  if (status === 404) return "introuvable";
  if (isHtml) return "page web au lieu de données";
  // Prefer the API's own message: it distinguishes a bad key from a bad scheme.
  const payload = parseJson(trimmed);
  const message =
    payload && typeof payload === "object"
      ? String(
          (payload as Record<string, unknown>)["detail"] ??
            (payload as Record<string, unknown>)["message"] ??
            (payload as Record<string, unknown>)["error"] ??
            "",
        )
      : "";
  if (message) return message.slice(0, 160);
  if (status === 401 || status === 403) return "clé refusée par le service";
  return trimmed.slice(0, 120) || `HTTP ${status}`;
}

function schemeLabel(scheme: AuthScheme, header: string) {
  if (scheme === "bearer") return "Bearer";
  if (scheme === "token") return "Token";
  if (scheme === "api_key_header") return header || "X-Api-Key";
  return "api_key en paramètre";
}

/**
 * Fetch the contacts endpoint, discovering the path when it was not provided.
 * A 401/403 means the path exists but the key is presented the wrong way, so
 * every authentication style is retried on that path before moving on.
 * Only a JSON response counts as a working endpoint.
 */
async function fetchContacts(connection: Connection, preferred?: string) {
  // Without a stored key every call comes back as "credentials not provided":
  // say so plainly instead of listing failed paths.
  if (!connection.secret_ciphertext) {
    return {
      payload: null as unknown,
      path: "",
      scheme: ((connection.auth_scheme as AuthScheme) || "token") as AuthScheme,
      header: connection.auth_header,
      detail:
        "Aucune clé n'est enregistrée pour cette connexion. Ressaisissez la clé Orfeo dans le champ « Clé / jeton », puis enregistrez la connexion avant de la tester.",
    };
  }

  const paths = [preferred, connection.contacts_path]
    .map((p) => (p ?? "").trim())
    .filter((p) => p.length > 0);
  const tried = paths.length > 0 ? paths : CANDIDATE_PATHS;

  const configured = ((connection.auth_scheme as AuthScheme) || "bearer") as AuthScheme;
  const headerCandidates = [
    ...new Set([connection.auth_header || "X-Api-Key", "X-Api-Key", "X-API-KEY", "Api-Key", "apikey"]),
  ].filter((h) => h.toLowerCase() !== "authorization");

  const attempts: string[] = [];

  nextPath: for (const path of tried) {
    let schemes: AuthScheme[] = [configured, ...AUTH_SCHEMES.filter((s) => s !== configured)];
    let advertised = "";

    for (let i = 0; i < schemes.length; i++) {
      const scheme = schemes[i]!;
      const headers = scheme === "api_key_header" ? headerCandidates : [connection.auth_header || ""];
      for (const header of headers) {
        let result: Awaited<ReturnType<typeof callConnection>>;
        try {
          result = await callConnection(connection, path, scheme, header);
        } catch (error) {
          attempts.push(`${path} : ${error instanceof Error ? error.message : "requête échouée"}`);
          continue nextPath;
        }
        if (result.status === 404) {
          attempts.push(`${path} : introuvable`);
          continue nextPath;
        }
        // A 403 means the key was accepted but the account may not read this
        // resource: retrying other keys/styles would only hide the real cause.
        if (result.status === 403) {
          return {
            payload: null as unknown,
            path,
            scheme,
            header,
            detail:
              `Votre clé est reconnue, mais l'outil refuse l'accès à ${path} : ` +
              `${shortReason(result.status, result.text)} ` +
              `Demandez les droits de lecture des contacts pour cette clé dans l'outil.`,
          };
        }
        if (!result.ok) {
          const word = result.authenticate.trim().split(/[\s,]/)[0]?.toLowerCase() ?? "";
          if (word && !advertised) {
            advertised = word;
            const expected: AuthScheme | null =
              word === "token" ? "token" : word === "bearer" ? "bearer" : null;
            // The service says which style it wants: stop guessing the others.
            if (expected) {
              const alreadyTried = scheme === expected;
              attempts.push(
                `${path} (${schemeLabel(expected, header)}) : ${shortReason(result.status, result.text)}`,
              );
              if (alreadyTried) continue nextPath;
              schemes = [expected];
              i = -1;
              break;
            }
          }
          attempts.push(`${path} (${schemeLabel(scheme, header)}) : ${shortReason(result.status, result.text)}`);
          continue;
        }
        const payload = parseJson(result.text);
        if (payload === null) {
          attempts.push(`${path} : page web au lieu de données`);
          continue nextPath;
        }
        return {
          payload,
          path,
          scheme,
          header: scheme === "api_key_header" ? header : connection.auth_header || "Authorization",
          detail: `OK — ${path} (${schemeLabel(scheme, header)})`,
        };
      }
    }
  }
  const detail =
    `Aucun endpoint de contacts trouvé. Essais : ${attempts.join(" ; ")}. ` +
    `Indiquez le chemin exact des contacts de votre outil et vérifiez la clé.`;
  return {
    payload: null as unknown,
    path: "",
    scheme: configured,
    header: connection.auth_header,
    detail,
  };
}


export const testIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: connection } = await supabase
      .from("api_connections")
      .select("base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!connection) throw new Error("connection_not_found");

    const found = await fetchContacts(connection);
    const ok = found.payload !== null;

    await supabase
      .from("api_connections")
      .update({
        status: ok ? "connected" : "error",
        last_error: ok ? null : found.detail.slice(0, 500),
        // Remember the working path so importing uses it straight away.
        ...(ok && found.path && !connection.contacts_path ? { contacts_path: found.path } : {}),
        ...(ok ? { auth_scheme: found.scheme, auth_header: found.header || "Authorization" } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", userId);

    return { ok, detail: found.detail };
  });

/** Recursively collect every email-looking string in an API payload. */
function collectEmails(value: unknown, found: Set<string>, depth = 0) {
  if (depth > 6 || found.size > 20000) return;
  if (typeof value === "string") {
    const match = value.trim().toLowerCase();
    if (/^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(match)) found.add(match);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectEmails(item, found, depth + 1);
    return;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) collectEmails(item, found, depth + 1);
  }
}


/** Fetch every page of an Orfeo list endpoint (Django REST pagination). */
export async function orfeoAll(connection: Connection, path: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let next: string | null = `${new URL(connection.base_url).origin}${path}`;
  for (let page = 0; next && page < 300; page++) {
    const r = await callConnection(connection, next, "token");
    if (!r.ok) throw new Error(shortReason(r.status, r.text));
    const payload = parseJson(r.text) as { results?: Record<string, unknown>[]; next?: string | null } | null;
    if (!payload) throw new Error("Réponse Orfeo illisible");
    out.push(...(payload.results ?? []));
    next = payload.next ?? null;
  }
  if (next) throw new Error("Synchronisation Orfeo incomplète : trop de pages, aucune suppression effectuée");
  return out;
}

/**
 * Orfeo keeps emails in a separate resource (entitycontactinfo, type=mail)
 * linked to the contact by `entity`; the contact list itself has no email.
 */
export async function importOrfeoContacts(
  supabase: any,
  userId: string,
  connectionId: string,
  connection: Connection,
  listName?: string,
  options: { enrich?: boolean } = {},
) {
  const [people, mails] = await Promise.all([
    orfeoAll(connection, "/api/contact/?page_size=1000"),
    orfeoAll(connection, "/api/entitycontactinfo/?type=mail&page_size=1000"),
  ]);
  const byId = new Map<string, Record<string, unknown>>();
  for (const p of people) byId.set(String(p["pk"]), p);

  const rows = new Map<string, Record<string, unknown>>();
  for (const m of mails) {
    const email = String(m["value"] ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(email) || rows.has(email)) continue;
    const person = byId.get(String(m["entity"] ?? ""));
    const sc = m["structure_contact"] as { structure?: string } | null;
    const structures = (person?.["structures"] as string[] | undefined) ?? (sc?.structure ? [sc.structure] : []);
    rows.set(email, {
      user_id: userId,
      email,
      status: "unknown",
      in_crm: false,
      first_name: (person?.["first_name"] as string) || null,
      last_name: (person?.["last_name"] as string) || null,
      tags: structures.slice(0, 10),
      custom_fields: {
        orfeo_id: String(m["entity"] ?? ""),
        ...(structures[0] ? { structure: structures[0] } : {}),
      },
    });
  }
  const all = [...rows.values()];
  if (all.length === 0) return { imported: 0, skipped: 0, listId: null };

  const known = new Set<string>();
  const emails = [...rows.keys()];
  for (let i = 0; i < emails.length; i += 500) {
    const { data: existing } = await supabase
      .from("contacts")
      .select("email")
      .eq("user_id", userId)
      .in("email", emails.slice(i, i + 500));
    for (const c of existing ?? []) known.add(c.email);
  }
  const fresh = all.filter((r) => !known.has(r["email"] as string));

  let listId: string | null = null;
  if (fresh.length > 0) {
    const { data: list, error } = await supabase
      .from("contact_lists")
      .insert({ user_id: userId, name: listName || `Orfeo ${new Date().toISOString().slice(0, 10)}` })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    listId = list.id;
    for (let i = 0; i < fresh.length; i += 500) {
      const { error: insertError } = await supabase
        .from("contacts")
        .upsert(fresh.slice(i, i + 500).map((r) => ({ ...r, list_id: listId })), { onConflict: "user_id,email", ignoreDuplicates: true });
      if (insertError) throw new Error(insertError.message);
    }
  }

  await supabase
    .from("api_connections")
    .update({
      status: "connected",
      last_error: null,
      auth_scheme: "token",
      last_sync_at: new Date().toISOString(),
      imported_count: fresh.length,
      updated_at: new Date().toISOString(),
    })
    .eq("id", connectionId)
    .eq("user_id", userId);

  let enriched = 0;
  if (options.enrich !== false) {
    try { enriched = (await enrichFromOrfeo(supabase, userId, connectionId, connection)).updated; } catch { /* optional */ }
  }
  return { imported: fresh.length, skipped: all.length - fresh.length, listId, enriched };
}

/** Pull contacts from the connected tool into a new list. */
export const importFromIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        path: z.string().trim().max(400).optional(),
        listName: z.string().trim().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: connection } = await supabase
      .from("api_connections")
      .select("base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!connection) throw new Error("connection_not_found");

    if (/orfeoapp\.com/i.test(connection.base_url) && !data.path) {
      return importOrfeoContacts(supabase, userId, data.id, connection, data.listName);
    }

    const endpoint = await fetchContacts(connection, data.path);
    if (endpoint.payload === null) {
      await supabase
        .from("api_connections")
        .update({ status: "error", last_error: endpoint.detail.slice(0, 500), updated_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("user_id", userId);
      throw new Error(endpoint.detail);
    }

    const found = new Set<string>();
    collectEmails(endpoint.payload, found);
    const emails = [...found];
    if (emails.length === 0) return { imported: 0, skipped: 0 };

    const { data: existing } = await supabase
      .from("contacts")
      .select("email")
      .eq("user_id", userId)
      .in("email", emails.slice(0, 5000));
    const known = new Set((existing ?? []).map((c) => c.email));
    const fresh = emails.filter((e) => !known.has(e));

    let listId: string | null = null;
    if (fresh.length > 0) {
      const { data: list, error } = await supabase
        .from("contact_lists")
        .insert({ user_id: userId, name: data.listName || `Import API ${new Date().toISOString().slice(0, 10)}` })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      listId = list.id;

      const rows = fresh.map((email) => ({
        user_id: userId,
        list_id: listId,
        email,
        status: "unknown",
        in_crm: false,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error: insertError } = await supabase
          .from("contacts")
          .upsert(rows.slice(i, i + 500), { onConflict: "user_id,email", ignoreDuplicates: true });
        if (insertError) throw new Error(insertError.message);
      }
    }

    await supabase
      .from("api_connections")
      .update({
        status: "connected",
        last_error: null,
        ...(endpoint.path && !connection.contacts_path ? { contacts_path: endpoint.path } : {}),
        auth_scheme: endpoint.scheme,
        auth_header: endpoint.header || "Authorization",
        last_sync_at: new Date().toISOString(),
        imported_count: fresh.length,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", userId);

    return { imported: fresh.length, skipped: emails.length - fresh.length, listId };
  });

/* ------------------------------------------------------------------ *
 * Keys for other tools calling this app
 * ------------------------------------------------------------------ */

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ label: z.string().trim().max(120).default("") }).parse(input))
  .handler(async ({ data, context }) => {
    const { randomBytes, createHash } = await import("node:crypto");
    const key = `inb_${randomBytes(24).toString("hex")}`;
    const hash = createHash("sha256").update(key).digest("hex");

    const { error } = await context.supabase.from("api_keys").insert({
      user_id: context.userId,
      label: data.label || "API key",
      key_prefix: key.slice(0, 12),
      key_hash: hash,
    });
    if (error) throw new Error(error.message);
    // Shown once, never retrievable afterwards.
    return { key };
  });

export const deleteApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("api_keys")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Read-only explorer: GET any resource of a connected tool with the stored key.
 * Paths are confined to the connection's own host. Without a path, the API root
 * is read (Django REST APIs such as Orfeo list every available resource there).
 */
export const exploreIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), path: z.string().trim().max(1000).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: connection } = await supabase
      .from("api_connections")
      .select("base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!connection) throw new Error("connection_not_found");
    const base = new URL(connection.base_url);
    let path = data.path || "/api/";
    if (path.startsWith("http")) {
      const u = new URL(path);
      if (u.host !== base.host) throw new Error("Adresse en dehors de l'outil connecté");
      path = u.pathname + u.search;
    }
    const target = `${base.origin}/${path.replace(/^\/+/, "")}`;
    const r = await callConnection(connection, target);
    const payload = parseJson(r.text);
    if (!r.ok || payload === null) {
      return { ok: false as const, status: r.status, error: shortReason(r.status, r.text), path };
    }
    return { ok: true as const, status: r.status, path, json: JSON.stringify(payload).slice(0, 2_000_000) };
  });

/** Copy every page of an Orfeo resource into the app (orfeo_records). */
export const syncOrfeoResource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), path: z.string().trim().min(1).max(1000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: connection } = await supabase
      .from("api_connections")
      .select("base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!connection) throw new Error("connection_not_found");
    const base = new URL(connection.base_url);
    const start = data.path.startsWith("http") ? new URL(data.path) : new URL(data.path, base.origin);
    start.search = "";
    const resource = start.pathname.replace(/^\/api\//, "").replace(/\/+$/, "").split("/")[0] || "root";
    if (resource === "note") {
      if (start.pathname !== "/api/note/") throw new Error("Synchronisez la rubrique complète /api/note/");
      const items = await orfeoAll(connection, "/api/note/?page_size=1000");
      const { reconcileOrfeoNotes } = await import("./orfeo-notes-sync");
      await reconcileOrfeoNotes(supabase, userId, data.id, items);
      return { resource, total: items.length };
    }
    let next: string | null = start.toString();
    let total = 0;
    for (let page = 0; next && page < 500; page++) {
      const u = new URL(next);
      if (u.host !== base.host) break;
      const r = await callConnection(connection, u.toString());
      const payload = parseJson(r.text) as { results?: unknown[]; next?: string | null } | unknown[] | null;
      if (!r.ok || !payload) throw new Error(shortReason(r.status, r.text));
      const items = (Array.isArray(payload) ? payload : payload.results ?? []) as Record<string, unknown>[];
      next = Array.isArray(payload) ? null : payload.next ?? null;
      const rows = items
        .filter((it) => it && (it["id"] ?? it["pk"] ?? it["url"]) !== undefined)
        .map((it) => ({
          user_id: userId,
          connection_id: data.id,
          resource,
          external_id: String(it["id"] ?? it["pk"] ?? it["url"]),
          label: String(it["name"] ?? it["title"] ?? it["label"] ?? it["nom"] ?? it["titre"] ?? it["email"] ?? it["id"] ?? "").slice(0, 300),
          data: it as never,
          synced_at: new Date().toISOString(),
        }));
      if (rows.length) {
        if (resource === "structure") {
          const pks = rows.map((row) => row.external_id);
          const { data: prevRows } = await supabase
            .from("orfeo_records")
            .select("external_id, data")
            .eq("user_id", userId)
            .eq("resource", "structure")
            .in("external_id", pks);
          const prevMap = new Map(
            (prevRows ?? []).map((pr) => [String(pr.external_id), pr.data as Record<string, unknown>]),
          );
          for (const row of rows) {
            const prev = prevMap.get(row.external_id);
            const cur = row.data as unknown as Record<string, unknown>;
            if (prev?.["_detail_synced"]) {
              const unchanged = !cur["update_date"] || prev["update_date"] === cur["update_date"];
              row.data = {
                ...cur,
                category: cur["category"] ?? prev["category"] ?? null,
                tags: cur["tags"] ?? prev["tags"] ?? [],
                ...(unchanged ? { _detail_synced: prev["_detail_synced"] } : {}),
              } as never;
            }
          }
        }
        const { error } = await supabase.from("orfeo_records").upsert(rows, { onConflict: "user_id,resource,external_id" });
        if (error) throw new Error(error.message);
        total += rows.length;
      }
    }
    return { resource, total };
  });

export const listOrfeoRecords = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const all: { id: string; resource: string; label: string; synced_at: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await context.supabase
        .from("orfeo_records")
        .select("id, resource, label, synced_at")
        .eq("user_id", context.userId)
        .order("resource")
        .order("label")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      all.push(...(data ?? []));
      if (!data || data.length < 1000 || all.length >= 20000) break;
    }
    return { records: all };
  });

/**
 * Link synced Orfeo records together (person ↔ structure ↔ contact infos ↔
 * region/department/country) and write the result onto each CRM contact.
 */
export async function enrichFromOrfeo(supabase: any, userId: string, connectionId: string, connection: Connection | null) {
  const recs: { resource: string; external_id: string; data: any }[] = [];
  for (let from = 0; from < 200000; from += 1000) {
    const { data, error } = await supabase
      .from("orfeo_records")
      .select("resource, external_id, data")
      .eq("user_id", userId)
      .in("resource", ["person", "structure", "structureperson", "entitycontactinfo", "region", "department", "country", "project", "planning_event"])
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    recs.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const by = (r: string) => new Map(recs.filter((x) => x.resource === r).map((x) => [String(x.data?.pk ?? x.external_id), x.data]));
  const persons = by("person");
  const structures = by("structure");
  const links = by("structureperson");
  const regions = by("region");
  const depts = by("department");
  const countries = by("country");

  // Structures: live fetch when possible, plus places embedded in projects / dates.
  if (connection) {
    try {
      const live = await orfeoAll(connection, "/api/structure/?page_size=1000");
      for (const s of live) structures.set(String(s["pk"]), s as any);
      for (let i = 0; i < live.length; i += 500) {
        await supabase.from("orfeo_records").upsert(
          live.slice(i, i + 500).map((s) => ({
            user_id: userId, connection_id: connectionId, resource: "structure", external_id: String(s["pk"]),
            label: String(s["name"] ?? s["pk"]).slice(0, 200), data: s, synced_at: new Date().toISOString(),
          })),
          { onConflict: "user_id,resource,external_id" },
        );
      }
    } catch { /* key may lack access: fall back to embedded places */ }
  }
  for (const r of recs) {
    if ((r.resource === "project" || r.resource === "planning_event") && r.data?.place?.pk) {
      const k = String(r.data.place.pk);
      if (!structures.has(k)) structures.set(k, r.data.place);
    }
  }
  // Person → structure links from structureperson records.
  const personLink = new Map<string, any>();
  for (const l of links.values()) if (l.person && !personLink.has(String(l.person))) personLink.set(String(l.person), l);

  const name = (m: Map<string, any>, id: unknown) => (id == null ? "" : String(m.get(String(id))?.name ?? ""));
  const info = new Map<string, { person?: any; structure?: any; title?: string | undefined; phone?: string | undefined }>();
  const phones = new Map<string, string>();
  for (const r of recs) {
    if (r.resource !== "entitycontactinfo" || r.data?.type !== "phone") continue;
    const k = r.data.structure_contact ? `sc:${r.data.structure_contact}` : `e:${r.data.entity}`;
    if (!phones.has(k)) phones.set(k, String(r.data.value ?? ""));
  }
  const addMail = (email: string, v: { person?: any; structure?: any; title?: string | undefined; phone?: string | undefined }) => {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@.]+\.[^\s@]{2,}$/.test(e)) return;
    const cur = info.get(e);
    if (!cur || (!cur.structure && v.structure) || (!cur.person && v.person)) info.set(e, { ...cur, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x)) });
  };
  for (const r of recs) {
    if (r.resource !== "entitycontactinfo" || r.data?.type !== "mail") continue;
    const d = r.data;
    if (d.structure_contact) {
      const l = links.get(String(d.structure_contact));
      addMail(String(d.value ?? ""), {
        person: l ? persons.get(String(l.person)) : undefined,
        structure: l ? structures.get(String(l.structure)) : undefined,
        title: l?.title, phone: phones.get(`sc:${d.structure_contact}`) || (l ? phones.get(`e:${l.person}`) : undefined),
      });
    } else if (d.entity) {
      const id = String(d.entity);
      const person = persons.get(id);
      const l = personLink.get(id);
      const structure = structures.get(id) ?? (l ? structures.get(String(l.structure)) : undefined)
        ?? (person?.structures?.[0] ? structures.get(String(person.structures[0]?.pk ?? person.structures[0])) : undefined);
      addMail(String(d.value ?? ""), { person, structure, title: l?.title, phone: phones.get(`e:${id}`) });
    }
  }
  for (const s of structures.values()) {
    for (const ci of (s.contact_infos ?? []) as any[]) if (ci.type === "mail") addMail(String(ci.value ?? ""), { structure: s });
  }
  for (const l of links.values()) {
    for (const ci of (l.contact_infos ?? []) as any[]) {
      if (ci.type === "mail") addMail(String(ci.value ?? ""), { person: persons.get(String(l.person)), structure: structures.get(String(l.structure)), title: l.title });
    }
  }

  const emails = [...info.keys()];
  let updated = 0;
  for (let i = 0; i < emails.length; i += 300) {
    const { data: existing } = await supabase
      .from("contacts")
      .select("email, first_name, last_name, phone, tags, custom_fields")
      .eq("user_id", userId)
      .in("email", emails.slice(i, i + 300));
    const rows = (existing ?? []).map((c: any) => {
      const v = info.get(c.email)!;
      const s = v.structure ?? {};
      const p = v.person ?? {};
      const zip = String(s.zipcode ?? "");
      const extra: Record<string, string> = {
        orfeo_person_id: p.pk ? String(p.pk) : "",
        orfeo_structure_id: s.pk ? String(s.pk) : "",
        civilite: String(p.civility?.name ?? ""),
        fonction: String(v.title ?? ""),
        structure: String(s.name ?? ""),
        adresse: [s.address1, s.address2].filter(Boolean).join(", "),
        code_postal: zip,
        ville: String(s.city ?? ""),
        departement: name(depts, s.department_id) || (/^\d{5}$/.test(zip) ? zip.slice(0, 2) : ""),
        region: name(regions, s.region),
        pays: name(countries, s.country_id ?? s.country),
      };
      const clean = Object.fromEntries(Object.entries(extra).filter(([, x]) => x));
      const tags = [...new Set([...(c.tags ?? []).filter((t: string) => !/^\d+$/.test(t)), s.name, v.title].filter(Boolean))].slice(0, 20);
      return {
        user_id: userId,
        email: c.email,
        first_name: c.first_name || p.first_name || null,
        last_name: c.last_name || p.last_name || null,
        phone: c.phone || v.phone || null,
        tags,
        in_crm: true,
        custom_fields: { ...(c.custom_fields ?? {}), ...clean },
      };
    });
    if (rows.length) {
      const { error } = await supabase.from("contacts").upsert(rows, { onConflict: "user_id,email" });
      if (error) throw new Error(error.message);
      updated += rows.length;
    }
  }
  return { updated, structures: structures.size };
}

export const enrichOrfeoContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: connection } = await context.supabase
      .from("api_connections")
      .select("base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!connection) throw new Error("connection_not_found");
    return enrichFromOrfeo(context.supabase, context.userId, data.id, connection as Connection);
  });
