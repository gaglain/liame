import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  compareEngagement,
  EMPTY_ENGAGEMENT,
  matchesHeatFilter,
  type ContactEngagement,
} from "./contact-engagement";
import { loadContactEngagement } from "./contact-engagement.server";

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

const SearchInput = z.object({
  q: z.string().max(200).default(""),
  status: z.string().max(20).default(""),
  scope: z.enum(["all", "crm"]).default("all"),
  listId: z.string().max(40).default(""),
  tag: z.string().max(80).default(""),
  heat: z.enum(["all", "hot", "warm", "cold", "active"]).default("all"),
  sort: z
    .enum(["email", "first_name", "last_name", "score", "status", "created_at", "verified_at", "hottest", "most_active"])
    .default("created_at"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(10).max(200).default(50),
});

type CrmContactRow = {
  id: string; email: string; first_name: string | null; last_name: string | null; phone: string | null;
  status: string; score: number; tags: string[]; in_crm: boolean; list_id: string | null;
  custom_fields: Record<string, string | number | boolean | null>; created_at: string; verified_at: string | null;
};

type CrmContactWithEngagement = CrmContactRow & { engagement: ContactEngagement };

export const searchCrmContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SearchInput.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const cols =
      "id, email, first_name, last_name, phone, status, score, tags, in_crm, list_id, custom_fields, created_at, verified_at";
    let memberIds: string[] = [];
    if (data.listId) {
      const { data: members } = await context.supabase
        .from("contact_list_members")
        .select("contact_id")
        .eq("user_id", context.userId)
        .eq("list_id", data.listId)
        .limit(5000);
      memberIds = (members ?? []).map((m) => m.contact_id);
    }

    const buildQuery = (opts?: { count?: "exact"; head?: boolean }) => {
      let q = context.supabase
        .from("contacts")
        .select(cols, opts)
        .eq("user_id", context.userId);
      const term = data.q.trim().replace(/[,()%*]/g, " ").trim();
      if (term) {
        const words = term.split(/\s+/).slice(0, 8);
        for (const w of words) {
          const n = w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
          q = q.ilike("search_text", `%${n}%`);
        }
      }
      if (data.status) q = q.eq("status", data.status);
      if (data.scope === "crm") q = q.eq("in_crm", true);
      if (data.listId) {
        if (memberIds.length > 0) {
          q = q.or(`list_id.eq.${data.listId},id.in.(${memberIds.slice(0, 500).join(",")})`);
        } else {
          q = q.eq("list_id", data.listId);
        }
      }
      if (data.tag) q = q.contains("tags", [data.tag]);
      return q;
    };

    const [{ map: engagementMap, summary: engagementSummary }, { data: lists }] = await Promise.all([
      loadContactEngagement(context.supabase, context.userId),
      context.supabase.from("contact_lists").select("id, name").eq("user_id", context.userId),
    ]);

    const attach = (row: CrmContactRow): CrmContactWithEngagement => ({
      ...row,
      engagement: engagementMap.get(row.email.toLowerCase()) ?? EMPTY_ENGAGEMENT,
    });

    const fetchByEmails = async (emails: string[]): Promise<CrmContactWithEngagement[]> => {
      const found: CrmContactWithEngagement[] = [];
      for (let i = 0; i < emails.length; i += 300) {
        const chunk = emails.slice(i, i + 300);
        const { data: rows, error } = await buildQuery().in("email", chunk).returns<CrmContactRow[]>();
        if (error) throw new Error(error.message);
        for (const row of rows ?? []) found.push(attach(row));
      }
      return found;
    };

    const sortInMemory = (items: CrmContactWithEngagement[]) => {
      const factor = data.dir === "asc" ? -1 : 1;
      const colFactor = data.dir === "asc" ? 1 : -1;
      items.sort((a, b) => {
        if (data.sort === "hottest" || data.sort === "most_active") {
          return compareEngagement(a.engagement, b.engagement, data.sort) * factor || a.email.localeCompare(b.email);
        }
        if (data.sort === "score") return (a.score - b.score) * colFactor || a.email.localeCompare(b.email);
        const av = String(a[data.sort] ?? "");
        const bv = String(b[data.sort] ?? "");
        return av.localeCompare(bv) * colFactor || a.id.localeCompare(b.id);
      });
    };

    const from = data.page * data.pageSize;

    if (data.heat === "hot" || data.heat === "warm" || data.heat === "active") {
      const matchingEmails = [...engagementMap.entries()]
        .filter(([, eng]) => matchesHeatFilter(eng, data.heat))
        .map(([email]) => email);
      if (matchingEmails.length === 0) {
        return { rows: [], total: 0, lists: lists ?? [], engagementSummary };
      }
      const matched = await fetchByEmails(matchingEmails);
      sortInMemory(matched);
      return {
        rows: matched.slice(from, from + data.pageSize),
        total: matched.length,
        lists: lists ?? [],
        engagementSummary,
      };
    }

    if (data.heat === "cold") {
      const nonColdEmails = [...engagementMap.entries()]
        .filter(([, eng]) => eng.interestLevel !== "cold")
        .map(([email]) => email);
      const nonColdIds = nonColdEmails.length ? (await fetchByEmails(nonColdEmails)).map((r) => r.id) : [];
      const sqlSort = data.sort === "hottest" || data.sort === "most_active" ? "created_at" : data.sort;
      let q = buildQuery({ count: "exact" });
      if (nonColdIds.length > 0 && nonColdIds.length <= 500) {
        q = q.not("id", "in", `(${nonColdIds.join(",")})`);
      }
      const { data: rows, count, error } = await q
        .order(sqlSort, { ascending: data.dir === "asc", nullsFirst: false })
        .order("id")
        .range(from, from + data.pageSize - 1)
        .returns<CrmContactRow[]>();
      if (error) throw new Error(error.message);
      return { rows: (rows ?? []).map(attach), total: count ?? 0, lists: lists ?? [], engagementSummary };
    }

    if (data.sort === "hottest" || data.sort === "most_active") {
      const engagedEmails = [...engagementMap.entries()]
        .filter(([, eng]) => eng.activityCount > 0 || eng.interestScore > 0)
        .map(([email]) => email);
      const [engagedRows, countRes] = await Promise.all([
        engagedEmails.length ? fetchByEmails(engagedEmails) : Promise.resolve([]),
        buildQuery({ count: "exact", head: true }),
      ]);
      if (countRes.error) throw new Error(countRes.error.message);
      sortInMemory(engagedRows);

      const total = countRes.count ?? engagedRows.length;
      const pageEngaged = engagedRows.slice(from, from + data.pageSize);
      if (pageEngaged.length >= data.pageSize || from + pageEngaged.length >= total) {
        return { rows: pageEngaged, total, lists: lists ?? [], engagementSummary };
      }

      const needed = data.pageSize - pageEngaged.length;
      const restOffset = Math.max(0, from - engagedRows.length);
      const engagedIds = engagedRows.map((r) => r.id);
      let restQuery = buildQuery();
      if (engagedIds.length > 0 && engagedIds.length <= 500) {
        restQuery = restQuery.not("id", "in", `(${engagedIds.join(",")})`);
      }
      const { data: restRows, error } = await restQuery
        .order("created_at", { ascending: false })
        .order("id")
        .range(restOffset, restOffset + needed - 1)
        .returns<CrmContactRow[]>();
      if (error) throw new Error(error.message);
      const engagedIdSet = new Set(engagedIds);
      const tail = (restRows ?? []).filter((r) => !engagedIdSet.has(r.id)).map(attach);
      return { rows: [...pageEngaged, ...tail], total, lists: lists ?? [], engagementSummary };
    }

    const { data: rows, count, error } = await buildQuery({ count: "exact" })
      .order(data.sort, { ascending: data.dir === "asc", nullsFirst: false })
      .order("id")
      .range(from, from + data.pageSize - 1)
      .returns<CrmContactRow[]>();
    if (error) throw new Error(error.message);
    return { rows: (rows ?? []).map(attach), total: count ?? 0, lists: lists ?? [], engagementSummary };
  });

export const getContactDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: contact, error } = await supabase.from("contacts").select("*").eq("id", data.id).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!contact) throw new Error("Contact introuvable");
    const [{ data: recs }, { data: list }, { data: company }, { data: deals }, { data: acts }] = await Promise.all([
      supabase
        .from("campaign_recipients")
        .select("id, campaign_id, status, variant, scheduled_for, sent_at, opened_at, clicked_at, opens_count, clicks_count, last_click_url, error")
        .eq("user_id", userId)
        .or(`contact_id.eq.${contact.id},email.eq.${contact.email}`)
        .order("scheduled_for", { ascending: false })
        .limit(500),
      contact.list_id ? supabase.from("contact_lists").select("name").eq("id", contact.list_id).maybeSingle() : Promise.resolve({ data: null }),
      contact.company_id ? supabase.from("companies").select("name, domain").eq("id", contact.company_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from("deals").select("id, title, value, stage").eq("user_id", userId).eq("contact_id", contact.id),
      supabase.from("activities").select("id, type, subject, notes, created_at, done").eq("user_id", userId).eq("contact_id", contact.id).order("created_at", { ascending: false }),
    ]);
    const ids = [...new Set((recs ?? []).map((r) => r.campaign_id))];
    const { data: camps } = ids.length
      ? await supabase.from("campaigns").select("id, name, subject").in("id", ids)
      : { data: [] as { id: string; name: string; subject: string }[] };
    const cmap = new Map((camps ?? []).map((c) => [c.id, c]));
    const em = String(contact.email).replace(/[,()*]/g, "");
    const { data: mails } = await supabase
      .from("mail_messages")
      .select("id, status, subject, source, created_at, opened_at, clicked_at, opens_count, clicks_count, error, bounced_at")
      .eq("user_id", userId)
      .eq("direction", "out")
      .or(`contact_id.eq.${contact.id},to_email.ilike.*${em}*,cc.ilike.*${em}*`)
      .order("created_at", { ascending: false })
      .limit(500);
    const history = [
      ...(recs ?? []).map((r) => ({ ...r, campaign: cmap.get(r.campaign_id) ?? null, subject: null as string | null, source: "campaign" })),
      ...(mails ?? []).map((m) => ({
        id: m.id, campaign_id: "", status: m.bounced_at ? "bounced" : m.status, variant: "", scheduled_for: m.created_at,
        sent_at: m.created_at, opened_at: m.opened_at, clicked_at: m.clicked_at, opens_count: m.opens_count ?? 0,
        clicks_count: m.clicks_count ?? 0, last_click_url: null, error: m.error, campaign: null, subject: m.subject as string | null, source: m.source as string,
      })),
    ].sort((a, b) => String(b.sent_at ?? b.scheduled_for).localeCompare(String(a.sent_at ?? a.scheduled_for)));
    const sent = history.filter((h) => h.sent_at).length;
    const opened = history.filter((h) => h.opened_at).length;
    const clicked = history.filter((h) => h.clicked_at).length;
    const bounced = history.filter((h) => h.status === "bounced" || h.status === "failed").length;
    const last = history.map((h) => h.clicked_at ?? h.opened_at).filter(Boolean).sort().pop() ?? null;
    const recency = last ? Math.max(0, 1 - (Date.now() - new Date(last).getTime()) / (90 * 864e5)) : 0;
    const engagement = sent ? Math.round(40 * (opened / sent) + 40 * (clicked / sent) + 20 * recency) : 0;
    const cf = (contact.custom_fields ?? {}) as Record<string, unknown>;
    const sid = String(cf["orfeo_structure_id"] ?? "").trim();
    const sname = String(cf["structure"] ?? "").trim() || ((contact.tags ?? []) as string[])[0] || "";
    let colleagues: { id: string; email: string; first_name: string | null; last_name: string | null; phone: string | null; status: string; reason: string | null; custom_fields: Record<string, string | number | boolean | null> }[] = [];
    if (sid || sname) {
      let cq = supabase.from("contacts").select("id, email, first_name, last_name, phone, status, reason, custom_fields").eq("user_id", userId);
      cq = sid ? cq.eq("custom_fields->>orfeo_structure_id", sid) : cq.eq("custom_fields->>structure", sname);
      const { data: col } = await cq.order("last_name", { nullsFirst: false }).limit(200);
      colleagues = (col ?? []) as typeof colleagues;
      if (!colleagues.length && sname) {
        const { data: col2 } = await supabase.from("contacts").select("id, email, first_name, last_name, phone, status, reason, custom_fields").eq("user_id", userId).contains("tags", [sname]).limit(200);
        colleagues = (col2 ?? []) as typeof colleagues;
      }
    }
    return {
      contact,
      colleagues: colleagues.length ? colleagues : [{ id: contact.id, email: contact.email, first_name: contact.first_name, last_name: contact.last_name, phone: contact.phone, status: contact.status, reason: contact.reason, custom_fields: cf as Record<string, string | number | boolean | null> }],
      listName: list?.name ?? null,
      company: company ?? null,
      deals: deals ?? [],
      activities: acts ?? [],
      history,
      stats: {
        sent, opened, clicked, bounced, engagement, lastActivity: last,
        openRate: sent ? Math.round((opened / sent) * 100) : 0,
        clickRate: sent ? Math.round((clicked / sent) * 100) : 0,
        totalOpens: history.reduce((s, h) => s + (h.opens_count ?? 0), 0),
        totalClicks: history.reduce((s, h) => s + (h.clicks_count ?? 0), 0),
      },
    };
  });

export const addContactNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contactId: z.string().uuid(), subject: z.string().trim().min(1).max(160), notes: z.string().max(4000).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("activities").insert({
      user_id: context.userId, contact_id: data.contactId, type: "note", subject: data.subject, notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
