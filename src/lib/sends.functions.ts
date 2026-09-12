import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const SendsFilters = z.object({
  status: z.enum(["all", "pending", "sent", "opened", "clicked", "bounced", "unsubscribed"]).default("all"),
  search: z.string().trim().max(160).optional(),
  campaignId: z.string().uuid().optional(),
  sort: z.enum(["scheduled_for", "sent_at", "email", "status"]).default("scheduled_for"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});

/** Every queued or sent email of the workspace, newest first. */
export const getSends = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SendsFilters.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    let query = supabase
      .from("campaign_recipients")
      .select(
        "id, email, status, variant, scheduled_for, send_day, sent_at, opened_at, clicked_at, error, campaign_id, contact_id, campaigns(name, subject)",
      )
      .eq("user_id", userId)
      .order(data.sort, { ascending: data.direction === "asc", nullsFirst: false })
      .limit(2000);

    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.campaignId) query = query.eq("campaign_id", data.campaignId);
    if (data.search) query = query.ilike("email", `%${data.search}%`);

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);

    const { data: all } = await supabase
      .from("campaign_recipients")
      .select("status, opened_at, clicked_at")
      .eq("user_id", userId)
      .limit(50000);

    const counts = (all ?? []).reduce<Record<string, number>>((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {});

    const { data: campaigns } = await supabase
      .from("campaigns")
      .select("id, name")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    return {
      sends: rows ?? [],
      counts,
      total: (all ?? []).length,
      opened: (all ?? []).filter((r) => r.opened_at).length,
      clicked: (all ?? []).filter((r) => r.clicked_at).length,
      campaigns: campaigns ?? [],
    };
  });
