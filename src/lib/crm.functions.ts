import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getCrm = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: companies }, { data: deals }, { data: activities }, { data: contacts }] =
      await Promise.all([
        supabase
          .from("companies")
          .select("id, name, domain, industry, size, notes, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("deals")
          .select("id, title, value, currency, stage, company_id, contact_id, expected_close")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("activities")
          .select("id, type, subject, notes, due_at, done, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("contacts")
          .select("id, email, first_name, last_name, status, score, tags, company_id, custom_fields")
          .eq("user_id", userId)
          .eq("in_crm", true)
          .order("verified_at", { ascending: false })
          .limit(2000),
      ]);

    return {
      companies: companies ?? [],
      deals: deals ?? [],
      activities: activities ?? [],
      contacts: contacts ?? [],
    };
  });

const CompanyInput = z.object({
  name: z.string().trim().min(1).max(120),
  domain: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(80).optional(),
  size: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const createCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CompanyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("companies").insert({
      user_id: context.userId,
      name: data.name,
      domain: data.domain ?? null,
      industry: data.industry ?? null,
      size: data.size ?? null,
      notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const DealInput = z.object({
  title: z.string().trim().min(1).max(140),
  value: z.number().min(0).max(1_000_000_000),
  stage: z.enum(["new", "qualified", "proposal", "won", "lost"]),
  companyId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
});

export const createDeal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => DealInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("deals").insert({
      user_id: context.userId,
      title: data.title,
      value: data.value,
      stage: data.stage,
      company_id: data.companyId ?? null,
      contact_id: data.contactId ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const StageInput = z.object({
  id: z.string().uuid(),
  stage: z.enum(["new", "qualified", "proposal", "won", "lost"]),
});

export const updateDealStage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => StageInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("deals")
      .update({ stage: data.stage })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const ActivityInput = z.object({
  subject: z.string().trim().min(1).max(160),
  type: z.enum(["note", "call", "email", "task", "meeting"]),
  notes: z.string().trim().max(4000).optional(),
});

export const createActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ActivityInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("activities").insert({
      user_id: context.userId,
      subject: data.subject,
      type: data.type,
      notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const toggleActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), done: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("activities")
      .update({ done: data.done })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
