import { z } from "zod";

export const FIELD_TYPES = ["text", "textarea", "email", "phone", "number", "date", "select", "radio", "checkbox", "datepoll", "media", "file", "heading"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const fieldSchema = z.object({
  id: z.string().max(60),
  key: z.string().trim().min(1).max(60).regex(/^[a-z0-9_]+$/),
  label: z.string().max(500),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  placeholder: z.string().max(300).default(""),
  options: z.array(z.string().max(300)).max(100).default([]),
  crmField: z.string().max(60).default(""),
  /** media question: file stored in the owner's form-media folder, or a direct https link. */
  mediaPath: z.string().max(500).default(""),
  mediaUrl: z.string().max(1000).default(""),
  mediaKind: z.enum(["video", "audio"]).default("video"),
});
export type FormField = z.infer<typeof fieldSchema>;

export const DATE_FORMATS = ["dd/mm/yyyy", "dd/mm/yy", "mm/dd/yyyy", "yyyy-mm-dd"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** Display an ISO date answer (YYYY-MM-DD) in the chosen format; returns the input unchanged when it is not an ISO date. */
export function formatDateAnswer(value: string, format: DateFormat = "dd/mm/yyyy"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return value;
  const [, y, mo, d] = m as unknown as [string, string, string, string];
  switch (format) {
    case "dd/mm/yy": return `${d}/${mo}/${y.slice(2)}`;
    case "mm/dd/yyyy": return `${mo}/${d}/${y}`;
    case "yyyy-mm-dd": return `${y}-${mo}-${d}`;
    default: return `${d}/${mo}/${y}`;
  }
}

export const SHARE_MODES = ["none", "totals", "names"] as const;
export type ShareMode = (typeof SHARE_MODES)[number];

export const settingsSchema = z.object({
  listId: z.string().max(40).default(""),
  dateFormat: z.enum(DATE_FORMATS).default("dd/mm/yyyy"),
  mailboxId: z.string().max(40).default(""),
  notifyEmail: z.string().max(4000).default(""),
  buttonLabel: z.string().max(100).default(""),
  thankYou: z.string().max(2000).default(""),
  redirectUrl: z.string().max(1000).default(""),
  accent: z.string().max(20).default(""),
  /** What respondents see of the other answers (date polls and timed comments). */
  shareResults: z.enum(SHARE_MODES).default("none"),
  autoReply: z.object({ enabled: z.boolean().default(false), subject: z.string().max(300).default(""), html: z.string().max(100000).default("") }).default({ enabled: false, subject: "", html: "" }),
});
export type FormSettings = Partial<z.infer<typeof settingsSchema>>;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Replace {{key}} placeholders with answers; supports {{key|fallback}}. */
export function renderTemplate(tpl: string, vars: Record<string, string>, html: boolean) {
  return tpl.replace(/\{\{\s*([a-z0-9_]+)\s*(?:\|([^}]*))?\}\}/gi, (_m, k: string, fb?: string) => {
    const v = vars[k.toLowerCase()] || fb || "";
    return html ? escape(v) : v;
  });
}

export function keyFromLabel(label: string) {
  return label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 50) || "champ";
}

/** Split a free-text list of recipients (comma, semicolon, space or new line) into unique valid emails. */
export function parseRecipients(raw: string): string[] {
  const out = new Set<string>();
  for (const p of (raw || "").split(/[\s,;]+/)) {
    const e = p.trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) out.add(e);
  }
  return [...out].slice(0, 50);
}

// ---------- Date polls (Framadate-like) ----------
export const VOTES = ["yes", "maybe", "no"] as const;
export type Vote = (typeof VOTES)[number];
export const VOTE_LABEL: Record<Vote, string> = { yes: "Oui", maybe: "Si besoin", no: "Non" };
const SLOT_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
export const isSlot = (s: string) => SLOT_RE.test(s);

/** A date-poll answer is stored as "2027-01-12T14:00=yes, 2027-01-13=maybe". */
export function encodeDatePoll(votes: Record<string, Vote | undefined>): string[] {
  return Object.entries(votes).filter(([s, v]) => isSlot(s) && v).map(([s, v]) => `${s}=${v}`);
}
export function parseDatePoll(answer: string): Record<string, Vote> {
  const out: Record<string, Vote> = {};
  for (const part of (answer || "").split(",")) {
    const [slot, vote] = part.trim().split("=");
    if (slot && isSlot(slot) && (VOTES as readonly string[]).includes(vote ?? "")) out[slot] = vote as Vote;
  }
  return out;
}
/** "2027-01-12T14:00" → "12/01/2027 14:00" in the form's date format. */
export function formatSlot(slot: string, format: DateFormat = "dd/mm/yyyy"): string {
  const [d, t] = slot.split("T");
  return formatDateAnswer(d ?? "", format) + (t ? ` ${t}` : "");
}
export function formatDatePollAnswer(answer: string, format: DateFormat = "dd/mm/yyyy"): string {
  return Object.entries(parseDatePoll(answer)).map(([s, v]) => `${formatSlot(s, format)} : ${VOTE_LABEL[v]}`).join(" · ");
}

// ---------- Timed comments on a video or audio ----------
export type TimedComment = { seconds: number; text: string };

/** 83 → "1:23", 3723 → "1:02:03". */
export function formatTimecode(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}
export function parseTimecode(code: string): number | null {
  if (!/^\d+(:\d{1,2}){1,2}$/.test(code.trim())) return null;
  return code.trim().split(":").reduce((acc, p) => acc * 60 + Number(p), 0);
}
/** One comment per line: "[1:23] texte". */
export function encodeTimedComment(c: TimedComment): string {
  return `[${formatTimecode(c.seconds)}] ${c.text.replace(/\s+/g, " ").trim()}`;
}
export function parseTimedComments(answer: string): TimedComment[] {
  const out: TimedComment[] = [];
  for (const line of (answer || "").split("\n")) {
    const m = /^\[([\d:]+)\]\s*(.+)$/.exec(line.trim());
    const seconds = m ? parseTimecode(m[1] ?? "") : null;
    if (m && seconds !== null) out.push({ seconds, text: m[2] ?? "" });
  }
  return out.sort((a, b) => a.seconds - b.seconds);
}

/** Name shown next to shared answers: first/last name questions, else the first short-text answer. */
export function respondentName(fields: FormField[], answers: Record<string, string>): string {
  const pick = (crm: string) => { const f = fields.find((x) => x.crmField === crm); return f ? (answers[f.key] ?? "").trim() : ""; };
  const full = [pick("first_name"), pick("last_name")].filter(Boolean).join(" ");
  if (full) return full.slice(0, 80);
  const firstText = fields.find((f) => f.type === "text");
  return ((firstText && answers[firstText.key]) || "").trim().slice(0, 80) || "Anonyme";
}

/** Title of a duplicated form, kept within the 200-character title limit. */
export function duplicateTitle(title: string): string {
  const suffix = " (copie)";
  return `${title.trim().slice(0, 200 - suffix.length)}${suffix}`;
}
