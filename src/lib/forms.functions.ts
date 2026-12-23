import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";
import { fieldSchema, settingsSchema, renderTemplate, parseRecipients, formatDateAnswer, formatDatePollAnswer, parseDatePoll, encodeDatePoll, parseTimedComments, encodeTimedComment, duplicateTitle, type FormField, type FormSettings, type Vote } from "@/lib/forms-shared";
import { summarizeResponses, type NamedComment, type SlotTally } from "@/lib/forms-summary";
import { parseFormFiles, validFormFilePath, formFileNames, FORM_FILE_MAX } from "./form-files";

export type SharedResults = Record<string, { slots?: SlotTally[]; best?: string[]; rows?: { name: string; votes: Record<string, Vote> }[]; comments?: NamedComment[] }>;

const slugify = () => Math.random().toString(36).slice(2, 10);

export const listForms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: forms } = await supabase.from("forms").select("*").eq("user_id", userId).order("created_at", { ascending: false });
    const { data: subs } = await supabase.from("form_submissions").select("form_id").eq("user_id", userId);
    const counts: Record<string, number> = {};
    for (const s of subs ?? []) counts[s.form_id] = (counts[s.form_id] ?? 0) + 1;
    const { data: lists } = await supabase.from("contact_lists").select("id, name").eq("user_id", userId).order("name");
    const { data: mailboxes } = await supabase.from("mailboxes").select("id, label, from_email").eq("user_id", userId);
    return { forms: forms ?? [], counts, lists: lists ?? [], mailboxes: mailboxes ?? [] };
  });

export const saveForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({
      id: z.string().uuid().optional(),
      title: z.string().trim().min(1).max(200),
      description: z.string().max(5000).default(""),
      fields: z.array(fieldSchema).max(100),
      settings: settingsSchema,
      isPublished: z.boolean().default(true),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const row = {
      title: data.title, description: data.description, fields: data.fields as unknown as NonNullable<Json>,
      settings: data.settings as unknown as NonNullable<Json>, is_published: data.isPublished, updated_at: new Date().toISOString(),
    };
    if (data.id) {
      const { error } = await supabase.from("forms").update(row).eq("id", data.id).eq("user_id", userId);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: created, error } = await supabase.from("forms").insert({ ...row, user_id: userId, slug: slugify() }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: created.id };
  });

/** Copy a form (questions and settings, without its answers) as an offline draft with its own link. */
export const duplicateForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: src } = await supabase.from("forms").select("title, description, fields, settings").eq("id", data.id).eq("user_id", userId).maybeSingle();
    if (!src) throw new Error("Formulaire introuvable");
    const fields = Array.isArray(src.fields) ? [...src.fields] : [];
    // Each copy gets its own media file, so removing it from one form never breaks the other.
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f || typeof f !== "object" || Array.isArray(f)) continue;
      const path = typeof f["mediaPath"] === "string" ? f["mediaPath"] : "";
      if (!path || !path.startsWith(`${userId}/`)) continue;
      const name = path.slice(userId.length + 1).replace(/^\d+-/, "");
      const copyPath = `${userId}/${Date.now()}-${i}-${name}`;
      const { error: copyError } = await supabase.storage.from("form-media").copy(path, copyPath);
      if (copyError) throw new Error("Impossible de copier le fichier vidéo/audio de ce formulaire");
      fields[i] = { ...f, mediaPath: copyPath };
    }
    const { data: created, error } = await supabase.from("forms").insert({
      user_id: userId, slug: slugify(), title: duplicateTitle(src.title), description: src.description,
      fields: fields as NonNullable<Json>, settings: src.settings as NonNullable<Json>, is_published: false,
    }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: created.id };
  });

export const deleteForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await context.supabase.from("forms").delete().eq("id", data.id).eq("user_id", context.userId);
    return { ok: true };
  });

export const listSubmissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ formId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const all = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data: rows, error } = await context.supabase.from("form_submissions").select("*").eq("form_id", data.formId)
        .order("created_at", { ascending: false }).order("id").range(from, from + 999);
      if (error) throw new Error(error.message);
      all.push(...(rows ?? []));
      if (!rows || rows.length < 1000) break;
    }
    return all;
  });

/** Public: load a published form by slug (no private settings exposed). */
export const getPublicForm = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => z.object({ slug: z.string().min(1).max(64) }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: form } = await supabaseAdmin.from("forms").select("id, user_id, title, description, fields, settings, is_published").eq("slug", data.slug).maybeSingle();
    if (!form || !form.is_published) return null;
    const s = (form.settings ?? {}) as FormSettings;
    const fields = form.fields as unknown as FormField[];
    const ownerId = form.user_id;

    // Playable links for uploaded media: only files in the form owner's own folder, valid for 6 hours.
    const media: Record<string, string> = {};
    for (const f of fields) {
      if (f.type !== "media") continue;
      if (f.mediaPath && ownerId && f.mediaPath.startsWith(`${ownerId}/`)) {
        const { data: signed } = await supabaseAdmin.storage.from("form-media").createSignedUrl(f.mediaPath, 60 * 60 * 6);
        if (signed?.signedUrl) media[f.id] = signed.signedUrl;
      } else if (/^https:\/\//.test(f.mediaUrl ?? "")) media[f.id] = f.mediaUrl;
    }

    // Other participants' votes and comments, only as far as the owner chose to share them.
    const mode = s.shareResults ?? "none";
    const shared: SharedResults = {};
    if (mode !== "none" && fields.some((f) => f.type === "datepoll" || f.type === "media")) {
      const all: Record<string, string>[] = [];
      for (let from = 0; from < 5000; from += 1000) {
        const { data: rows } = await supabaseAdmin.from("form_submissions").select("id, answers").eq("form_id", form.id).order("created_at").order("id").range(from, from + 999);
        all.push(...(rows ?? []).map((r) => (r.answers ?? {}) as Record<string, string>));
        if (!rows || rows.length < 1000) break;
      }
      for (const sum of summarizeResponses(fields, all)) {
        if (sum.kind === "datepoll") shared[sum.field.key] = { slots: sum.slots, best: sum.best, ...(mode === "names" ? { rows: sum.rows } : {}) };
        if (sum.kind === "media") shared[sum.field.key] = { comments: sum.comments.map((c) => (mode === "names" ? c : { ...c, name: "" })) };
      }
    }
    return {
      title: form.title, description: form.description,
      fields: fields.map((f) => ({ ...f, mediaPath: "", mediaUrl: "" })),
      media, shared,
      settings: { buttonLabel: s.buttonLabel ?? "", thankYou: s.thankYou ?? "", redirectUrl: s.redirectUrl ?? "", accent: s.accent ?? "", dateFormat: s.dateFormat ?? "dd/mm/yyyy", shareResults: mode },
    };
  });

/** Public: submit answers; stores, upserts CRM contact, sends personalised emails. */
export const submitPublicForm = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) =>
    z.object({
      slug: z.string().min(1).max(64),
      answers: z.record(z.string().max(100), z.union([z.string().max(10000), z.array(z.string().max(500)).max(100)])),
      source: z.string().max(200).default(""),
    }).parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: form } = await db.from("forms").select("*").eq("slug", data.slug).maybeSingle();
    if (!form || !form.is_published) throw new Error("Formulaire introuvable");
    const fields = form.fields as unknown as FormField[];
    const settings = (form.settings ?? {}) as FormSettings;
    const answers: Record<string, string> = {};
    for (const f of fields) {
      if (f.type === "heading") continue;
      const raw = data.answers[f.key];
      let v: string;
      if (f.type === "datepoll") {
        // Keep only votes on dates the owner proposed.
        const votes = parseDatePoll(Array.isArray(raw) ? raw.join(", ") : (raw ?? ""));
        v = encodeDatePoll(Object.fromEntries(f.options.filter((o) => votes[o]).map((o) => [o, votes[o]]))).join(", ");
      } else if (f.type === "media") {
        v = parseTimedComments(Array.isArray(raw) ? raw.join("\n") : (raw ?? "")).slice(0, 100).map(encodeTimedComment).join("\n");
      } else if (f.type === "file") {
        const files = parseFormFiles(typeof raw === "string" ? raw : "");
        for (const file of files) {
          if (!validFormFilePath(file.path, form.user_id, form.id, f.key)) throw new Error(`Fichier invalide : ${f.label}`);
          const { data: info, error } = await db.storage.from("form-uploads").info(file.path);
          if (error || !info || typeof info.size !== "number" || info.size <= 0 || info.size > FORM_FILE_MAX) throw new Error(`Fichier manquant ou trop lourd : ${file.name}`);
          file.size = info.size;
        }
        v = files.length ? JSON.stringify(files) : "";
      } else v = Array.isArray(raw) ? raw.join(", ") : (raw ?? "").trim();
      if (f.required && !v) throw new Error(`Champ obligatoire : ${f.label}`);
      if (v && f.type === "email" && !z.string().email().safeParse(v).success) throw new Error(`Email invalide : ${f.label}`);
      answers[f.key] = v;
    }
    const emailField = fields.find((f) => f.type === "email" || f.crmField === "email");
    const email = emailField ? answers[emailField.key]?.toLowerCase() || null : null;

    let contactId: string | null = null;
    if (email) {
      const core: Record<string, string> = {};
      const custom: Record<string, string> = {};
      for (const f of fields) {
        const v = answers[f.key];
        if (!v || !f.crmField || f.crmField === "email") continue;
        if (["first_name", "last_name", "phone"].includes(f.crmField)) core[f.crmField] = v;
        else custom[f.crmField === "custom" ? f.key : f.crmField] = v;
      }
      const { data: existing } = await db.from("contacts").select("id, custom_fields, tags").eq("user_id", form.user_id).eq("email", email).maybeSingle();
      const tag = `form:${form.title}`.slice(0, 80);
      if (existing) {
        contactId = existing.id;
        await db.from("contacts").update({
          ...core, in_crm: true,
          custom_fields: { ...((existing.custom_fields as Record<string, Json>) ?? {}), ...custom },
          tags: Array.from(new Set([...(existing.tags ?? []), tag])),
          ...(settings.listId ? { list_id: settings.listId } : {}),
        }).eq("id", existing.id);
      } else {
        const { data: c } = await db.from("contacts").insert({
          user_id: form.user_id, email, ...core, custom_fields: custom, tags: [tag], in_crm: true,
          status: "unknown", score: 0, reason: "form", list_id: settings.listId || null,
        }).select("id").single();
        contactId = c?.id ?? null;
      }
    }

    const { data: sub } = await db.from("form_submissions").insert({
      form_id: form.id, user_id: form.user_id, contact_id: contactId, email, answers, source: data.source,
    }).select("id").single();

    const dateFormat = settings.dateFormat ?? "dd/mm/yyyy";
    const display: Record<string, string> = { ...answers };
    for (const f of fields) {
      if (f.type === "date" && display[f.key]) display[f.key] = formatDateAnswer(display[f.key]!, dateFormat);
      if (f.type === "datepoll" && display[f.key]) display[f.key] = formatDatePollAnswer(display[f.key]!, dateFormat);
      if (f.type === "file" && display[f.key]) display[f.key] = formFileNames(display[f.key]!);
    }
    const vars: Record<string, string> = { ...display, email: email ?? "", form_title: form.title };
    let emailStatus: string | null = null;
    const { data: mailbox } = settings.mailboxId
      ? await db.from("mailboxes").select("id, label, provider, from_email, from_name, secret_ciphertext").eq("id", settings.mailboxId).eq("user_id", form.user_id).maybeSingle()
      : await db.from("mailboxes").select("id, label, provider, from_email, from_name, secret_ciphertext").eq("user_id", form.user_id).order("is_default", { ascending: false }).limit(1).maybeSingle();
    const { sendOne, injectTracking, trackingBaseUrl } = await import("@/lib/send-engine.server");

    const recipients = parseRecipients(settings.notifyEmail ?? "").filter((r) => r !== email);
    const rows = fields.filter((f) => f.type !== "heading").map((f) => `<tr><td style="padding:6px 10px;color:#475569;border-bottom:1px solid #E2E8F0;vertical-align:top"><strong>${esc(f.label)}</strong></td><td style="padding:6px 10px;border-bottom:1px solid #E2E8F0">${esc(display[f.key] ?? "").replace(/\n/g, "<br>") || "<em style='color:#94A3B8'>—</em>"}</td></tr>`).join("");
    const recapTable = `<div style="font-family:Arial,sans-serif;color:#0F172A;margin-top:24px"><h3 style="margin:0 0 8px">Récapitulatif : ${esc(form.title)}</h3><table style="border-collapse:collapse;width:100%">${rows}</table></div>`;
    let ccDone = false;
    if (settings.autoReply?.enabled && email && mailbox) {
      const subject = renderTemplate(settings.autoReply.subject || form.title, vars, false);
      const html = renderTemplate(settings.autoReply.html || "", vars, true) + (recipients.length ? recapTable : "");
      const token = crypto.randomUUID().replace(/-/g, "");
      let error: string | null = null; let mid: string | null = null;
      try { mid = await sendOne({ mailbox, to: email, subject, html: injectTracking(html, token, trackingBaseUrl()), sentCopyHtml: html, ...(recipients.length ? { cc: recipients } : {}) }); ccDone = true; }
      catch (e) { error = e instanceof Error ? e.message : "send_failed"; }
      emailStatus = error ? `failed: ${error}` : "sent";
      await db.from("mail_messages").insert({
        user_id: form.user_id, contact_id: contactId, mailbox_id: mailbox.id, direction: "out", source: "form",
        from_email: mailbox.from_email, from_name: mailbox.from_name, to_email: email, subject, body_html: html,
        body_text: null, status: error ? "failed" : "sent", error, provider_message_id: mid, track_token: token,
      });
    } else if (settings.autoReply?.enabled) {
      emailStatus = !email ? "skipped: no email" : "skipped: no mailbox";
    }

    if (!ccDone && recipients.length && mailbox) {
      const recap = `<p style="font-family:Arial,sans-serif;color:#475569">Reçue le ${new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}${email ? ` · ${esc(email)}` : ""}</p>` + recapTable;
      await sendOne({ mailbox, to: recipients[0]!, cc: recipients.slice(1), subject: `Nouvelle réponse : ${form.title}`, html: recap, ...(email ? { replyTo: email } : {}) }).catch(() => null);
    }
    await db.from("notifications").insert({
      user_id: form.user_id, kind: "form", title: `Nouvelle réponse : ${form.title}`, body: email ?? "", link: "/forms",
    });
    if (sub && emailStatus) await db.from("form_submissions").update({ email_status: emailStatus }).eq("id", sub.id);
    return { ok: true };
  });

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
