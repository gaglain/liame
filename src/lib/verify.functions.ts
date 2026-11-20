import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const DISPOSABLE = new Set([
  "mailinator.com",
  "yopmail.com",
  "tempmail.com",
  "temp-mail.org",
  "guerrillamail.com",
  "10minutemail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
  "fakeinbox.com",
  "jetable.org",
  "maildrop.cc",
]);

const ROLE_LOCALS = new Set([
  "info",
  "contact",
  "admin",
  "support",
  "sales",
  "hello",
  "noreply",
  "no-reply",
  "postmaster",
  "webmaster",
  "billing",
  "office",
  "team",
]);

const SYNTAX = /^[^\s@,;]+@[^\s@,;.]+(\.[^\s@,;.]+)+$/;

type Result = {
  email: string;
  status: "valid" | "risky" | "invalid" | "unknown";
  score: number;
  reason: string;
  is_disposable: boolean;
  is_role_account: boolean;
  mx_found: boolean;
};

async function hasMx(domain: string, cache: Map<string, boolean>): Promise<boolean> {
  const cached = cache.get(domain);
  if (cached !== undefined) return cached;
  let found = false;
  try {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
      { headers: { accept: "application/dns-json" } },
    );
    if (res.ok) {
      const json = (await res.json()) as { Status?: number; Answer?: { type: number }[] };
      found = json.Status === 0 && Boolean(json.Answer?.some((a) => a.type === 15));
      if (!found && json.Status === 0) {
        const aRes = await fetch(
          `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`,
          { headers: { accept: "application/dns-json" } },
        );
        if (aRes.ok) {
          const aJson = (await aRes.json()) as { Answer?: unknown[] };
          found = Boolean(aJson.Answer?.length);
        }
      }
    }
  } catch {
    found = false;
  }
  cache.set(domain, found);
  return found;
}

async function verifyOne(raw: string, cache: Map<string, boolean>): Promise<Result> {
  const email = raw.trim().toLowerCase();
  const base = {
    email,
    is_disposable: false,
    is_role_account: false,
    mx_found: false,
  };

  if (!SYNTAX.test(email)) {
    return { ...base, status: "invalid", score: 0, reason: "syntax" };
  }

  const [local, domain] = email.split("@") as [string, string];
  const disposable = DISPOSABLE.has(domain);
  const role = ROLE_LOCALS.has(local);
  const mx = await hasMx(domain, cache);

  if (!mx) {
    return { ...base, status: "invalid", score: 5, reason: "no_mx", is_disposable: disposable, is_role_account: role };
  }
  if (disposable) {
    return { ...base, status: "risky", score: 25, reason: "disposable", is_disposable: true, is_role_account: role, mx_found: true };
  }
  if (role) {
    return { ...base, status: "risky", score: 60, reason: "role", is_role_account: true, mx_found: true };
  }
  return { ...base, status: "valid", score: 95, reason: "ok", mx_found: true };
}

const Input = z.object({
  emails: z.string().min(1).max(8000000),
  listName: z.string().trim().max(80).optional(),
  listId: z.string().uuid().optional(),
});

export const verifyEmails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const emails = Array.from(
      new Set(
        data.emails
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    if (emails.length === 0) return { verified: 0 };

    let listId: string | null = data.listId ?? null;
    if (data.listName) {
      const { data: list, error } = await supabase
        .from("contact_lists")
        .insert({ user_id: userId, name: data.listName })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      listId = list.id;
    }

    const cache = new Map<string, boolean>();
    const results: Result[] = [];
    const size = 40;
    for (let i = 0; i < emails.length; i += size) {
      const chunk = emails.slice(i, i + size);
      results.push(...(await Promise.all(chunk.map((e) => verifyOne(e, cache)))));
    }

    const rows = results.map((r) => ({
      user_id: userId,
      ...(listId ? { list_id: listId } : {}),
      email: r.email,
      status: r.status,
      score: r.score,
      reason: r.reason,
      is_disposable: r.is_disposable,
      is_role_account: r.is_role_account,
      mx_found: r.mx_found,
      verified_at: new Date().toISOString(),
    }));

    // One contact per email address: an existing contact is refreshed, never duplicated.
    for (let i = 0; i < rows.length; i += 500) {
      const { error: insertError } = await supabase
        .from("contacts")
        .upsert(rows.slice(i, i + 500), { onConflict: "user_id,email" });
      if (insertError) throw new Error(insertError.message);
    }

    return { verified: results.length, listId };
  });

/** Verify the next batch of not-yet-verified contacts of a list; returns 0 when done. */
export const verifyListContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        listId: z.string().uuid(),
        all: z.boolean().optional(),
        afterId: z.string().uuid().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: members } = await supabase
      .from("contact_list_members")
      .select("contact_id")
      .eq("user_id", userId)
      .eq("list_id", data.listId)
      .limit(5000);
    const memberIds = (members ?? []).map((m) => m.contact_id);

    let pending: { id: string; email: string }[] = [];
    if (memberIds.length > 0) {
      for (let i = 0; i < memberIds.length && pending.length < 200; i += 500) {
        let mq = supabase
          .from("contacts")
          .select("id, email")
          .eq("user_id", userId)
          .in("id", memberIds.slice(i, i + 500))
          .order("id", { ascending: true });
        if (data.all) {
          if (data.afterId) mq = mq.gt("id", data.afterId);
        } else {
          mq = mq.eq("status", "unknown");
        }
        const { data: chunk, error: mErr } = await mq.limit(200 - pending.length);
        if (mErr) throw new Error(mErr.message);
        pending.push(...(chunk ?? []));
      }
    } else {
      let q = supabase
        .from("contacts")
        .select("id, email")
        .eq("user_id", userId)
        .eq("list_id", data.listId)
        .order("id", { ascending: true })
        .limit(200);
      if (data.all) {
        if (data.afterId) q = q.gt("id", data.afterId);
      } else {
        q = q.eq("status", "unknown");
      }
      const { data: rows, error } = await q;
      if (error) throw new Error(error.message);
      pending = rows ?? [];
    }
    if (!pending?.length) return { verified: 0, lastId: null as string | null };
    const lastId = pending[pending.length - 1]!.id as string;

    const cache = new Map<string, boolean>();
    const now = new Date().toISOString();
    for (let i = 0; i < pending.length; i += 40) {
      const chunk = pending.slice(i, i + 40);
      await Promise.all(
        chunk.map(async (c) => {
          const r = await verifyOne(c.email, cache);
          const { error: upErr } = await supabase
            .from("contacts")
            .update({
              status: r.status,
              score: r.score,
              reason: r.reason,
              is_disposable: r.is_disposable,
              is_role_account: r.is_role_account,
              mx_found: r.mx_found,
              verified_at: now,
            })
            .eq("id", c.id)
            .eq("user_id", userId);
          if (upErr) throw new Error(upErr.message);
        }),
      );
    }
    return { verified: pending.length, lastId };
  });

export const getWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [{ data: profile }, { data: lists }] = await Promise.all([
      supabase.from("profiles").select("email, full_name, company, credits").eq("id", userId).maybeSingle(),
      supabase
        .from("contact_lists")
        .select("id, name")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);

    const list: Array<{
      id: string;
      email: string;
      status: string;
      score: number;
      reason: string | null;
      verified_at: string | null;
      in_crm: boolean;
      list_id: string | null;
      list_ids: string[];
      first_name: string | null;
      last_name: string | null;
      phone: string | null;
      tags: string[];
    }> = [];
    const membershipsByContact = new Map<string, string[]>();
    const listHasMembers = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data: mPage } = await supabase
        .from("contact_list_members")
        .select("list_id, contact_id")
        .eq("user_id", userId)
        .range(from, from + 999);
      for (const m of mPage ?? []) {
        listHasMembers.add(m.list_id);
        const arr = membershipsByContact.get(m.contact_id) ?? [];
        arr.push(m.list_id);
        membershipsByContact.set(m.contact_id, arr);
      }
      if (!mPage || mPage.length < 1000) break;
    }
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data: page, error } = await supabase
        .from("contacts")
        .select("id, email, status, score, reason, verified_at, in_crm, list_id, first_name, last_name, phone, tags")
        .eq("user_id", userId)
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw new Error(error.message);
      for (const row of page ?? []) {
        const extra = membershipsByContact.get(row.id) ?? [];
        const list_ids = row.list_id ? [...new Set([row.list_id, ...extra])] : extra;
        list.push({ ...row, list_ids });
      }
      if (!page || page.length < pageSize) break;
    }

    // Stable paging can still overlap if rows change mid-read: keep one row per id,
    // then present newest verifications first.
    const seen = new Set<string>();
    const unique = list.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
    unique.sort((a, b) => (b.verified_at ?? "").localeCompare(a.verified_at ?? ""));
    list.length = 0;
    list.push(...unique);

    return {
      profile: profile ?? null,
      contacts: list,
      lists: (lists ?? []).filter(
        (l: { id: string }) => listHasMembers.has(l.id) || list.some((c) => c.list_id === l.id),
      ),
      stats: {
        total: list.length,
        valid: list.filter((c) => c.status === "valid").length,
        risky: list.filter((c) => c.status === "risky").length,
        invalid: list.filter((c) => c.status === "invalid").length,
        inCrm: list.filter((c) => c.in_crm).length,
      },
    };
  });

const SelectionInput = z.object({
  statuses: z.array(z.enum(["valid", "risky", "invalid", "unknown"])).min(1),
  listId: z.string().uuid().optional(),
});

/** Remove lists that no longer hold a single contact, so their names stop showing up. */
async function cleanupEmptyLists(supabase: any, userId: string) {
  const { data: lists } = await supabase.from("contact_lists").select("id, filter_rules").eq("user_id", userId);
  for (const l of lists ?? []) {
    if (l.filter_rules) continue;
    const [{ count: directCount }, { count: memberCount }] = await Promise.all([
      supabase
        .from("contacts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("list_id", l.id),
      supabase
        .from("contact_list_members")
        .select("contact_id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("list_id", l.id),
    ]);
    if (!directCount && !memberCount) {
      await supabase.from("contact_lists").delete().eq("id", l.id).eq("user_id", userId);
    }
  }
}

/** Push only the chosen quality categories into the CRM. */
export const importToCrm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SelectionInput.parse(input))
  .handler(async ({ data, context }) => {
    let memberIds: string[] = [];
    if (data.listId) {
      const { data: m } = await context.supabase
        .from("contact_list_members")
        .select("contact_id")
        .eq("user_id", context.userId)
        .eq("list_id", data.listId)
        .limit(5000);
      memberIds = (m ?? []).map((r) => r.contact_id);
    }
    if (memberIds.length > 0) {
      let imported = 0;
      for (let i = 0; i < memberIds.length; i += 500) {
        const { data: updated, error } = await context.supabase
          .from("contacts")
          .update({ in_crm: true })
          .eq("user_id", context.userId)
          .eq("in_crm", false)
          .in("status", data.statuses)
          .in("id", memberIds.slice(i, i + 500))
          .select("id");
        if (error) throw new Error(error.message);
        imported += updated?.length ?? 0;
      }
      return { imported };
    }
    let query = context.supabase
      .from("contacts")
      .update({ in_crm: true })
      .eq("user_id", context.userId)
      .eq("in_crm", false)
      .in("status", data.statuses);
    if (data.listId) query = query.eq("list_id", data.listId);

    const { data: updated, error } = await query.select("id");
    if (error) throw new Error(error.message);
    return { imported: updated?.length ?? 0 };
  });

/** Bulk clean of verification results (optionally sparing contacts already in the CRM). */
export const purgeContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    SelectionInput.extend({ keepCrm: z.boolean().default(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("contacts")
      .delete()
      .eq("user_id", context.userId)
      .in("status", data.statuses);
    if (data.keepCrm) query = query.eq("in_crm", false);
    if (data.listId) query = query.eq("list_id", data.listId);

    const { data: deleted, error } = await query.select("id");
    if (error) throw new Error(error.message);
    await cleanupEmptyLists(context.supabase, context.userId);
    return { deleted: deleted?.length ?? 0 };
  });

/** Wipe every verification result of the account in one go. */
export const purgeAllContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ confirm: z.literal(true), keepCrm: z.boolean().default(false) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    let query = context.supabase.from("contacts").delete().eq("user_id", context.userId);
    if (data.keepCrm) query = query.eq("in_crm", false);
    const { data: deleted, error } = await query.select("id");
    if (error) throw new Error(error.message);
    await cleanupEmptyLists(context.supabase, context.userId);
    return { deleted: deleted?.length ?? 0 };
  });

/** Verify specific contacts (e.g. from a contact page) and store the result on each contact. */
export const verifyContactIds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: rows, error } = await supabase.from("contacts").select("id, email").eq("user_id", userId).in("id", data.ids);
    if (error) throw new Error(error.message);
    const cache = new Map<string, boolean>();
    const now = new Date().toISOString();
    const out: { id: string; status: string; reason: string }[] = [];
    for (const c of rows ?? []) {
      const r = await verifyOne(c.email, cache);
      const { error: upErr } = await supabase.from("contacts").update({
        status: r.status, score: r.score, reason: r.reason, is_disposable: r.is_disposable,
        is_role_account: r.is_role_account, mx_found: r.mx_found, verified_at: now,
      }).eq("id", c.id).eq("user_id", userId);
      if (upErr) throw new Error(upErr.message);
      out.push({ id: c.id, status: r.status, reason: r.reason });
    }
    return { results: out };
  });
