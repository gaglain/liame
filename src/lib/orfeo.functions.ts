import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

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
