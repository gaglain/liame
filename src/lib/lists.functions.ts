import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getLists = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [{ data: lists }, { data: contacts }] = await Promise.all([
      supabase
        .from("contact_lists")
        .select("id, name, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase.from("contacts").select("list_id, status, in_crm").eq("user_id", userId).limit(50000),
    ]);

    const rows = contacts ?? [];
    const summary = (lists ?? []).map((list) => {
      const own = rows.filter((c) => c.list_id === list.id);
      return {
        ...list,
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
