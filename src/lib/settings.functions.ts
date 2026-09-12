import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/* ------------------------------------------------------------------ *
 * Sender identities + custom fields
 * ------------------------------------------------------------------ */

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: senders }, { data: fields }, { data: domains }] = await Promise.all([
      supabase
        .from("sender_identities")
        .select("id, from_name, from_email, reply_to, sending_domain_id, is_default, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("custom_fields")
        .select("id, key, label, field_type, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      supabase
        .from("sending_domains")
        .select("id, domain, from_email, mx, spf, dkim, dmarc, score")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
    ]);
    return { senders: senders ?? [], fields: fields ?? [], domains: domains ?? [] };
  });

const SenderInput = z.object({
  id: z.string().uuid().optional(),
  fromName: z.string().trim().max(120).default(""),
  fromEmail: z.string().trim().email().max(160),
  replyTo: z.string().trim().max(160).optional(),
  sendingDomainId: z.string().uuid().optional(),
  isDefault: z.boolean().default(false),
});

export const saveSenderIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => SenderInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const row = {
      user_id: userId,
      from_name: data.fromName,
      from_email: data.fromEmail.toLowerCase(),
      reply_to: data.replyTo ?? null,
      sending_domain_id: data.sendingDomainId ?? null,
      is_default: data.isDefault,
    };

    if (data.isDefault) {
      await supabase.from("sender_identities").update({ is_default: false }).eq("user_id", userId);
    }

    if (data.id) {
      const { error } = await supabase
        .from("sender_identities")
        .update(row)
        .eq("id", data.id)
        .eq("user_id", userId);
      if (error) throw new Error(error.message);
      return { ok: true, id: data.id };
    }

    const { data: inserted, error } = await supabase
      .from("sender_identities")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted.id };
  });

export const setDefaultSender = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await supabase.from("sender_identities").update({ is_default: false }).eq("user_id", userId);
    const { error } = await supabase
      .from("sender_identities")
      .update({ is_default: true })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteSenderIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sender_identities")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const FieldInput = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_]+$/, "key_format"),
  label: z.string().trim().min(1).max(80),
  fieldType: z.enum(["text", "number", "date", "url", "phone"]).default("text"),
});

export const saveCustomField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => FieldInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("custom_fields").upsert(
      {
        user_id: context.userId,
        key: data.key,
        label: data.label,
        field_type: data.fieldType,
      },
      { onConflict: "user_id,key" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteCustomField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("custom_fields")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Fill or update the custom-field values of one contact. */
export const setContactFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        contactId: z.string().uuid(),
        values: z.record(z.string(), z.string().max(500)),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: current } = await supabase
      .from("contacts")
      .select("custom_fields")
      .eq("id", data.contactId)
      .eq("user_id", userId)
      .maybeSingle();

    const merged = { ...((current?.custom_fields as Record<string, unknown>) ?? {}), ...data.values };
    const { error } = await supabase
      .from("contacts")
      .update({ custom_fields: merged as unknown as never })
      .eq("id", data.contactId)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ------------------------------------------------------------------ *
 * Mail-tester style deliverability score for one email
 * ------------------------------------------------------------------ */

const SPAM_WORDS = [
  "gratuit",
  "free",
  "urgent",
  "cliquez ici",
  "click here",
  "gagnez",
  "winner",
  "cash",
  "100%",
  "offre limitée",
  "limited offer",
  "viagra",
  "crypto",
  "argent facile",
  "acheter maintenant",
  "buy now",
  "garantie",
  "guaranteed",
  "sans engagement",
  "félicitations",
  "congratulations",
];

type Check = { id: string; label: string; ok: boolean; weight: number; detail?: string };

export const scoreEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        subject: z.string().trim().max(300).default(""),
        html: z.string().max(300000).default(""),
        text: z.string().max(300000).default(""),
        fromEmail: z.string().trim().max(200).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const domain = data.fromEmail.split("@")[1]?.toLowerCase() ?? "";

    let auth = { mx: false, spf: false, dkim: false, dmarc: false };
    if (domain) {
      const { data: row } = await supabase
        .from("sending_domains")
        .select("mx, spf, dkim, dmarc")
        .eq("user_id", userId)
        .eq("domain", domain)
        .maybeSingle();
      if (row) auth = { mx: row.mx, spf: row.spf, dkim: row.dkim, dmarc: row.dmarc };
    }

    const html = data.html;
    const plain = (data.text || html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    const words = plain ? plain.split(" ").length : 0;
    const images = (html.match(/<img\b/gi) ?? []).length;
    const links = (html.match(/<a\b[^>]*href=/gi) ?? []).length;
    const haystack = `${data.subject} ${plain}`.toLowerCase();
    const spamHits = SPAM_WORDS.filter((w) => haystack.includes(w));
    const capsSubject = data.subject.length > 6 && data.subject === data.subject.toUpperCase();
    const hasUnsub = /unsubscribe|désabonn|desabonn|\{\{\s*unsubscribe/i.test(html);

    const checks: Check[] = [
      { id: "spf", label: "SPF", ok: auth.spf, weight: 12, detail: domain || "—" },
      { id: "dkim", label: "DKIM", ok: auth.dkim, weight: 14, detail: domain || "—" },
      { id: "dmarc", label: "DMARC", ok: auth.dmarc, weight: 10, detail: domain || "—" },
      { id: "mx", label: "MX", ok: auth.mx, weight: 6, detail: domain || "—" },
      { id: "sender", label: "sender", ok: Boolean(domain), weight: 6, detail: data.fromEmail || "—" },
      { id: "subject_len", label: "subject_len", ok: data.subject.length >= 15 && data.subject.length <= 70, weight: 8, detail: `${data.subject.length}` },
      { id: "subject_caps", label: "subject_caps", ok: !capsSubject, weight: 4 },
      { id: "spam_words", label: "spam_words", ok: spamHits.length <= 2, weight: 12, detail: spamHits.slice(0, 5).join(", ") },
      { id: "text_length", label: "text_length", ok: words >= 40, weight: 8, detail: `${words}` },
      { id: "image_ratio", label: "image_ratio", ok: images === 0 || words / images >= 20, weight: 8, detail: `${images}` },
      { id: "links", label: "links", ok: links >= 1 && links <= 15, weight: 6, detail: `${links}` },
      { id: "unsubscribe", label: "unsubscribe", ok: hasUnsub, weight: 6 },
    ];

    const total = checks.reduce((sum, c) => sum + c.weight, 0);
    const earned = checks.reduce((sum, c) => sum + (c.ok ? c.weight : 0), 0);
    const score = Math.round((earned / total) * 100) / 10; // /10 like mail-tester

    return { score, score100: Math.round((earned / total) * 100), checks, domain };
  });
