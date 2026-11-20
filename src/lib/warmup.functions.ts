import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getWarmupState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: mailboxes }, { data: plans }, { data: logs }] = await Promise.all([
      supabase
        .from("mailboxes")
        .select("id, label, provider, from_email, status")
        .eq("user_id", userId)
        .neq("provider", "smtp")
        .order("is_default", { ascending: false }),
      supabase
        .from("warmup_plans")
        .select(
          "id, mailbox_id, enabled, daily_start, daily_increment, daily_max, reply_rate, started_at, sent_today, replied_today, last_run_at",
        )
        .eq("user_id", userId),
      supabase
        .from("warmup_logs")
        .select("id, from_mailbox_id, to_mailbox_id, subject, kind, status, error, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);
    return {
      mailboxes: mailboxes ?? [],
      plans: plans ?? [],
      logs: logs ?? [],
    };
  });

const PlanInput = z.object({
  mailboxId: z.string().uuid(),
  enabled: z.boolean(),
  dailyStart: z.number().int().min(1).max(50),
  dailyIncrement: z.number().int().min(0).max(20),
  dailyMax: z.number().int().min(1).max(100),
  replyRate: z.number().int().min(0).max(100),
});

export const saveWarmupPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => PlanInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("warmup_plans").upsert(
      {
        user_id: context.userId,
        mailbox_id: data.mailboxId,
        enabled: data.enabled,
        daily_start: data.dailyStart,
        daily_increment: data.dailyIncrement,
        daily_max: Math.max(data.dailyStart, data.dailyMax),
        reply_rate: data.replyRate,
      },
      { onConflict: "user_id,mailbox_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const runMyWarmupNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { runWarmupCycle } = await import("@/lib/warmup.server");
    return runWarmupCycle({ userId: context.userId, maxPerMailbox: 1 });
  });