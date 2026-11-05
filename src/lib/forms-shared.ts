import { z } from "zod";

export const FIELD_TYPES = ["text", "textarea", "email", "phone", "number", "date", "select", "radio", "checkbox", "heading"] as const;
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
});
export type FormField = z.infer<typeof fieldSchema>;

export const settingsSchema = z.object({
  listId: z.string().max(40).default(""),
  mailboxId: z.string().max(40).default(""),
  notifyEmail: z.string().max(4000).default(""),
  buttonLabel: z.string().max(100).default(""),
  thankYou: z.string().max(2000).default(""),
  redirectUrl: z.string().max(1000).default(""),
  accent: z.string().max(20).default(""),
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
