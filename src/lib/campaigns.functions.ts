import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: campaigns }, { data: lists }] = await Promise.all([
      supabase
        .from("campaigns")
        .select(
          "id, name, subject, subject_b, body, preheader, status, list_id, scheduled_at, sent_at, recipients_count, opens, clicks, bounces, unsubscribes, created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase.from("contact_lists").select("id, name").eq("user_id", userId).order("created_at", { ascending: false }),
    ]);
    return { campaigns: campaigns ?? [], lists: lists ?? [] };
  });

const CampaignInput = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(200),
  subjectB: z.string().trim().max(200).optional(),
  preheader: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1).max(20000),
  listId: z.string().uuid().optional(),
  scheduledAt: z.string().optional(),
});

export const saveCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CampaignInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("campaigns").insert({
      user_id: context.userId,
      name: data.name,
      subject: data.subject,
      subject_b: data.subjectB ?? null,
      preheader: data.preheader ?? null,
      body: data.body,
      list_id: data.listId ?? null,
      scheduled_at: data.scheduledAt ? new Date(data.scheduledAt).toISOString() : null,
      status: data.scheduledAt ? "scheduled" : "draft",
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Queue a campaign: counts eligible recipients (valid + risky contacts of the list),
 * applies the batch limit of 1000 per send window and marks the campaign as queued.
 */
export const queueCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .select("id, list_id")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (campaignError) throw new Error(campaignError.message);
    if (!campaign) throw new Error("not_found");

    let query = supabase
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", ["valid", "risky"]);
    if (campaign.list_id) query = query.eq("list_id", campaign.list_id);
    const { count, error: countError } = await query;
    if (countError) throw new Error(countError.message);

    const recipients = count ?? 0;
    const batches = Math.ceil(recipients / 1000);

    const { error } = await supabase
      .from("campaigns")
      .update({
        status: "queued",
        recipients_count: recipients,
        sent_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);

    return { recipients, batches };
  });

export const deleteCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("campaigns")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
