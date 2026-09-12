import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getSequences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: sequences }, { data: steps }] = await Promise.all([
      supabase
        .from("sequences")
        .select("id, name, status, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("sequence_steps")
        .select("id, sequence_id, step_order, channel, delay_days, subject, body, condition_logic, conditions")
        .eq("user_id", userId)
        .order("step_order", { ascending: true }),
    ]);
    return { sequences: sequences ?? [], steps: steps ?? [] };
  });

export const createSequence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(1).max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sequences")
      .insert({ user_id: context.userId, name: data.name });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** One HubSpot-like automation rule: "si <field> <operator> <value>". */
export const ConditionSchema = z.object({
  field: z.enum([
    "opened_previous",
    "clicked_previous",
    "replied",
    "status",
    "score",
    "tag",
    "company",
    "custom",
  ]),
  operator: z.enum(["is", "is_not", "gt", "lt", "contains", "not_contains"]),
  value: z.string().trim().max(160).default(""),
  key: z.string().trim().max(40).optional(),
});

export type SequenceCondition = z.infer<typeof ConditionSchema>;

const StepInput = z.object({
  sequenceId: z.string().uuid(),
  channel: z.enum(["email", "linkedin", "phone", "sms"]),
  delayDays: z.number().int().min(0).max(180),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().max(6000).optional(),
  conditionLogic: z.enum(["and", "or"]).default("and"),
  conditions: z.array(ConditionSchema).max(10).default([]),
});

export const addSequenceStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => StepInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { count } = await supabase
      .from("sequence_steps")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("sequence_id", data.sequenceId);

    const { error } = await supabase.from("sequence_steps").insert({
      user_id: userId,
      sequence_id: data.sequenceId,
      step_order: (count ?? 0) + 1,
      channel: data.channel,
      delay_days: data.delayDays,
      subject: data.subject ?? null,
      body: data.body ?? null,
      condition_logic: data.conditionLogic,
      conditions: data.conditions as unknown as never,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Update only the if/and/or rules of an existing step. */
export const setStepConditions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        conditionLogic: z.enum(["and", "or"]),
        conditions: z.array(ConditionSchema).max(10),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sequence_steps")
      .update({
        condition_logic: data.conditionLogic,
        conditions: data.conditions as unknown as never,
      })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteSequenceStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sequence_steps")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setSequenceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), status: z.enum(["draft", "active", "paused"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sequences")
      .update({ status: data.status })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
