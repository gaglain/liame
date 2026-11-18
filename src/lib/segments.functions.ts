import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { outgoingMailRows } from "./mail-rows";
import { z } from "zod";

const SegmentFilters = z.object({
  tag: z.string().trim().max(80).optional(),
  search: z.string().trim().max(160).optional(),
  sort: z.enum(["tag", "contacts", "sends", "opens", "clicks", "open_rate", "click_rate"]).default("sends"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});

export type SegmentRow = {
  tag: string;
  contacts: number;
  sends: number;
  opened: number;
  clicked: number;
  opens: number;
  clicks: number;
  open_rate: number;
  click_rate: number;
  last_activity: string | null;
};

/** Engagement aggregates grouped by contact tag, from real send/open/click data. */
export const getSegmentTracking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SegmentFilters.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const [recipientsRes, contactsRes] = await Promise.all([
      supabase
        .from("campaign_recipients")
        .select("email, contact_id, status, sent_at, opened_at, clicked_at, opens_count, clicks_count")
        .eq("user_id", userId)
        .limit(50000),
      supabase.from("contacts").select("id, email, tags").eq("user_id", userId).limit(50000),
    ]);
    if (recipientsRes.error) throw new Error(recipientsRes.error.message);
    if (contactsRes.error) throw new Error(contactsRes.error.message);
    const mailRows = await outgoingMailRows(supabase, userId);
    recipientsRes.data = [...(recipientsRes.data ?? []), ...mailRows] as typeof recipientsRes.data;

    const tagsByContactId = new Map<string, string[]>();
    const tagsByEmail = new Map<string, string[]>();
    for (const contact of contactsRes.data ?? []) {
      const tags = (contact.tags ?? []) as string[];
      tagsByContactId.set(contact.id, tags);
      tagsByEmail.set(contact.email, tags);
    }

    const allTags = new Set<string>();
    for (const tags of tagsByContactId.values()) tags.forEach((tag) => allTags.add(tag));

    type Acc = {
      tag: string;
      contacts: Set<string>;
      sends: number;
      opened: number;
      clicked: number;
      opens: number;
      clicks: number;
      last_activity: string | null;
    };
    const byTag = new Map<string, Acc>();
    const accFor = (tag: string) => {
      const existing = byTag.get(tag);
      if (existing) return existing;
      const created: Acc = { tag, contacts: new Set(), sends: 0, opened: 0, clicked: 0, opens: 0, clicks: 0, last_activity: null };
      byTag.set(tag, created);
      return created;
    };

    for (const row of recipientsRes.data ?? []) {
      const tags =
        (row.contact_id ? tagsByContactId.get(row.contact_id) : undefined) ??
        tagsByEmail.get(row.email) ??
        [];
      const buckets = tags.length > 0 ? tags : ["__untagged__"];
      for (const tag of buckets) {
        if (data.tag && tag !== data.tag) continue;
        if (data.search && !row.email.toLowerCase().includes(data.search.toLowerCase())) continue;
        const acc = accFor(tag);
        acc.contacts.add(row.email);
        acc.sends += 1;
        if (row.opened_at) acc.opened += 1;
        if (row.clicked_at) acc.clicked += 1;
        acc.opens += row.opens_count ?? 0;
        acc.clicks += row.clicks_count ?? 0;
        const latest = [row.clicked_at, row.opened_at, row.sent_at]
          .filter((v): v is string => Boolean(v))
          .sort()
          .at(-1);
        if (latest && (!acc.last_activity || latest > acc.last_activity)) acc.last_activity = latest;
      }
    }

    const segments: SegmentRow[] = Array.from(byTag.values()).map((acc) => ({
      tag: acc.tag,
      contacts: acc.contacts.size,
      sends: acc.sends,
      opened: acc.opened,
      clicked: acc.clicked,
      opens: acc.opens,
      clicks: acc.clicks,
      open_rate: acc.sends > 0 ? Math.round((acc.opened / acc.sends) * 100) : 0,
      click_rate: acc.sends > 0 ? Math.round((acc.clicked / acc.sends) * 100) : 0,
      last_activity: acc.last_activity,
    }));

    const dir = data.direction === "asc" ? 1 : -1;
    segments.sort((a, b) => {
      switch (data.sort) {
        case "tag":
          return a.tag.localeCompare(b.tag) * dir;
        case "contacts":
          return (a.contacts - b.contacts) * dir;
        case "opens":
          return (a.opens - b.opens) * dir;
        case "clicks":
          return (a.clicks - b.clicks) * dir;
        case "open_rate":
          return (a.open_rate - b.open_rate) * dir;
        case "click_rate":
          return (a.click_rate - b.click_rate) * dir;
        default:
          return (a.sends - b.sends) * dir;
      }
    });

    const totals = {
      segments: segments.length,
      sends: segments.reduce((sum, s) => sum + s.sends, 0),
      opens: segments.reduce((sum, s) => sum + s.opens, 0),
      clicks: segments.reduce((sum, s) => sum + s.clicks, 0),
    };

    return { segments, tags: Array.from(allTags).sort(), totals };
  });
