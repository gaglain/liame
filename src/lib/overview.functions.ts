import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Supabase = {
  from: (table: string) => any;
};

const countRows = async (supabase: Supabase, table: string, userId: string, filter?: (q: any) => any) => {
  let query = supabase.from(table).select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (filter) query = filter(query);
  const { count } = await query;
  return count ?? 0;
};

export const getOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [
      contactsTotal,
      contactsValid,
      contactsRisky,
      contactsInvalid,
      contactsUnknown,
      contactsInCrm,
      lists,
      campaignsTotal,
      campaignsDraft,
      campaignsScheduled,
      campaignsSent,
      recipientsTotal,
      recipientsPending,
      recipientsSent,
      recipientsOpened,
      recipientsClicked,
      companies,
      deals,
      sequences,
      templates,
      domains,
    ] = await Promise.all([
      countRows(supabase, "contacts", userId),
      countRows(supabase, "contacts", userId, (q) => q.eq("status", "valid")),
      countRows(supabase, "contacts", userId, (q) => q.eq("status", "risky")),
      countRows(supabase, "contacts", userId, (q) => q.eq("status", "invalid")),
      countRows(supabase, "contacts", userId, (q) => q.eq("status", "unknown")),
      countRows(supabase, "contacts", userId, (q) => q.eq("in_crm", true)),
      countRows(supabase, "contact_lists", userId),
      countRows(supabase, "campaigns", userId),
      countRows(supabase, "campaigns", userId, (q) => q.eq("status", "draft")),
      countRows(supabase, "campaigns", userId, (q) => q.eq("status", "scheduled")),
      countRows(supabase, "campaigns", userId, (q) => q.eq("status", "sent")),
      countRows(supabase, "campaign_recipients", userId),
      countRows(supabase, "campaign_recipients", userId, (q) => q.eq("status", "pending")),
      countRows(supabase, "campaign_recipients", userId, (q) => q.neq("status", "pending")),
      countRows(supabase, "campaign_recipients", userId, (q) => q.not("opened_at", "is", null)),
      countRows(supabase, "campaign_recipients", userId, (q) => q.not("clicked_at", "is", null)),
      countRows(supabase, "companies", userId),
      countRows(supabase, "deals", userId),
      countRows(supabase, "sequences", userId),
      countRows(supabase, "email_templates", userId),
      countRows(supabase, "sending_domains", userId),
    ]);

    const [{ data: recentCampaigns }, { data: dealRows }, { data: upcoming }] = await Promise.all([
      supabase
        .from("campaigns")
        .select("id, name, status, created_at, scheduled_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase.from("deals").select("value, stage").eq("user_id", userId),
      supabase
        .from("campaign_recipients")
        .select("send_day")
        .eq("user_id", userId)
        .eq("status", "pending")
        .order("send_day", { ascending: true })
        .limit(5000),
    ]);

    const pipelineValue = (dealRows ?? []).reduce((sum: number, d: { value: number | null }) => sum + (d.value ?? 0), 0);
    const openDeals = (dealRows ?? []).filter((d: { stage: string }) => d.stage !== "won" && d.stage !== "lost").length;

    const perDay = new Map<string, number>();
    for (const row of upcoming ?? []) {
      if (!row.send_day) continue;
      perDay.set(row.send_day, (perDay.get(row.send_day) ?? 0) + 1);
    }
    const nextSendDays = [...perDay.entries()].slice(0, 7).map(([day, count]) => ({ day, count }));

    const openRate = recipientsSent > 0 ? Math.round((recipientsOpened / recipientsSent) * 1000) / 10 : 0;
    const clickRate = recipientsSent > 0 ? Math.round((recipientsClicked / recipientsSent) * 1000) / 10 : 0;

    return {
      contacts: {
        total: contactsTotal,
        valid: contactsValid,
        risky: contactsRisky,
        invalid: contactsInvalid,
        unknown: contactsUnknown,
        inCrm: contactsInCrm,
      },
      lists,
      campaigns: { total: campaignsTotal, draft: campaignsDraft, scheduled: campaignsScheduled, sent: campaignsSent },
      emails: {
        queued: recipientsPending,
        sent: recipientsSent,
        total: recipientsTotal,
        opened: recipientsOpened,
        clicked: recipientsClicked,
        openRate,
        clickRate,
      },
      crm: { companies, deals, openDeals, pipelineValue },
      sequences,
      templates,
      domains,
      recentCampaigns: recentCampaigns ?? [],
      nextSendDays,
    };
  });
