import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: campaigns }, { data: lists }, { data: domains }, { data: sequences }] = await Promise.all([
      supabase
        .from("campaigns")
        .select(
          "id, name, subject, subject_b, body, body_b, html_body, html_body_b, ab_enabled, ab_split, sender_identity_id, mailbox_id, orfeo_record_id, design, editor_mode, preheader, from_name, reply_to, attachments, daily_limit, send_hour, sequence_id, sequence_delay_days, sending_domain_id, project_id, status, list_id, scheduled_at, sent_at, recipients_count, opens, clicks, bounces, unsubscribes, created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase.from("contact_lists").select("id, name").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("sending_domains").select("id, domain, from_email, score").eq("user_id", userId),
      supabase.from("sequences").select("id, name, status").eq("user_id", userId).order("created_at", { ascending: false }),
    ]);
    const { data: senders } = await supabase
      .from("sender_identities")
      .select("id, from_name, from_email, reply_to, is_default")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    return {
      campaigns: campaigns ?? [],
      lists: lists ?? [],
      domains: domains ?? [],
      sequences: sequences ?? [],
      senders: senders ?? [],
    };
  });

const AttachmentSchema = z.object({
  name: z.string().min(1).max(200),
  path: z.string().min(1).max(400),
  size: z.number().int().nonnegative(),
  type: z.string().max(120).optional(),
  bucket: z.enum(["campaign-attachments", "email-media"]).optional(),
});

const CampaignInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(200),
  subjectB: z.string().trim().max(200).optional(),
  preheader: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1).max(60000),
  htmlBody: z.string().max(200000).optional(),
  design: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
  editorMode: z.enum(["classic", "visual"]).default("classic"),
  fromName: z.string().trim().max(120).optional(),
  replyTo: z.string().trim().max(160).optional(),
  sendingDomainId: z.string().uuid().optional(),
  attachments: z.array(AttachmentSchema).max(10).optional(),
  dailyLimit: z.number().int().min(1).max(100000).default(100),
  sendHour: z.number().int().min(0).max(23).default(9),
  sequenceId: z.string().uuid().optional(),
  sequenceDelayDays: z.number().int().min(0).max(365).default(0),
  listId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  scheduledAt: z.string().optional(),
  abEnabled: z.boolean().default(false),
  abSplit: z.number().int().min(5).max(95).default(50),
  bodyB: z.string().trim().max(60000).optional(),
  htmlBodyB: z.string().max(200000).optional(),
  senderIdentityId: z.string().uuid().optional(),
  mailboxId: z.string().uuid().optional(),
  orfeoRecordId: z.string().uuid().optional(),
});

export const saveCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CampaignInput.parse(input))
  .handler(async ({ data, context }) => {
    const row = {
      user_id: context.userId,
      name: data.name,
      subject: data.subject,
      subject_b: data.subjectB ?? null,
      preheader: data.preheader ?? null,
      body: data.body,
      html_body: data.htmlBody ?? null,
      design: (data.design ?? []) as unknown as never,
      editor_mode: data.editorMode,
      from_name: data.fromName ?? null,
      reply_to: data.replyTo ?? null,
      sending_domain_id: data.sendingDomainId ?? null,
      attachments: (data.attachments ?? []) as unknown as never,
      daily_limit: data.dailyLimit,
      send_hour: data.sendHour,
      sequence_id: data.sequenceId ?? null,
      sequence_delay_days: data.sequenceDelayDays,
      list_id: data.listId ?? null,
      project_id: data.projectId ?? null,
      scheduled_at: data.scheduledAt ? new Date(data.scheduledAt).toISOString() : null,
      status: data.scheduledAt ? "scheduled" : "draft",
      ab_enabled: data.abEnabled,
      ab_split: data.abSplit,
      body_b: data.bodyB ?? null,
      html_body_b: data.htmlBodyB ?? null,
      sender_identity_id: data.senderIdentityId ?? null,
      mailbox_id: data.mailboxId ?? null,
      orfeo_record_id: data.orfeoRecordId ?? null,
    };

    if (data.id) {
      const { error } = await context.supabase
        .from("campaigns")
        .update(row)
        .eq("id", data.id)
        .eq("user_id", context.userId);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }

    const { data: inserted, error } = await context.supabase
      .from("campaigns")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted.id };
  });

/**
 * Schedule a campaign: builds the per-recipient queue and spreads it across
 * days so that no more than `daily_limit` emails leave the domain per day.
 */
export const scheduleCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        dailyLimit: z.number().int().min(1).max(100000).optional(),
        sendHour: z.number().int().min(0).max(23).optional(),
        startAt: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .select("id, list_id, daily_limit, send_hour, sequence_delay_days, subject_b, ab_enabled, ab_split, scheduled_at")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (campaignError) throw new Error(campaignError.message);
    if (!campaign) throw new Error("not_found");

    const dailyLimit = data.dailyLimit ?? campaign.daily_limit ?? 100;

    let contacts: { id: string; email: string }[] = [];
    if (campaign.list_id) {
      const [{ data: direct }, { data: members }] = await Promise.all([
        supabase
          .from("contacts")
          .select("id, email")
          .eq("user_id", userId)
          .eq("list_id", campaign.list_id)
          .in("status", ["valid", "risky"])
          .limit(50000),
        supabase
          .from("contact_list_members")
          .select("contact_id")
          .eq("user_id", userId)
          .eq("list_id", campaign.list_id)
          .limit(50000),
      ]);
      const seen = new Map<string, { id: string; email: string }>();
      for (const c of direct ?? []) seen.set(c.id, c);
      const missingIds = (members ?? []).map((m) => m.contact_id).filter((id) => !seen.has(id));
      for (let i = 0; i < missingIds.length; i += 500) {
        const { data: extra } = await supabase
          .from("contacts")
          .select("id, email")
          .eq("user_id", userId)
          .in("id", missingIds.slice(i, i + 500))
          .in("status", ["valid", "risky"]);
        for (const c of extra ?? []) seen.set(c.id, c);
      }
      contacts = [...seen.values()];
    } else {
      const { data, error: contactsError } = await supabase
        .from("contacts")
        .select("id, email")
        .eq("user_id", userId)
        .in("status", ["valid", "risky"])
        .order("score", { ascending: false })
        .limit(50000);
      if (contactsError) throw new Error(contactsError.message);
      contacts = data ?? [];
    }

    const sendHour = data.sendHour ?? campaign.send_hour ?? 9;
    const start = new Date(data.startAt ?? campaign.scheduled_at ?? Date.now());
    if (Number.isNaN(start.getTime())) throw new Error("invalid_start_date");
    // Sequence step delay pushes the whole campaign back, then every day starts at the chosen hour.
    start.setUTCDate(start.getUTCDate() + (campaign.sequence_delay_days ?? 0));
    start.setUTCHours(sendHour, 0, 0, 0);

    const eligible = contacts ?? [];
    // A/B split: variant A gets ab_split % of the audience, variant B the rest.
    const abOn = Boolean(campaign.ab_enabled || campaign.subject_b);
    const splitA = Math.min(95, Math.max(5, campaign.ab_split ?? 50));
    const rows = eligible.map((contact, index) => {
      const dayOffset = Math.floor(index / dailyLimit);
      const scheduled = new Date(start.getTime() + dayOffset * 86400000);
      return {
        user_id: userId,
        campaign_id: campaign.id,
        contact_id: contact.id,
        email: contact.email,
        status: "pending",
        variant: abOn && index % 100 >= splitA ? "B" : "A",
        scheduled_for: scheduled.toISOString(),
        send_day: scheduled.toISOString().slice(0, 10),
      };
    });

    await supabase.from("campaign_recipients").delete().eq("campaign_id", campaign.id).eq("status", "pending");

    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase
        .from("campaign_recipients")
        .upsert(rows.slice(i, i + 500), { onConflict: "campaign_id,email", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }

    const days = Math.max(1, Math.ceil(rows.length / dailyLimit));
    const lastDay = rows.length > 0 ? rows[rows.length - 1]!.send_day : start.toISOString().slice(0, 10);

    const { error } = await supabase
      .from("campaigns")
      .update({
        status: "scheduled",
        daily_limit: dailyLimit,
        send_hour: sendHour,
        recipients_count: rows.length,
        scheduled_at: start.toISOString(),
      })
      .eq("id", campaign.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);

    return { recipients: rows.length, dailyLimit, sendHour, days, lastDay };
  });

export const pauseCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("campaigns")
      .update({ status: "draft" })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const RecipientFilters = z.object({
  campaignId: z.string().uuid(),
  status: z.enum(["all", "pending", "sent", "opened", "clicked", "bounced", "unsubscribed"]).default("all"),
  search: z.string().trim().max(160).optional(),
  sort: z.enum(["scheduled_for", "email", "status", "sent_at"]).default("scheduled_for"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});

export const getCampaignReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => RecipientFilters.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: campaign } = await supabase
      .from("campaigns")
      .select("id, name, subject, subject_b, daily_limit, status, recipients_count, scheduled_at")
      .eq("id", data.campaignId)
      .eq("user_id", userId)
      .maybeSingle();

    let query = supabase
      .from("campaign_recipients")
      .select(
        "id, email, status, variant, scheduled_for, send_day, sent_at, opened_at, clicked_at, contact_id, contacts(first_name, last_name, score, status, tags)",
      )
      .eq("campaign_id", data.campaignId)
      .eq("user_id", userId)
      .order(data.sort, { ascending: data.direction === "asc" })
      .limit(2000);

    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.search) query = query.ilike("email", `%${data.search}%`);

    const { data: recipients, error } = await query;
    if (error) throw new Error(error.message);

    const { data: all } = await supabase
      .from("campaign_recipients")
      .select("status, send_day, variant, opened_at, clicked_at")
      .eq("campaign_id", data.campaignId)
      .eq("user_id", userId)
      .limit(50000);

    const counts = (all ?? []).reduce<Record<string, number>>((acc, r) => {
      acc[r.status] = (acc[r.status] ?? 0) + 1;
      return acc;
    }, {});

    const perDay = Object.entries(
      (all ?? []).reduce<Record<string, number>>((acc, r) => {
        acc[r.send_day] = (acc[r.send_day] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({ day, count }));

    // A/B comparison of the two variants.
    const variants = (["A", "B"] as const).map((variant) => {
      const rowsOfVariant = (all ?? []).filter((r) => r.variant === variant);
      const sent = rowsOfVariant.filter((r) => r.status !== "pending").length;
      const opened = rowsOfVariant.filter((r) => r.opened_at).length;
      const clicked = rowsOfVariant.filter((r) => r.clicked_at).length;
      return {
        variant,
        total: rowsOfVariant.length,
        sent,
        opened,
        clicked,
        openRate: sent > 0 ? Math.round((opened / sent) * 1000) / 10 : 0,
        clickRate: sent > 0 ? Math.round((clicked / sent) * 1000) / 10 : 0,
      };
    });

    return { campaign, recipients: recipients ?? [], counts, perDay, variants, total: (all ?? []).length };
  });

/** Save a filtered campaign result segment straight back into the contact database. */
export const saveSegmentToList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        contactIds: z.array(z.string().uuid()).min(1).max(5000),
        tag: z.string().trim().max(60).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: list, error: listError } = await supabase
      .from("contact_lists")
      .insert({ user_id: userId, name: data.name })
      .select("id")
      .single();
    if (listError) throw new Error(listError.message);

    for (let i = 0; i < data.contactIds.length; i += 500) {
      const slice = data.contactIds.slice(i, i + 500);
      const { error } = await supabase
        .from("contacts")
        .update({ list_id: list.id })
        .in("id", slice)
        .eq("user_id", userId);
      if (error) throw new Error(error.message);
    }

    return { ok: true, listId: list.id, count: data.contactIds.length };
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
