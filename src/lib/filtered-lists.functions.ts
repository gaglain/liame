import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  ContactFilterRulesSchema,
  extractStructureMeta,
  matchesContactFilters,
  type ContactFilterRules,
  type FilterableContact,
  type OrfeoStructureMeta,
} from "@/lib/contact-filters";

async function loadContactsAndStructures(supabase: any, userId: string) {
  const contacts: FilterableContact[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("contacts")
      .select("id, email, status, first_name, last_name, phone, tags, custom_fields")
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    contacts.push(...((data ?? []) as FilterableContact[]));
    if (!data || data.length < 1000) break;
  }

  const structures = new Map<string, OrfeoStructureMeta>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("orfeo_records")
      .select("external_id, data")
      .eq("user_id", userId)
      .eq("resource", "structure")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      structures.set(String(row.external_id), extractStructureMeta(row.data));
    }
    if (!data || data.length < 1000) break;
  }

  return { contacts, structures };
}

function structureFor(contact: FilterableContact, structures: Map<string, OrfeoStructureMeta>) {
  const cf =
    contact.custom_fields && typeof contact.custom_fields === "object"
      ? (contact.custom_fields as Record<string, unknown>)
      : {};
  const sid = cf["orfeo_structure_id"];
  return sid ? structures.get(String(sid)) ?? null : null;
}

export const getListFilterOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ contacts, structures }, { data: cats }, { data: otags }, { count: detailsSynced }] = await Promise.all([
      loadContactsAndStructures(supabase, userId),
      supabase
        .from("orfeo_records")
        .select("label")
        .eq("user_id", userId)
        .eq("resource", "entitycategory")
        .order("label", { ascending: true }),
      supabase
        .from("orfeo_records")
        .select("label")
        .eq("user_id", userId)
        .eq("resource", "entitytag")
        .order("label", { ascending: true }),
      supabase
        .from("orfeo_records")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("resource", "structure")
        .not("data->>_detail_synced", "is", null),
    ]);

    const regions = new Set<string>();
    const departments = new Set<string>();
    const countries = new Set<string>();
    let withPeriods = 0;

    for (const c of contacts) {
      const cf =
        c.custom_fields && typeof c.custom_fields === "object"
          ? (c.custom_fields as Record<string, unknown>)
          : {};
      if (typeof cf["region"] === "string" && cf["region"].trim()) regions.add(cf["region"].trim());
      if (typeof cf["departement"] === "string" && cf["departement"].trim()) departments.add(cf["departement"].trim());
      if (typeof cf["pays"] === "string" && cf["pays"].trim()) countries.add(cf["pays"].trim());
      const st = structureFor(c, structures);
      if (st && st.periods.length > 0) withPeriods += 1;
    }

    const sortFr = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b, "fr"));
    return {
      regions: sortFr(regions),
      departments: sortFr(departments),
      countries: sortFr(countries),
      orfeoCategories: (cats ?? []).map((r) => r.label).filter(Boolean),
      orfeoTags: (otags ?? []).map((r) => r.label).filter(Boolean),
      totalContacts: contacts.length,
      withPeriodsCount: withPeriods,
      structuresTotal: structures.size,
      structuresSynced: detailsSynced ?? 0,
    };
  });

export const previewFilteredContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ContactFilterRulesSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { contacts, structures } = await loadContactsAndStructures(context.supabase, context.userId);
    const matched: {
      id: string;
      email: string;
      name: string;
      structure: string;
      postal: string;
      city: string;
      periods: number[];
      category: string;
      tags: string[];
      status: string;
    }[] = [];

    let total = 0;
    for (const c of contacts) {
      const st = structureFor(c, structures);
      if (!matchesContactFilters(c, data, st)) continue;
      total += 1;
      if (matched.length < 25) {
        const cf =
          c.custom_fields && typeof c.custom_fields === "object"
            ? (c.custom_fields as Record<string, unknown>)
            : {};
        matched.push({
          id: c.id,
          email: c.email,
          name: [c.first_name, c.last_name].filter(Boolean).join(" "),
          structure: (typeof cf["structure"] === "string" && cf["structure"]) || st?.name || c.tags?.[0] || "",
          postal: (typeof cf["code_postal"] === "string" && cf["code_postal"]) || st?.zipcode || "",
          city: (typeof cf["ville"] === "string" && cf["ville"]) || st?.city || "",
          periods: st?.periods ?? [],
          category: st?.category ?? "",
          tags: st?.tags ?? [],
          status: c.status,
        });
      }
    }

    return { total, sample: matched };
  });

export const createFilteredList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(80),
        rules: ContactFilterRulesSchema,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { contacts, structures } = await loadContactsAndStructures(supabase, userId);
    const ids = contacts
      .filter((c) => matchesContactFilters(c, data.rules, structureFor(c, structures)))
      .map((c) => c.id);

    const { data: list, error } = await supabase
      .from("contact_lists")
      .insert({
        user_id: userId,
        name: data.name,
        filter_rules: data.rules as unknown as never,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500).map((contactId) => ({
        list_id: list.id,
        contact_id: contactId,
        user_id: userId,
      }));
      const { error: insErr } = await supabase.from("contact_list_members").insert(chunk);
      if (insErr) throw new Error(insErr.message);
    }

    return { id: list.id, count: ids.length };
  });

export const refreshFilteredList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: list, error } = await supabase
      .from("contact_lists")
      .select("id, filter_rules")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !list?.filter_rules) throw new Error("Cette liste n'a pas de filtres enregistrés");

    const rules: ContactFilterRules = ContactFilterRulesSchema.parse(list.filter_rules);
    const { contacts, structures } = await loadContactsAndStructures(supabase, userId);
    const ids = contacts
      .filter((c) => matchesContactFilters(c, rules, structureFor(c, structures)))
      .map((c) => c.id);

    await supabase.from("contact_list_members").delete().eq("list_id", data.id).eq("user_id", userId);
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500).map((contactId) => ({
        list_id: data.id,
        contact_id: contactId,
        user_id: userId,
      }));
      const { error: insErr } = await supabase.from("contact_list_members").insert(chunk);
      if (insErr) throw new Error(insErr.message);
    }
    return { count: ids.length };
  });

export const syncOrfeoCategoriesBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: conn } = await supabaseAdmin
      .from("api_connections")
      .select("id, user_id, base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
      .eq("user_id", context.userId)
      .eq("provider", "orfeo")
      .not("secret_ciphertext", "is", null)
      .limit(1)
      .maybeSingle();
    if (!conn) throw new Error("Aucune connexion Orfeo configurée");
    const { syncOrfeoStructureDetailsBatch } = await import("@/lib/orfeo-structure-details.server");
    return syncOrfeoStructureDetailsBatch(supabaseAdmin, conn, { limit: 80 });
  });