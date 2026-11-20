import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getSequences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: sequences }, { data: steps }, { data: enrollments }, { data: mailboxes }, { data: lists }] =
      await Promise.all([
        supabase
          .from("sequences")
          .select(
            "id, name, status, stop_on_reply, stop_on_click, mailbox_ids, min_delay_sec, max_delay_sec, daily_limit, ramp_up_enabled, ramp_up_start, ramp_up_increment, started_at, created_at",
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("sequence_steps")
          .select(
            "id, sequence_id, step_order, channel, delay_days, subject, body, condition_logic, conditions, task_assignee_id",
          )
          .eq("user_id", userId)
          .order("step_order", { ascending: true }),
        supabase
          .from("sequence_enrollments")
          .select("id, sequence_id, contact_id, email, status, current_step, next_run_at, stopped_reason, enrolled_at")
          .eq("user_id", userId)
          .order("enrolled_at", { ascending: false })
          .limit(300),
        supabase
          .from("mailboxes")
          .select("id, label, provider, from_email, is_default")
          .eq("user_id", userId)
          .neq("provider", "smtp")
          .order("is_default", { ascending: false }),
        supabase
          .from("contact_lists")
          .select("id, name")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
    return {
      sequences: sequences ?? [],
      steps: steps ?? [],
      enrollments: enrollments ?? [],
      mailboxes: mailboxes ?? [],
      lists: lists ?? [],
    };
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
  channel: z.enum(["email", "linkedin", "phone", "sms", "task"]),
  delayDays: z.number().int().min(0).max(180),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().max(6000).optional(),
  conditionLogic: z.enum(["and", "or"]).default("and"),
  conditions: z.array(ConditionSchema).max(10).default([]),
  taskAssigneeId: z.string().uuid().nullable().optional(),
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
      task_assignee_id: data.taskAssigneeId ?? null,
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
    const patch: { status: "draft" | "active" | "paused"; started_at?: string } = { status: data.status };
    if (data.status === "active") {
      const { data: cur } = await context.supabase
        .from("sequences")
        .select("started_at")
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (!cur?.started_at) patch.started_at = new Date().toISOString();
    }
    const { error } = await context.supabase
      .from("sequences")
      .update(patch)
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const SequenceSettingsInput = z.object({
  id: z.string().uuid(),
  stopOnReply: z.boolean(),
  stopOnClick: z.boolean(),
  mailboxIds: z.array(z.string().uuid()).max(20),
  minDelaySec: z.number().int().min(10).max(3600),
  maxDelaySec: z.number().int().min(10).max(7200),
  dailyLimit: z.number().int().min(1).max(500),
  rampUpEnabled: z.boolean(),
  rampUpStart: z.number().int().min(1).max(200),
  rampUpIncrement: z.number().int().min(0).max(100),
});

export const updateSequenceSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SequenceSettingsInput.parse(input))
  .handler(async ({ data, context }) => {
    const minDelay = Math.min(data.minDelaySec, data.maxDelaySec);
    const maxDelay = Math.max(data.minDelaySec, data.maxDelaySec);
    const { error } = await context.supabase
      .from("sequences")
      .update({
        stop_on_reply: data.stopOnReply,
        stop_on_click: data.stopOnClick,
        mailbox_ids: data.mailboxIds,
        min_delay_sec: minDelay,
        max_delay_sec: maxDelay,
        daily_limit: data.dailyLimit,
        ramp_up_enabled: data.rampUpEnabled,
        ramp_up_start: data.rampUpStart,
        ramp_up_increment: data.rampUpIncrement,
      })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const enrollListInSequence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ sequenceId: z.string().uuid(), listId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: direct, error: cErr }, { data: members }] = await Promise.all([
      supabase
        .from("contacts")
        .select("id, email")
        .eq("user_id", userId)
        .eq("list_id", data.listId)
        .limit(1000),
      supabase
        .from("contact_list_members")
        .select("contact_id")
        .eq("user_id", userId)
        .eq("list_id", data.listId)
        .limit(1000),
    ]);
    if (cErr) throw new Error(cErr.message);
    const seen = new Map<string, { id: string; email: string }>();
    for (const c of direct ?? []) seen.set(c.id, c);
    const missing = (members ?? []).map((m) => m.contact_id).filter((id) => !seen.has(id));
    for (let i = 0; i < missing.length; i += 500) {
      const { data: extra } = await supabase
        .from("contacts")
        .select("id, email")
        .eq("user_id", userId)
        .in("id", missing.slice(i, i + 500));
      for (const c of extra ?? []) seen.set(c.id, c);
    }
    const contacts = [...seen.values()];
    if (contacts.length === 0) return { enrolled: 0 };

    const now = new Date().toISOString();
    const rows = contacts.map((c) => ({
      user_id: userId,
      sequence_id: data.sequenceId,
      contact_id: c.id,
      email: c.email.toLowerCase(),
      status: "active",
      current_step: 0,
      next_run_at: now,
    }));
    const { error } = await supabase
      .from("sequence_enrollments")
      .upsert(rows, { onConflict: "sequence_id,contact_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { enrolled: rows.length };
  });

export const deleteEnrollment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sequence_enrollments")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const runMySequencesNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { runDueSequences } = await import("@/lib/sequence-engine.server");
    return runDueSequences({ userId: context.userId, max: 50 });
  });
