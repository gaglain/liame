/**
 * Contact & Orfeo structure filtering rules for creating smart/filtered contact lists.
 */
import { z } from "zod";

export const ContactFilterRulesSchema = z.object({
  postalExact: z.string().trim().max(300).default(""),
  postalStartsWith: z.string().trim().max(300).default(""),
  keywords: z.string().trim().max(300).default(""),
  region: z.string().trim().max(120).default(""),
  department: z.string().trim().max(120).default(""),
  city: z.string().trim().max(120).default(""),
  country: z.string().trim().max(120).default(""),
  role: z.string().trim().max(120).default(""),
  categoryOrTag: z.string().trim().max(120).default(""),
  category: z.string().trim().max(120).default(""),
  tag: z.string().trim().max(120).default(""),
  periods: z.array(z.number().int().min(1).max(12)).max(12).default([]),
  emailStatus: z.enum(["all", "valid", "not_invalid"]).default("all"),
  hasPhone: z.boolean().default(false),
  hasNotes: z.boolean().default(false),
  onlyOrfeoStructure: z.boolean().default(false),
});

export type ContactFilterRules = z.infer<typeof ContactFilterRulesSchema>;

export const EMPTY_CONTACT_FILTERS: ContactFilterRules = {
  postalExact: "",
  postalStartsWith: "",
  keywords: "",
  region: "",
  department: "",
  city: "",
  country: "",
  role: "",
  categoryOrTag: "",
  category: "",
  tag: "",
  periods: [],
  emailStatus: "all",
  hasPhone: false,
  hasNotes: false,
  onlyOrfeoStructure: false,
};

export type FilterableContact = {
  id: string;
  email: string;
  status: string;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  tags?: string[] | null;
  custom_fields?: unknown;
};

export type OrfeoStructureMeta = {
  zipcode: string;
  city: string;
  notes: string;
  periods: number[];
  name: string;
  category: string;
  tags: string[];
};

export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function splitList(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function cfString(cf: Record<string, unknown>, key: string): string {
  const v = cf[key];
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
}

export function extractStructureMeta(data: unknown): OrfeoStructureMeta {
  const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const rawPeriods = Array.isArray(obj["periods"]) ? obj["periods"] : [];
  const periods = rawPeriods
    .map((p) => Number(p))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
  const rawCat = obj["category"];
  const category =
    rawCat && typeof rawCat === "object" && typeof (rawCat as Record<string, unknown>)["name"] === "string"
      ? String((rawCat as Record<string, unknown>)["name"]).trim()
      : typeof rawCat === "string"
        ? rawCat.trim()
        : "";
  const rawTags = Array.isArray(obj["tags"]) ? obj["tags"] : [];
  const tags = rawTags
    .map((t) =>
      t && typeof t === "object" && typeof (t as Record<string, unknown>)["name"] === "string"
        ? String((t as Record<string, unknown>)["name"]).trim()
        : typeof t === "string"
          ? t.trim()
          : "",
    )
    .filter(Boolean);
  return {
    zipcode: typeof obj["zipcode"] === "string" ? obj["zipcode"].trim() : "",
    city: typeof obj["city"] === "string" ? obj["city"].trim() : "",
    notes: typeof obj["notes"] === "string" ? obj["notes"].trim() : "",
    name: typeof obj["name"] === "string" ? obj["name"].trim() : "",
    periods,
    category,
    tags,
  };
}

export function matchesContactFilters(
  contact: FilterableContact,
  rules: ContactFilterRules,
  structure?: OrfeoStructureMeta | null,
): boolean {
  const cf =
    contact.custom_fields && typeof contact.custom_fields === "object"
      ? (contact.custom_fields as Record<string, unknown>)
      : {};

  const orfeoStructId = cfString(cf, "orfeo_structure_id");
  if (rules.onlyOrfeoStructure && !orfeoStructId) return false;

  if (rules.emailStatus === "valid" && contact.status !== "valid") return false;
  if (rules.emailStatus === "not_invalid" && contact.status === "invalid") return false;
  if (rules.hasPhone && !(contact.phone ?? "").trim()) return false;

  const notes = structure?.notes ?? "";
  if (rules.hasNotes && !notes) return false;

  const postal = (cfString(cf, "code_postal") || structure?.zipcode || "").replace(/\s+/g, "");
  const exactList = splitList(rules.postalExact).map((p) => p.replace(/\s+/g, ""));
  if (exactList.length > 0 && !exactList.includes(postal)) return false;

  const prefixList = splitList(rules.postalStartsWith).map((p) => p.replace(/\s+/g, ""));
  if (prefixList.length > 0 && !prefixList.some((pref) => postal.startsWith(pref))) return false;

  if (rules.region) {
    if (normalizeSearch(cfString(cf, "region")) !== normalizeSearch(rules.region)) return false;
  }
  if (rules.department) {
    if (normalizeSearch(cfString(cf, "departement")) !== normalizeSearch(rules.department)) return false;
  }
  if (rules.city) {
    const city = cfString(cf, "ville") || structure?.city || "";
    if (!normalizeSearch(city).includes(normalizeSearch(rules.city))) return false;
  }
  if (rules.country) {
    if (normalizeSearch(cfString(cf, "pays")) !== normalizeSearch(rules.country)) return false;
  }
  if (rules.role) {
    if (!normalizeSearch(cfString(cf, "fonction")).includes(normalizeSearch(rules.role))) return false;
  }

  if (rules.periods.length > 0) {
    const periods = structure?.periods ?? [];
    if (!rules.periods.some((m) => periods.includes(m))) return false;
  }

  if (rules.category) {
    if (normalizeSearch(structure?.category ?? "") !== normalizeSearch(rules.category)) return false;
  }
  if (rules.tag) {
    const wanted = normalizeSearch(rules.tag);
    const allTags = [...(structure?.tags ?? []), ...(contact.tags ?? [])].map(normalizeSearch);
    if (!allTags.includes(wanted)) return false;
  }

  const haystack = normalizeSearch(
    [
      contact.email,
      contact.first_name ?? "",
      contact.last_name ?? "",
      ...(contact.tags ?? []),
      cfString(cf, "structure"),
      cfString(cf, "ville"),
      cfString(cf, "departement"),
      cfString(cf, "region"),
      cfString(cf, "adresse"),
      cfString(cf, "fonction"),
      cfString(cf, "categorie"),
      structure?.name ?? "",
      structure?.category ?? "",
      ...(structure?.tags ?? []),
      notes,
    ].join(" "),
  );

  if (rules.categoryOrTag) {
    const needle = normalizeSearch(rules.categoryOrTag);
    if (!haystack.includes(needle)) return false;
  }

  if (rules.keywords) {
    const words = rules.keywords
      .split(/[\s,;]+/)
      .map(normalizeSearch)
      .filter(Boolean);
    if (words.length > 0 && !words.every((w) => haystack.includes(w))) return false;
  }

  return true;
}