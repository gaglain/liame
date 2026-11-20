import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getLists = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: lists } = await supabase
      .from("contact_lists")
      .select("id, name, filter_rules, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    // The backend returns at most 1000 rows per request: read every page.
    const rows: { id: string; list_id: string | null; status: string; in_crm: boolean }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await supabase
        .from("contacts")
        .select("id, list_id, status, in_crm")
        .eq("user_id", userId)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      rows.push(...(page ?? []));
      if (!page || page.length < 1000) break;
    }

    // Also load multi-list memberships (filtered lists)
    const memberMap = new Map<string, Set<string>>();
    for (let from = 0; ; from += 1000) {
      const { data: mPage } = await supabase
        .from("contact_list_members")
        .select("list_id, contact_id")
        .eq("user_id", userId)
        .range(from, from + 999);
      for (const m of mPage ?? []) {
        let set = memberMap.get(m.list_id);
        if (!set) {
          set = new Set<string>();
          memberMap.set(m.list_id, set);
        }
        set.add(m.contact_id);
      }
      if (!mPage || mPage.length < 1000) break;
    }

    const byId = new Map(rows.map((r) => [r.id, r]));
    const summary = (lists ?? []).map((list) => {
      const extraIds = memberMap.get(list.id);
      const seen = new Set<string>();
      const own: typeof rows = [];
      for (const c of rows) {
        if (c.list_id === list.id) {
          seen.add(c.id);
          own.push(c);
        }
      }
      if (extraIds) {
        for (const cid of extraIds) {
          if (seen.has(cid)) continue;
          const row = byId.get(cid);
          if (row) own.push(row);
        }
      }
      return {
        ...list,
        isFiltered: Boolean(list.filter_rules),
        total: own.length,
        valid: own.filter((c) => c.status === "valid").length,
        risky: own.filter((c) => c.status === "risky").length,
        invalid: own.filter((c) => c.status === "invalid").length,
        inCrm: own.filter((c) => c.in_crm).length,
      };
    });

    return {
      lists: summary,
      unassigned: rows.filter((c) => !c.list_id).length,
    };
  });

export const createList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(1).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: list, error } = await context.supabase
      .from("contact_lists")
      .insert({ user_id: context.userId, name: data.name })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: list.id };
  });

export const renameList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("contact_lists")
      .update({ name: data.name })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Delete a list; its contacts are either detached or removed. */
export const deleteList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), deleteContacts: z.boolean().default(false) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    if (data.deleteContacts) {
      const { error } = await supabase.from("contacts").delete().eq("user_id", userId).eq("list_id", data.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from("contacts")
        .update({ list_id: null })
        .eq("user_id", userId)
        .eq("list_id", data.id);
      if (error) throw new Error(error.message);
    }

    const { error: listError } = await supabase
      .from("contact_lists")
      .delete()
      .eq("id", data.id)
      .eq("user_id", userId);
    if (listError) throw new Error(listError.message);
    return { ok: true };
  });

/** Remove every contact of a list without deleting the list itself. */
export const emptyList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), keepCrm: z.boolean().default(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await context.supabase
      .from("contact_list_members")
      .delete()
      .eq("user_id", context.userId)
      .eq("list_id", data.id);
    let query = context.supabase.from("contacts").delete().eq("user_id", context.userId).eq("list_id", data.id);
    if (data.keepCrm) query = query.eq("in_crm", false);
    const { data: deleted, error } = await query.select("id");
    if (error) throw new Error(error.message);
    return { deleted: deleted?.length ?? 0 };
  });

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

/** Import raw CSV/TXT content into a list (new or existing), skipping duplicates. */
export const importListCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        content: z.string().min(1).max(20000000),
        listId: z.string().uuid().optional(),
        listName: z.string().trim().min(1).max(80).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const emails = Array.from(
      new Set(
        data.content
          .split(/[\s,;"']+/)
          .map((token) => token.trim().toLowerCase())
          .filter((token) => EMAIL.test(token)),
      ),
    );

    if (emails.length === 0) return { imported: 0, skipped: 0, listId: data.listId ?? null };

    let listId = data.listId ?? null;
    if (!listId) {
      const { data: list, error } = await supabase
        .from("contact_lists")
        .insert({ user_id: userId, name: data.listName ?? "Import CSV" })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      listId = list.id;
    }

    const existing = new Set<string>();
    for (let i = 0; i < emails.length; i += 500) {
      const { data: found } = await supabase
        .from("contacts")
        .select("email")
        .eq("user_id", userId)
        .in("email", emails.slice(i, i + 500));
      for (const row of found ?? []) existing.add(row.email);
    }

    const fresh = emails.filter((email) => !existing.has(email));
    const rows = fresh.map((email) => ({
      user_id: userId,
      list_id: listId,
      email,
      status: "unknown" as const,
      score: 0,
      reason: "imported",
      is_disposable: false,
      is_role_account: false,
      mx_found: false,
      in_crm: false,
    }));

    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase
        .from("contacts")
        .upsert(rows.slice(i, i + 500), { onConflict: "user_id,email", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }

    return { imported: rows.length, skipped: emails.length - rows.length, listId };
  });

/** Custom field definitions available as CSV import targets. */
export const getImportFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("custom_fields")
      .select("key, label")
      .eq("user_id", context.userId)
      .order("label");
    return { fields: data ?? [] };
  });

const MappedInput = z.object({
  listId: z.string().uuid().optional(),
  listName: z.string().trim().min(1).max(80).optional(),
  newFields: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,40}$/), label: z.string().trim().min(1).max(80) })).max(100),
  rows: z
    .array(
      z.object({
        email: z.string().max(255),
        first_name: z.string().max(200).optional(),
        last_name: z.string().max(200).optional(),
        phone: z.string().max(60).optional(),
        tags: z.array(z.string().max(60)).max(50).optional(),
        custom: z.record(z.string(), z.string().max(2000)).optional(),
      }),
    )
    .max(200000),
});

/** Import CSV rows whose columns were mapped to contact fields or (new) custom fields. */
export const importMappedCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => MappedInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    if (data.newFields.length) {
      const { error } = await supabase.from("custom_fields").upsert(
        data.newFields.map((f) => ({ user_id: userId, key: f.key, label: f.label, field_type: "text" })),
        { onConflict: "user_id,key" },
      );
      if (error) throw new Error(error.message);
    }

    const byEmail = new Map<string, (typeof data.rows)[number]>();
    for (const r of data.rows) {
      const email = r.email.trim().toLowerCase();
      if (EMAIL.test(email) && !byEmail.has(email)) byEmail.set(email, { ...r, email });
    }
    const emails = [...byEmail.keys()];
    if (emails.length === 0) return { imported: 0, updated: 0, listId: data.listId ?? null };

    let listId = data.listId ?? null;
    if (!listId) {
      const { data: list, error } = await supabase
        .from("contact_lists")
        .insert({ user_id: userId, name: data.listName ?? "Import CSV" })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      listId = list.id;
    }

    type Prev = { custom_fields: unknown; tags: string[]; first_name: string | null; last_name: string | null; phone: string | null };
    const existing = new Map<string, Prev>();
    for (let i = 0; i < emails.length; i += 500) {
      const { data: found } = await supabase
        .from("contacts")
        .select("email, custom_fields, tags, first_name, last_name, phone")
        .eq("user_id", userId)
        .in("email", emails.slice(i, i + 500));
      for (const row of found ?? []) existing.set(row.email, row as Prev);
    }

    const clean = (v?: string) => (v && v.trim() ? v.trim() : undefined);
    const fresh: Record<string, unknown>[] = [];
    const updates: Record<string, unknown>[] = [];
    for (const r of byEmail.values()) {
      const prev = existing.get(r.email);
      const custom = Object.fromEntries(Object.entries(r.custom ?? {}).filter(([, v]) => v.trim() !== ""));
      const base: Record<string, unknown> = {
        user_id: userId,
        email: r.email,
        list_id: listId,
        first_name: clean(r.first_name) ?? prev?.first_name ?? null,
        last_name: clean(r.last_name) ?? prev?.last_name ?? null,
        phone: clean(r.phone) ?? prev?.phone ?? null,
      };
      if (prev) {
        base["custom_fields"] = { ...((prev.custom_fields as Record<string, unknown>) ?? {}), ...custom };
        base["tags"] = Array.from(new Set([...(prev.tags ?? []), ...(r.tags ?? [])]));
        updates.push(base);
      } else {
        fresh.push({
          ...base,
          custom_fields: custom,
          tags: r.tags ?? [],
          status: "unknown",
          score: 0,
          reason: "imported",
          is_disposable: false,
          is_role_account: false,
          mx_found: false,
          in_crm: false,
        });
      }
    }

    for (const batch of [fresh, updates]) {
      for (let i = 0; i < batch.length; i += 500) {
        const { error } = await supabase
          .from("contacts")
          .upsert(batch.slice(i, i + 500) as never, { onConflict: "user_id,email" });
        if (error) throw new Error(error.message);
      }
    }

    return { imported: fresh.length, updated: updates.length, listId };
  });
