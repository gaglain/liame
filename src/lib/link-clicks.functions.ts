import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aggregateLinkClicks, type ClickContactInput, type ClickEventInput } from "./link-clicks";

type MailClickRow = {
  contact_id: string | null;
  to_email: string;
  subject: string | null;
  clicked_at: string | null;
  link_clicks: unknown;
};

type CampaignClickRow = {
  email: string;
  contact_id: string | null;
  clicked_at: string | null;
  link_clicks: unknown;
  campaigns: { name: string; subject: string } | null;
};

function clickEntries(value: unknown): [string, number][] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>)
    .filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]));
}

/** Real clicked URLs and contacts across individual emails and campaigns. */
export const getLinkClickTracking = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [mailResult, campaignResult, contactResult] = await Promise.all([
      supabase.from("mail_messages")
        .select("contact_id, to_email, subject, clicked_at, link_clicks")
        .eq("user_id", userId).eq("direction", "out").not("clicked_at", "is", null).not("link_clicks", "is", null)
        .order("clicked_at", { ascending: false }).limit(50000).returns<MailClickRow[]>(),
      supabase.from("campaign_recipients")
        .select("email, contact_id, clicked_at, link_clicks, campaigns(name, subject)")
        .eq("user_id", userId).not("clicked_at", "is", null).not("link_clicks", "is", null)
        .order("clicked_at", { ascending: false }).limit(50000).returns<CampaignClickRow[]>(),
      supabase.from("contacts")
        .select("id, email, first_name, last_name, tags, custom_fields")
        .eq("user_id", userId).order("email").limit(50000).returns<ClickContactInput[]>(),
    ]);
    if (mailResult.error) throw new Error(mailResult.error.message);
    if (campaignResult.error) throw new Error(campaignResult.error.message);
    if (contactResult.error) throw new Error(contactResult.error.message);

    const events: ClickEventInput[] = [];
    for (const row of mailResult.data ?? []) {
      const emails = row.to_email.split(",").map((email) => email.trim()).filter(Boolean);
      for (const [url, count] of clickEntries(row.link_clicks)) {
        for (const email of emails) events.push({ url, email, contactId: row.contact_id, clickedAt: row.clicked_at, count, source: row.subject || "Email individuel" });
      }
    }
    for (const row of campaignResult.data ?? []) {
      const source = row.campaigns?.name || row.campaigns?.subject || "Campagne";
      for (const [url, count] of clickEntries(row.link_clicks)) {
        events.push({ url, email: row.email, contactId: row.contact_id, clickedAt: row.clicked_at, count, source });
      }
    }

    const links = aggregateLinkClicks(events, contactResult.data ?? []);
    const uniqueContacts = new Set(links.flatMap((link) => link.contacts.map((contact) => contact.email)));
    return {
      links,
      totals: {
        links: links.length,
        contacts: uniqueContacts.size,
        clicks: links.reduce((sum, link) => sum + link.clicks, 0),
      },
    };
  });
