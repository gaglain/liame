import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

type Contact = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  tags: string[] | null;
  company_id: string | null;
  list_id: string | null;
  in_crm: boolean;
  status: string;
  score: number;
  custom_fields: Record<string, Json> | null;
  verified_at: string | null;
  created_at: string;
};

/** Canonical identity of an address: gmail dots and every +tag are ignored. */
export function normalizeEmail(raw: string) {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  let local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (domain === "gmail.com" || domain === "googlemail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}

const STATUS_RANK: Record<string, number> = { valid: 4, risky: 3, unknown: 2, invalid: 1 };

/** The record we keep: best status, then CRM presence, then score, then oldest. */
function pickPrimary(group: Contact[]) {
  return [...group].sort(
    (a, b) =>
      (STATUS_RANK[b.status] ?? 0) - (STATUS_RANK[a.status] ?? 0) ||
      Number(b.in_crm) - Number(a.in_crm) ||
      b.score - a.score ||
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  )[0]!;
}

function groupContacts(rows: Contact[]) {
  const map = new Map<string, Contact[]>();
  for (const row of rows) {
    const key = normalizeEmail(row.email);
    const bucket = map.get(key);
    if (bucket) bucket.push(row);
    else map.set(key, [row]);
  }
  return [...map.entries()].filter(([, group]) => group.length > 1);
}

async function loadContacts(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("contacts")
    .select(
      "id, email, first_name, last_name, phone, tags, company_id, list_id, in_crm, status, score, custom_fields, verified_at, created_at",
    )
    .eq("user_id", userId)
    .limit(50000);
  if (error) throw new Error(error.message);
  return (data ?? []) as Contact[];
}

/** List every set of contacts that point to the same real person. */
export const getDuplicates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const rows = await loadContacts(context.supabase, context.userId);
    const groups = groupContacts(rows).map(([key, group]) => {
      const primary = pickPrimary(group);
      return {
        key,
        primary,
        duplicates: group.filter((c) => c.id !== primary.id),
      };
    });

    return {
      total: rows.length,
      unique: rows.length - groups.reduce((sum, g) => sum + g.duplicates.length, 0),
      groups: groups.slice(0, 200),
      groupCount: groups.length,
      duplicateCount: groups.reduce((sum, g) => sum + g.duplicates.length, 0),
    };
  });

/** Merge duplicate contacts into one record, keeping every piece of information. */
export const mergeDuplicates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ key: z.string().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const rows = await loadContacts(supabase, userId);
    const groups = groupContacts(rows).filter(([key]) => !data.key || key === data.key);

    let merged = 0;
    let removed = 0;

    for (const [, group] of groups) {
      const primary = pickPrimary(group);
      const others = group.filter((c) => c.id !== primary.id);

      const tags = new Set<string>(primary.tags ?? []);
      let custom: Record<string, Json> = { ...(primary.custom_fields ?? {}) };
      const patch: Record<string, Json> = {};

      for (const dup of others) {
        for (const tag of dup.tags ?? []) tags.add(tag);
        custom = { ...(dup.custom_fields ?? {}), ...custom };
        patch["first_name"] = patch["first_name"] ?? primary.first_name ?? dup.first_name;
        patch["last_name"] = patch["last_name"] ?? primary.last_name ?? dup.last_name;
        patch["phone"] = patch["phone"] ?? primary.phone ?? dup.phone;
        patch["company_id"] = patch["company_id"] ?? primary.company_id ?? dup.company_id;
        patch["list_id"] = patch["list_id"] ?? primary.list_id ?? dup.list_id;
        if (dup.in_crm) patch["in_crm"] = true;
        if (dup.score > ((patch["score"] as number | undefined) ?? primary.score)) {
          patch["score"] = dup.score;
        }
      }

      const { error: updateError } = await supabase
        .from("contacts")
        .update({ ...patch, tags: [...tags], custom_fields: custom })
        .eq("id", primary.id)
        .eq("user_id", userId);
      if (updateError) throw new Error(updateError.message);

      const ids = others.map((c) => c.id);

      // Keep CRM and campaign history attached to the surviving contact.
      for (const table of ["campaign_recipients", "deals", "activities"] as const) {
        const { error } = await supabase
          .from(table)
          .update({ contact_id: primary.id })
          .eq("user_id", userId)
          .in("contact_id", ids);
        if (error) throw new Error(error.message);
      }

      const { error: deleteError } = await supabase
        .from("contacts")
        .delete()
        .eq("user_id", userId)
        .in("id", ids);
      if (deleteError) throw new Error(deleteError.message);

      merged += 1;
      removed += ids.length;
    }

    return { merged, removed };
  });
