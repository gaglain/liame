export type ClickEventInput = {
  url: string;
  email: string;
  contactId?: string | null;
  clickedAt: string | null;
  count: number;
  source: string;
};

export type ClickContactInput = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  tags: string[] | null;
  custom_fields: unknown;
};

export type LinkClickContact = {
  email: string;
  contactId: string | null;
  name: string;
  structure: string;
  orfeoLinked: boolean;
  clicks: number;
  firstClickedAt: string | null;
  sources: string[];
};

export type LinkClickGroup = {
  url: string;
  clicks: number;
  contacts: LinkClickContact[];
};

function contactFields(contact: ClickContactInput | undefined) {
  const custom = (contact?.custom_fields ?? {}) as Record<string, unknown>;
  return {
    name: contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "",
    structure: String(custom["structure"] ?? "") || contact?.tags?.[0] || "",
    orfeoLinked: Boolean(custom["orfeo_person_id"] || custom["orfeo_id"] || custom["orfeo_structure_id"]),
  };
}

/** Aggregate real per-URL counters without duplicating a contact who received several emails. */
export function aggregateLinkClicks(events: ClickEventInput[], contacts: ClickContactInput[]): LinkClickGroup[] {
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const byEmail = new Map(contacts.map((contact) => [contact.email.toLowerCase(), contact]));
  const groups = new Map<string, Map<string, LinkClickContact>>();

  for (const event of events) {
    const url = event.url.trim();
    const email = event.email.trim().toLowerCase();
    const count = Math.max(0, Math.floor(event.count));
    if (!url || !email || count === 0) continue;
    const contact = (event.contactId ? byId.get(event.contactId) : undefined) ?? byEmail.get(email);
    const fields = contactFields(contact);
    const byContact = groups.get(url) ?? new Map<string, LinkClickContact>();
    const current = byContact.get(email) ?? {
      email,
      contactId: contact?.id ?? event.contactId ?? null,
      ...fields,
      clicks: 0,
      firstClickedAt: null,
      sources: [],
    };
    current.clicks += count;
    if (event.clickedAt && (!current.firstClickedAt || event.clickedAt < current.firstClickedAt)) current.firstClickedAt = event.clickedAt;
    if (event.source && !current.sources.includes(event.source)) current.sources.push(event.source);
    if (!current.contactId && contact) current.contactId = contact.id;
    byContact.set(email, current);
    groups.set(url, byContact);
  }

  return [...groups.entries()]
    .map(([url, byContact]) => {
      const rows = [...byContact.values()].sort((a, b) =>
        (b.firstClickedAt ?? "").localeCompare(a.firstClickedAt ?? "") || a.email.localeCompare(b.email),
      );
      return { url, clicks: rows.reduce((sum, row) => sum + row.clicks, 0), contacts: rows };
    })
    .sort((a, b) => b.clicks - a.clicks || a.url.localeCompare(b.url));
}
