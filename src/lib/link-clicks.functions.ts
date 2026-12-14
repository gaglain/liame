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

const PAGE_SIZE = 1000;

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
    const readMails = async () => {
      const rows: MailClickRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase.from("mail_messages")
          .select("contact_id, to_email, subject, clicked_at, link_clicks")
          .eq("user_id", userId).eq("direction", "out").not("clicked_at", "is", null).not("link_clicks", "is", null)
          .order("clicked_at", { ascending: false }).range(from, from + PAGE_SIZE - 1).returns<MailClickRow[]>();
        if (error) throw new Error(error.message);
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE_SIZE) return rows;
      }
    };
    const readCampaigns = async () => {
      const rows: CampaignClickRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase.from("campaign_recipients")
          .select("email, contact_id, clicked_at, link_clicks, campaigns(name, subject)")
          .eq("user_id", userId).not("clicked_at", "is", null).not("link_clicks", "is", null)
          .order("clicked_at", { ascending: false }).range(from, from + PAGE_SIZE - 1).returns<CampaignClickRow[]>();
        if (error) throw new Error(error.message);
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE_SIZE) return rows;
      }
    };
    const readContacts = async () => {
      const rows: ClickContactInput[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase.from("contacts")
          .select("id, email, first_name, last_name, tags, custom_fields")
          .eq("user_id", userId).order("email").range(from, from + PAGE_SIZE - 1).returns<ClickContactInput[]>();
        if (error) throw new Error(error.message);
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE_SIZE) return rows;
      }
    };
    const [mailRows, campaignRows, contacts] = await Promise.all([readMails(), readCampaigns(), readContacts()]);

    const events: ClickEventInput[] = [];
    for (const row of mailRows) {
      const emails = row.to_email.split(",").map((email) => email.trim()).filter(Boolean);
      for (const [url, count] of clickEntries(row.link_clicks)) {
        for (const email of emails) events.push({ url, email, contactId: row.contact_id, clickedAt: row.clicked_at, count, source: row.subject || "Email individuel" });
      }
    }
    for (const row of campaignRows) {
      const source = row.campaigns?.name || row.campaigns?.subject || "Campagne";
      for (const [url, count] of clickEntries(row.link_clicks)) {
        events.push({ url, email: row.email, contactId: row.contact_id, clickedAt: row.clicked_at, count, source });
      }
    }

    const links = aggregateLinkClicks(events, contacts);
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
