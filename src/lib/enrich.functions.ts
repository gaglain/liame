import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** Mailbox providers: their domain says nothing about the person's company. */
const FREE_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "outlook.fr",
  "hotmail.com",
  "hotmail.fr",
  "live.com",
  "live.fr",
  "msn.com",
  "yahoo.com",
  "yahoo.fr",
  "ymail.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "gmx.com",
  "gmx.fr",
  "protonmail.com",
  "proton.me",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "sfr.fr",
  "laposte.net",
  "bbox.fr",
  "numericable.fr",
]);

const ROLE_LOCALS = new Set([
  "info",
  "contact",
  "hello",
  "bonjour",
  "sales",
  "support",
  "admin",
  "office",
  "team",
  "no-reply",
  "noreply",
  "billing",
  "compta",
  "rh",
  "hr",
  "jobs",
  "marketing",
  "press",
  "presse",
  "service",
  "commercial",
  "direction",
]);

const PARTICLES = new Set(["de", "du", "des", "le", "la", "van", "von", "da", "di", "del", "dos", "el"]);

function titleCase(word: string) {
  return word
    .split(/([-'])/)
    .map((part) => (part === "-" || part === "'" ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join("");
}

/** Guess a person's name from the local part: j.dupont, marie-claire_martin, mdupont… */
export function guessName(email: string): { first: string | null; last: string | null; role: boolean } {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const bare = local.replace(/\+.*$/, "");
  if (ROLE_LOCALS.has(bare)) return { first: null, last: null, role: true };

  let parts = bare
    .split(/[._\s]+/)
    .map((p) => p.replace(/\d+/g, "").trim())
    .filter((p) => p.length > 0);

  // camelCase fallback: JeanDupont -> jean dupont
  if (parts.length === 1) {
    const camel = bare.replace(/\d+/g, "").replace(/([a-z])([A-Z])/g, "$1 $2");
    if (camel.includes(" ")) parts = camel.split(" ");
  }

  if (parts.length === 0) return { first: null, last: null, role: false };

  if (parts.length === 1) {
    const only = parts[0]!;
    if (only.length < 3) return { first: null, last: null, role: false };
    return { first: titleCase(only), last: null, role: false };
  }

  const first = parts[0]!;
  const rest = parts.slice(1).filter((p) => p.length > 1 || PARTICLES.has(p));
  const last = rest.join(" ");
  // Single-letter first part is an initial, not a first name (j.dupont)
  if (first.length === 1) return { first: null, last: last ? titleCase(last) : null, role: false };
  return { first: titleCase(first), last: last ? rest.map(titleCase).join(" ") : null, role: false };
}

function companyFromDomain(domain: string) {
  const base = domain.replace(/^www\./, "").split(".")[0] ?? domain;
  return base
    .split(/[-_]/)
    .filter(Boolean)
    .map(titleCase)
    .join(" ");
}

function linkedinPeopleUrl(query: string) {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
}

function linkedinCompanyUrl(query: string) {
  return `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(query)}`;
}

function googleSearchUrl(query: string) {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function twitterSearchUrl(query: string) {
  return `https://x.com/search?q=${encodeURIComponent(query)}&f=user`;
}

const CITY_HINTS =
  /\b(\d{5})\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’\-]+(?:\s[A-Za-zÀ-ÖØ-öø-ÿ'’\-]+){0,2})/;

function textFromHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchPage(url: string) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; ContactEnrichment/1.0)" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return { url: res.url, html: (await res.text()).slice(0, 200_000) };
  } catch {
    return null;
  }
}

type Site = {
  website: string;
  name: string | null;
  description: string | null;
  linkedin: string | null;
  twitter: string | null;
  city: string | null;
  postalCode: string | null;
  text: string;
};

/** Read the public homepage + about/contact pages of a real company website. */
async function readSite(domain: string): Promise<Site | null> {
  let home: { url: string; html: string } | null = null;
  for (const url of [`https://${domain}`, `https://www.${domain}`]) {
    home = await fetchPage(url);
    if (home) break;
  }
  if (!home) return null;

  const html = home.html;
  const site = html.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i)?.[1];
  const title = html.match(/<title[^>]*>([^<]{2,160})<\/title>/i)?.[1];
  const desc = html.match(/name=["']description["'][^>]*content=["']([^"']{2,300})["']/i)?.[1];
  const li = html.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/[A-Za-z0-9_\-.%]+/i)?.[0];
  const tw = html.match(/https?:\/\/(?:www\.)?(?:twitter|x)\.com\/(?!share|intent)[A-Za-z0-9_]{2,20}/i)?.[0];
  const name = (site ?? title ?? "").split(/\s[|\-–—·]\s/)[0]?.trim() ?? "";

  const base = home.url.replace(/\/$/, "");
  const extras = await Promise.all(
    ["/contact", "/a-propos", "/about", "/mentions-legales"].map((path) => fetchPage(`${base}${path}`)),
  );
  const combined = [html, ...extras.filter(Boolean).map((page) => page!.html)].join(" ");
  const cityMatch = combined.match(CITY_HINTS);

  return {
    website: base,
    name: name.length > 1 && name.length < 80 ? name : null,
    description: desc?.trim() ?? null,
    linkedin: li ?? null,
    twitter: tw ?? null,
    city: cityMatch?.[2]?.trim() ?? null,
    postalCode: cityMatch?.[1] ?? null,
    text: textFromHtml(combined).slice(0, 6000),
  };
}

type AiProfile = {
  company_name: string | null;
  city: string | null;
  country: string | null;
  industry: string | null;
  confidence: number;
};

const AI_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["company_name", "city", "country", "industry", "confidence"],
  properties: {
    company_name: { type: ["string", "null"] },
    city: { type: ["string", "null"] },
    country: { type: ["string", "null"] },
    industry: { type: ["string", "null"] },
    confidence: { type: "number" },
  },
} as const;

/** Read the company pages with Lovable AI to extract city, country and industry. */
async function aiCompanyProfile(domain: string, site: Site): Promise<AiProfile | null> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey || !site.text) return null;
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": apiKey,
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "You extract firmographic data from website text. Answer only with data supported by the text. Use null when unknown. confidence is 0-100 for how certain the extraction is.",
          },
          {
            role: "user",
            content: `Domain: ${domain}\nWebsite text:\n${site.text}`,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "company_profile", strict: true, schema: AI_SCHEMA },
        },
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content) as AiProfile;
    return {
      company_name: parsed.company_name ?? null,
      city: parsed.city ?? null,
      country: parsed.country ?? null,
      industry: parsed.industry ?? null,
      confidence: Number.isFinite(parsed.confidence) ? Math.max(0, Math.min(100, parsed.confidence)) : 0,
    };
  } catch {
    return null;
  }
}

/** Job function deduced from the mailbox local part (director@, ceo@, rh@…). */
const JOB_PATTERNS: [RegExp, string][] = [
  [/\b(ceo|pdg|founder|fondateur|dirigeant|gerant|direction)\b/, "Direction générale"],
  [/\b(cto|dsi|it|informatique|tech)\b/, "Technique / IT"],
  [/\b(cfo|daf|compta|finance|billing|facturation)\b/, "Finance"],
  [/\b(rh|hr|recrutement|talent|jobs)\b/, "Ressources humaines"],
  [/\b(marketing|communication|comm|growth|social)\b/, "Marketing"],
  [/\b(sales|commercial|vente|ventes|bd|business)\b/, "Commercial"],
  [/\b(support|sav|service|help|aide)\b/, "Support client"],
  [/\b(achat|achats|purchasing|procurement)\b/, "Achats"],
];

function jobFromLocal(email: string) {
  const local = (email.split("@")[0] ?? "").toLowerCase().replace(/[._-]+/g, " ");
  for (const [pattern, label] of JOB_PATTERNS) if (pattern.test(local)) return label;
  return null;
}


const CONTACT_COLUMNS =
  "id, email, first_name, last_name, company_id, list_id, status, tags, in_crm, custom_fields, created_at";

type Row = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  company_id: string | null;
  list_id: string | null;
  status: string;
  tags: string[] | null;
  in_crm: boolean;
  custom_fields: Record<string, Json> | null;
  created_at: string;
};

function enriched(row: Row) {
  return Boolean(row.custom_fields?.["enriched_at"]);
}

export const getEnrichment = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        listId: z.string().uuid().optional(),
        search: z.string().max(200).optional(),
        onlyMissing: z.boolean().default(false),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data, context }) => {
    let memberIds: string[] = [];
    if (data.listId) {
      const { data: m } = await context.supabase
        .from("contact_list_members")
        .select("contact_id")
        .eq("user_id", context.userId)
        .eq("list_id", data.listId)
        .limit(1000);
      memberIds = (m ?? []).map((r) => r.contact_id);
    }
    let query = context.supabase
      .from("contacts")
      .select(CONTACT_COLUMNS)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (data.listId) {
      query = memberIds.length > 0
        ? query.or(`list_id.eq.${data.listId},id.in.(${memberIds.slice(0, 500).join(",")})`)
        : query.eq("list_id", data.listId);
    }
    if (data.search) {
      for (const w of data.search.replace(/[,()%*]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 8)) {
        query = query.ilike("search_text", `%${w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}%`);
      }
    }

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);

    const { data: lists } = await context.supabase
      .from("contact_lists")
      .select("id, name")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    const all = (rows ?? []) as Row[];
    const contacts = (data.onlyMissing ? all.filter((row) => !enriched(row)) : all).map((row) => {
      const custom = row.custom_fields ?? {};
      return {
        id: row.id,
        email: row.email,
        first_name: row.first_name,
        last_name: row.last_name,
        status: row.status,
        in_crm: row.in_crm,
        enriched_at: (custom["enriched_at"] as string | undefined) ?? null,
        company_name: (custom["company_name"] as string | undefined) ?? null,
        company_website: (custom["company_website"] as string | undefined) ?? null,
        company_linkedin: (custom["company_linkedin"] as string | undefined) ?? null,
        linkedin_search: (custom["linkedin_search"] as string | undefined) ?? null,
        google_search: (custom["google_search"] as string | undefined) ?? null,
        twitter_url:
          (custom["twitter_url"] as string | undefined) ?? (custom["twitter_search"] as string | undefined) ?? null,
        city: (custom["city"] as string | undefined) ?? null,
        country: (custom["country"] as string | undefined) ?? null,
        industry: (custom["industry"] as string | undefined) ?? null,
        job_title: (custom["job_title"] as string | undefined) ?? null,
        confidence: (custom["confidence"] as number | undefined) ?? null,
        job_hint: (custom["job_hint"] as string | undefined) ?? null,

      };
    });

    return {
      contacts,
      lists: lists ?? [],
      totals: {
        contacts: all.length,
        enriched: all.filter(enriched).length,
        with_name: all.filter((row) => row.first_name || row.last_name).length,
        with_company: all.filter((row) => Boolean(row.custom_fields?.["company_name"])).length,
      },
    };
  });

export const enrichContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        ids: z.array(z.string().uuid()).max(500).optional(),
        listId: z.string().uuid().optional(),
        onlyMissing: z.boolean().default(true),
        max: z.number().int().min(1).max(300).default(100),
        linkCompanies: z.boolean().default(true),
      })
      .parse(data ?? {}),
  )
  .handler(async ({ data, context }) => {
    let memberIds: string[] = [];
    if (!data.ids?.length && data.listId) {
      const { data: m } = await context.supabase
        .from("contact_list_members")
        .select("contact_id")
        .eq("user_id", context.userId)
        .eq("list_id", data.listId)
        .limit(1000);
      memberIds = (m ?? []).map((r) => r.contact_id);
    }
    let query = context.supabase
      .from("contacts")
      .select(CONTACT_COLUMNS)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (data.ids?.length) query = query.in("id", data.ids);
    else if (data.listId) {
      query = memberIds.length > 0
        ? query.or(`list_id.eq.${data.listId},id.in.(${memberIds.slice(0, 500).join(",")})`)
        : query.eq("list_id", data.listId);
    }

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);

    let targets = (rows ?? []) as Row[];
    if (data.onlyMissing && !data.ids?.length) targets = targets.filter((row) => !enriched(row));
    targets = targets.slice(0, data.max);

    // One site lookup per domain, shared by every contact of that domain.
    const domains = [
      ...new Set(
        targets
          .map((row) => row.email.split("@")[1]?.toLowerCase() ?? "")
          .filter((domain) => domain && !FREE_DOMAINS.has(domain)),
      ),
    ];

    const siteByDomain = new Map<string, Site | null>();
    const aiByDomain = new Map<string, AiProfile | null>();
    const chunkSize = 6;
    for (let i = 0; i < domains.length; i += chunkSize) {
      const chunk = domains.slice(i, i + chunkSize);
      const results = await Promise.all(chunk.map((domain) => readSite(domain)));
      chunk.forEach((domain, index) => siteByDomain.set(domain, results[index] ?? null));
      const profiles = await Promise.all(
        chunk.map((domain) => {
          const site = siteByDomain.get(domain);
          return site ? aiCompanyProfile(domain, site) : Promise.resolve(null);
        }),
      );
      chunk.forEach((domain, index) => aiByDomain.set(domain, profiles[index] ?? null));
    }


    const companyIdByDomain = new Map<string, string>();
    if (data.linkCompanies && domains.length) {
      const { data: existing } = await context.supabase
        .from("companies")
        .select("id, domain")
        .eq("user_id", context.userId)
        .in("domain", domains);
      for (const company of existing ?? []) {
        if (company.domain) companyIdByDomain.set(company.domain.toLowerCase(), company.id);
      }
    }

    let updated = 0;
    let namesFound = 0;
    let companiesFound = 0;
    let linkedinFound = 0;

    for (const row of targets) {
      const domain = row.email.split("@")[1]?.toLowerCase() ?? "";
      const professional = Boolean(domain) && !FREE_DOMAINS.has(domain);
      const site = professional ? (siteByDomain.get(domain) ?? null) : null;
      const ai = professional ? (aiByDomain.get(domain) ?? null) : null;
      const guess = guessName(row.email);

      const companyName = professional ? (ai?.company_name ?? site?.name ?? companyFromDomain(domain)) : null;
      const fullName = [guess.first, guess.last].filter(Boolean).join(" ");
      const personQuery = [fullName || row.email.split("@")[0], companyName].filter(Boolean).join(" ");
      const city = ai?.city ?? site?.city ?? null;
      const industry = ai?.industry ?? null;
      const jobTitle = jobFromLocal(row.email);

      // Confidence: what we actually verified, not what we guessed.
      let confidence = 20;
      if (professional) confidence += 15;
      if (site?.website) confidence += 15;
      if (site?.name || ai?.company_name) confidence += 10;
      if (guess.first && guess.last) confidence += 15;
      else if (guess.first || guess.last) confidence += 7;
      if (city) confidence += 8;
      if (industry) confidence += 8;
      if (site?.linkedin) confidence += 7;
      if (jobTitle) confidence += 5;
      if (guess.role) confidence -= 15;
      if (ai?.confidence) confidence = Math.round((confidence + ai.confidence) / 2 + 5);
      confidence = Math.max(5, Math.min(99, confidence));

      const custom: Record<string, Json> = { ...(row.custom_fields ?? {}) };
      custom["enriched_at"] = new Date().toISOString();
      custom["enrichment_source"] = ai ? "web+ai" : "web";
      custom["email_type"] = guess.role ? "role" : professional ? "professional" : "personal";
      custom["confidence"] = confidence;
      if (companyName) {
        custom["company_name"] = companyName;
        custom["company_domain"] = domain;
        companiesFound += 1;
      }
      if (site?.website) custom["company_website"] = site.website;
      if (site?.description) custom["company_description"] = site.description.slice(0, 300);
      if (city) custom["city"] = city;
      if (site?.postalCode) custom["postal_code"] = site.postalCode;
      if (ai?.country) custom["country"] = ai.country;
      if (industry) custom["industry"] = industry;
      if (jobTitle) custom["job_title"] = jobTitle;
      if (site?.twitter) custom["twitter_url"] = site.twitter;
      else if (companyName) custom["twitter_search"] = twitterSearchUrl(companyName);
      if (site?.linkedin) {
        custom["company_linkedin"] = site.linkedin;
        linkedinFound += 1;
      } else if (companyName) {
        custom["company_linkedin_search"] = linkedinCompanyUrl(companyName);
      }
      if (!guess.role) {
        custom["linkedin_search"] = linkedinPeopleUrl(personQuery);
        custom["google_search"] = googleSearchUrl(`${personQuery} linkedin`);
      }
      if (guess.role) custom["job_hint"] = "generic";


      const patch: Record<string, unknown> = { custom_fields: custom };
      if (!row.first_name && guess.first) {
        patch["first_name"] = guess.first;
        namesFound += 1;
      }
      if (!row.last_name && guess.last) patch["last_name"] = guess.last;

      if (data.linkCompanies && companyName && !row.company_id) {
        let companyId = companyIdByDomain.get(domain);
        if (!companyId) {
          const { data: created } = await context.supabase
            .from("companies")
            .insert({ user_id: context.userId, name: companyName, domain, notes: site?.description ?? null })
            .select("id")
            .single();
          if (created?.id) {
            companyId = created.id;
            companyIdByDomain.set(domain, created.id);
          }
        }
        if (companyId) patch["company_id"] = companyId;
      }

      const { error: updateError } = await context.supabase
        .from("contacts")
        .update(patch as never)
        .eq("id", row.id)
        .eq("user_id", context.userId);
      if (!updateError) updated += 1;
    }

    return { updated, namesFound, companiesFound, linkedinFound, scanned: targets.length };
  });
