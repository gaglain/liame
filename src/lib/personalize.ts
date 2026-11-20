/**
 * Advanced email personalisation (Lemlist-style):
 * - Variables with fallback: {{first_name|Bonjour}}, {{prenom|Madame, Monsieur}}, {{structure|votre salle}}
 * - Spintax variations: {Bonjour|Salut|Hello} {comment allez-vous|j'espère que vous allez bien}
 *   (supports nested groups and leaves {{variables}} untouched).
 */

export type PersonalizeVars = Record<string, string | number | null | undefined>;

/** Resolve spintax blocks `{a|b|c}` from innermost to outermost. */
export function resolveSpintax(input: string, rng: () => number = Math.random): string {
  if (!input.includes("{") || !input.includes("|")) return input;
  // Protect {{...}} template tags so they are never treated as spintax.
  const tokens: string[] = [];
  let text = input.replace(/\{\{[\s\S]*?\}\}/g, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `\u0000T${idx}\u0000`;
  });

  const inner = /\{([^{}]*\|[^{}]*)\}/g;
  for (let pass = 0; pass < 10; pass += 1) {
    let changed = false;
    text = text.replace(inner, (_m, body: string) => {
      changed = true;
      const options = body.split("|");
      const pick = Math.min(options.length - 1, Math.max(0, Math.floor(rng() * options.length)));
      return options[pick] ?? "";
    });
    if (!changed) break;
  }

  return text.replace(/\u0000T(\d+)\u0000/g, (_m, idx: string) => tokens[Number(idx)] ?? "");
}

function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const ALIASES: Record<string, string[]> = {
  prenom: ["first_name", "prenom", "firstname"],
  first_name: ["first_name", "prenom", "firstname"],
  nom: ["last_name", "nom", "lastname"],
  last_name: ["last_name", "nom", "lastname"],
  structure: ["structure", "company", "organisation", "lieu", "salle"],
  company: ["company", "structure", "organisation"],
  ville: ["ville", "city"],
  city: ["city", "ville"],
  poste: ["poste", "role", "title", "fonction"],
  email: ["email", "mail"],
};

/** Lookup a variable value with FR/EN aliases. */
function lookupVar(vars: PersonalizeVars, rawKey: string): string {
  const norm = normalizeKey(rawKey);
  const candidates = ALIASES[norm] ?? [rawKey.trim(), norm];
  for (const key of candidates) {
    const direct = vars[key];
    if (direct !== undefined && direct !== null && String(direct).trim() !== "") {
      return String(direct).trim();
    }
  }
  for (const [k, v] of Object.entries(vars)) {
    if (normalizeKey(k) === norm && v !== undefined && v !== null && String(v).trim() !== "") {
      return String(v).trim();
    }
  }
  return "";
}

/**
 * Render `{{field|fallback}}` variables and `{a|b}` spintax.
 * Set `escapeHtml` to true when interpolating into HTML bodies.
 */
export function renderPersonalizedText(
  input: string,
  vars: PersonalizeVars,
  options?: { escapeHtml?: boolean; encodeUri?: boolean; rng?: () => number },
): string {
  const escapeHtml = options?.escapeHtml ?? false;
  const encodeUri = options?.encodeUri ?? false;
  const rng = options?.rng ?? Math.random;

  const withVars = input.replace(/\{\{\s*([^}|]+?)(?:\|([^}]*))?\s*\}\}/g, (_match, rawKey: string, rawFallback?: string) => {
    // Preserve orfeo.* placeholders if they were not supplied in vars
    const trimmedKey = rawKey.trim();
    const val = lookupVar(vars, trimmedKey);
    const resolved = val || (rawFallback !== undefined ? rawFallback.trim() : "");
    if (encodeUri) return encodeURIComponent(resolved);
    if (escapeHtml) return resolved.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return resolved;
  });

  return resolveSpintax(withVars, rng);
}

/** Build a contact variable dictionary from a CRM contact row. */
export function contactVars(contact: {
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  tags?: string[] | null;
  custom_fields?: unknown;
}): PersonalizeVars {
  const cf = (contact.custom_fields && typeof contact.custom_fields === "object"
    ? (contact.custom_fields as Record<string, unknown>)
    : {});
  const out: PersonalizeVars = {
    email: contact.email,
    first_name: contact.first_name ?? "",
    last_name: contact.last_name ?? "",
    structure: (typeof cf["structure"] === "string" && cf["structure"]) || contact.tags?.[0] || "",
  };
  for (const [k, v] of Object.entries(cf)) {
    if (typeof v === "string" || typeof v === "number") {
      out[k] = v;
    }
  }
  return out;
}