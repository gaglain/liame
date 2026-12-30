import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const Att = z.object({ name: z.string().max(255), path: z.string().max(500), size: z.number().default(0), type: z.string().max(200).optional(), bucket: z.enum(["campaign-attachments", "email-media"]).optional() });

type TplRow = { id: string; name: string; subject: string; html_body: string; attachments: unknown; list_id: string | null; orfeo_record_id: string | null };

/** Templates usable from the email composer, with the lists and Orfeo shows/artists/projects they can be linked to. */
export const listQuickTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: tpls, error }, { data: lists }, { data: recs }] = await Promise.all([
      supabase.from("email_templates").select("id, name, subject, html_body, attachments, list_id, orfeo_record_id").eq("user_id", userId).order("name").limit(500).returns<TplRow[]>(),
      supabase.from("contact_lists").select("id, name").eq("user_id", userId).order("name"),
      supabase.from("orfeo_records").select("id, resource, label").eq("user_id", userId).in("resource", ["spectacle", "ensemble"]).order("label").limit(2000),
    ]);
    if (error) throw new Error(error.message);
    return {
      templates: (tpls ?? []).map((t) => ({ ...t, attachments: (Array.isArray(t.attachments) ? t.attachments : []) as { name: string; path: string; size: number; type?: string; bucket?: "campaign-attachments" | "email-media" }[] })),
      lists: lists ?? [],
      targets: (recs ?? []).map((r) => ({ id: r.id, label: r.label, kind: r.resource })),
    };
  });

export const saveQuickTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(120),
    subject: z.string().max(200),
    html: z.string().max(500000),
    attachments: z.array(Att).max(10).default([]),
    listId: z.string().uuid().nullable().default(null),
    orfeoRecordId: z.string().uuid().nullable().default(null),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const row = { name: data.name, subject: data.subject, html_body: data.html, attachments: data.attachments, list_id: data.listId, orfeo_record_id: data.orfeoRecordId, editor_mode: "classic" };
    if (data.id) {
      const { error } = await supabase.from("email_templates").update(row).eq("id", data.id).eq("user_id", userId);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: ins, error } = await supabase.from("email_templates").insert({ ...row, user_id: userId }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: ins.id };
  });

export const deleteQuickTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("email_templates").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
