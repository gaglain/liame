import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildContactMailFilter, normalizeSubject, subjectThreadKey } from "@/lib/mail-threads";
import { contactVars, renderPersonalizedText } from "@/lib/personalize";
import { z } from "zod";

function textToHtml(text: string) {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0F172A">${esc
    .split(/\n{2,}/).map((b) => `<p>${b.replace(/\n/g, "<br />")}</p>`).join("")}</div>`;
}

export const sendContactEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      to: z.string().trim().email().max(255),
      subject: z.string().trim().min(1).max(300),
      body: z.string().min(1).max(100000),
      mailboxId: z.string().uuid().optional(),
      contactId: z.string().uuid().optional(),
      extraTo: z.array(z.string().trim().email().max(255)).max(50).default([]),
      cc: z.array(z.string().trim().email().max(255)).max(50).default([]),
      bcc: z.array(z.string().trim().email().max(255)).max(50).default([]),
      attachments: z.array(z.object({ name: z.string().max(255), path: z.string().max(500), type: z.string().max(200).optional(), bucket: z.enum(["campaign-attachments", "email-media"]).optional() })).max(10).default([]),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase.from("mailboxes").select("id, label, provider, from_email, from_name, secret_ciphertext").eq("user_id", userId);
    q = data.mailboxId ? q.eq("id", data.mailboxId) : q.order("is_default", { ascending: false }).order("created_at");
    const { data: mailbox } = await q.limit(1).maybeSingle();
    if (!mailbox) throw new Error("Aucune boîte d'envoi configurée. Ajoutez-en une dans « Boîtes d'envoi ».");
    let contactId = data.contactId ?? null;
    if (!contactId) {
      const { data: c } = await supabase.from("contacts").select("id").eq("user_id", userId).eq("email", data.to.toLowerCase()).maybeSingle();
      contactId = c?.id ?? null;
    }
    const html = /<[a-z][\s\S]*>/i.test(data.body) ? data.body : textToHtml(data.body);
    const { sendOne, injectTracking, trackingBaseUrl } = await import("@/lib/send-engine.server");
    const trackToken = crypto.randomUUID().replace(/-/g, "");
    const trackedHtml = injectTracking(html, trackToken, trackingBaseUrl());
    let messageId: string | null = null;
    let error: string | null = null;
    try {
      const attachments: { filename: string; content: string; type?: string }[] = [];
      for (const a of data.attachments) {
        if (!a.path.startsWith(`${userId}/`)) throw new Error("attachment_forbidden");
        const { data: blob, error: dlErr } = await supabase.storage.from(a.bucket ?? "campaign-attachments").download(a.path);
        if (dlErr || !blob) throw new Error(`Pièce jointe introuvable : ${a.name}`);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        attachments.push({ filename: a.name, content: btoa(bin), ...(a.type ? { type: a.type } : {}) });
      }
      messageId = await sendOne({ mailbox, to: data.to, subject: data.subject, html: trackedHtml, sentCopyHtml: html, extraTo: data.extraTo, cc: data.cc, bcc: data.bcc, attachments });
    } catch (e) {
      error = e instanceof Error ? e.message : "send_failed";
    }
    const { error: saveError } = await supabase.from("mail_messages").insert({
      user_id: userId, contact_id: contactId, mailbox_id: mailbox.id, direction: "out", source: "app",
      from_email: mailbox.from_email, from_name: mailbox.from_name, to_email: [data.to, ...data.extraTo].join(", ").toLowerCase(),
      cc: data.cc.join(", ").toLowerCase() || null,
      subject: data.subject, body_html: html, body_text: data.body, status: error ? "failed" : "sent",
      error, provider_message_id: messageId, sent_by: userId, track_token: trackToken,
    });
    if (saveError) throw new Error(saveError.message);
    if (error) throw new Error(error === "smtp_direct_not_supported_use_provider_api"
      ? "Cette boîte utilise le SMTP direct, que l'app ne peut pas utiliser. Choisissez une boîte Brevo, Resend, SendGrid ou Mailgun."
      : error);
    return { ok: true };
  });

/**
 * Send one separate personalized email per contact from a batch of selected tasks,
 * and optionally mark the corresponding tasks done in Liame / Orfeo.
 */
export const sendBatchTaskEmails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      recipients: z.array(z.object({
        email: z.string().trim().email().max(255),
        contactId: z.string().uuid().nullable().optional(),
        taskRefs: z.array(z.object({ source: z.enum(["liame", "orfeo"]), id: z.string().min(1).max(60) })).default([]),
      })).min(1),
      subject: z.string().trim().min(1).max(300),
      body: z.string().min(1).max(100000),
      mailboxId: z.string().uuid().optional(),
      attachments: z.array(z.object({ name: z.string().max(255), path: z.string().max(500), type: z.string().max(200).optional(), bucket: z.enum(["campaign-attachments", "email-media"]).optional() })).max(10).default([]),
      markTasksDone: z.boolean().default(true),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase.from("mailboxes").select("id, label, provider, from_email, from_name, secret_ciphertext").eq("user_id", userId);
    q = data.mailboxId ? q.eq("id", data.mailboxId) : q.order("is_default", { ascending: false }).order("created_at");
    const { data: mailbox } = await q.limit(1).maybeSingle();
    if (!mailbox) throw new Error("Aucune boîte d'envoi configurée. Ajoutez-en une dans « Boîtes d'envoi ».");

    const emails = [...new Set(data.recipients.map((r) => r.email.toLowerCase()))];
    const { data: contacts } = await supabase
      .from("contacts")
      .select("id, email, first_name, last_name, tags, custom_fields")
      .eq("user_id", userId)
      .in("email", emails);
    const contactByEmail = new Map((contacts ?? []).map((c) => [c.email.toLowerCase(), c]));

    const attachments: { filename: string; content: string; type?: string }[] = [];
    for (const a of data.attachments) {
      if (!a.path.startsWith(`${userId}/`)) throw new Error("attachment_forbidden");
      const { data: blob, error: dlErr } = await supabase.storage.from(a.bucket ?? "campaign-attachments").download(a.path);
      if (dlErr || !blob) throw new Error(`Pièce jointe introuvable : ${a.name}`);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      attachments.push({ filename: a.name, content: btoa(bin), ...(a.type ? { type: a.type } : {}) });
    }

    const { sendOne, injectTracking, trackingBaseUrl } = await import("@/lib/send-engine.server");
    const baseUrl = trackingBaseUrl();
    const isHtml = /<[a-z][\s\S]*>/i.test(data.body);

    let sent = 0;
    const failed: { email: string; error: string }[] = [];
    const tasksToComplete: { source: "liame" | "orfeo"; id: string }[] = [];

    for (const r of data.recipients) {
      const lower = r.email.toLowerCase();
      const c = contactByEmail.get(lower);
      const vars = c ? contactVars(c) : { email: lower };
      const subject = renderPersonalizedText(data.subject, vars, { escapeHtml: false }).trim() || data.subject;
      const renderedBody = renderPersonalizedText(data.body, vars, { escapeHtml: isHtml });
      const html = isHtml ? renderedBody : textToHtml(renderedBody);
      const trackToken = crypto.randomUUID().replace(/-/g, "");
      const trackedHtml = injectTracking(html, trackToken, baseUrl);
      const contactId = r.contactId ?? c?.id ?? null;

      let messageId: string | null = null;
      let error: string | null = null;
      try {
        messageId = await sendOne({ mailbox, to: lower, subject, html: trackedHtml, sentCopyHtml: html, attachments });
      } catch (e) {
        error = e instanceof Error ? e.message : "send_failed";
      }

      await supabase.from("mail_messages").insert({
        user_id: userId, contact_id: contactId, mailbox_id: mailbox.id, direction: "out", source: "app",
        from_email: mailbox.from_email, from_name: mailbox.from_name, to_email: lower, cc: null,
        subject, body_html: html, body_text: renderedBody, status: error ? "failed" : "sent",
        error, provider_message_id: messageId, sent_by: userId, track_token: trackToken,
      });

      if (error) {
        failed.push({ email: lower, error });
      } else {
        sent += 1;
        if (data.markTasksDone) tasksToComplete.push(...r.taskRefs);
      }
    }

    let tasksCompleted = 0;
    const completedTaskRefs: { source: "liame" | "orfeo"; id: string }[] = [];
    if (data.markTasksDone && tasksToComplete.length > 0) {
      const liameIds = [...new Set(tasksToComplete.filter((t) => t.source === "liame").map((t) => t.id))];
      const orfeoIds = [...new Set(tasksToComplete.filter((t) => t.source === "orfeo" && /^\d+$/.test(t.id)).map((t) => t.id))];
      if (liameIds.length > 0) {
        const { error: lErr } = await supabase.from("activities").update({ done: true }).in("id", liameIds);
        if (!lErr) {
          tasksCompleted += liameIds.length;
          completedTaskRefs.push(...liameIds.map((id) => ({ source: "liame" as const, id })));
        }
      }
      if (orfeoIds.length > 0) {
        const { data: conn } = await supabase
          .from("api_connections")
          .select("id, base_url, contacts_path, auth_scheme, auth_header, secret_ciphertext")
          .eq("user_id", userId).eq("provider", "orfeo").maybeSingle();
        if (conn) {
          const { callConnection } = await import("@/lib/integrations.functions");
          const { resolveOrfeoPatchContentType } = await import("@/lib/orfeo-task-rules");
          const origin = new URL(conn.base_url).origin;
          const { data: mirroredTasks } = await supabase
            .from("orfeo_records")
            .select("external_id, data")
            .eq("user_id", userId).eq("resource", "task").in("external_id", orfeoIds);
          const taskMap = new Map<string, Record<string, any>>();
          const objIds = new Set<string>();
          for (const row of (mirroredTasks ?? []) as { external_id: string; data: Record<string, any> }[]) {
            taskMap.set(row.external_id, row.data ?? {});
            if (row.data?.["object_id"] != null) objIds.add(String(row.data["object_id"]));
          }
          const targetKind = new Map<string, "structure" | "contact">();
          if (objIds.size > 0) {
            const { data: targetRows } = await supabase
              .from("orfeo_records")
              .select("resource, external_id")
              .eq("user_id", userId).in("resource", ["structure", "person"]).in("external_id", [...objIds]);
            for (const row of (targetRows ?? []) as { resource: string; external_id: string }[]) {
              if (row.resource === "structure") targetKind.set(row.external_id, "structure");
              else if (!targetKind.has(row.external_id)) targetKind.set(row.external_id, "contact");
            }
          }
          for (const taskId of orfeoIds) {
            try {
              const cur = taskMap.get(taskId);
              const patchBody: Record<string, unknown> = { done: true };
              if (cur?.["object_id"] != null) {
                patchBody["object_id"] = cur["object_id"];
                patchBody["content_type"] = resolveOrfeoPatchContentType(
                  cur["content_type"],
                  targetKind.get(String(cur["object_id"])) ?? null,
                );
              }
              const res = await callConnection(conn, `${origin}/api/task/${taskId}/`, "token", undefined, {
                method: "PATCH",
                body: patchBody,
                maxRetries: 4,
                timeoutMs: 15000,
              });
              if (!res.ok) continue;
              const updated = JSON.parse(res.text || "{}") as Record<string, any>;
              const ext = String(updated?.["pk"] ?? updated?.["id"] ?? taskId);
              await supabase.from("orfeo_records").upsert({
                user_id: userId, connection_id: conn.id, resource: "task", external_id: ext,
                label: String(updated?.["title"] ?? ext).slice(0, 180), data: updated, synced_at: new Date().toISOString(),
              }, { onConflict: "user_id,resource,external_id" });
              tasksCompleted += 1;
              completedTaskRefs.push({ source: "orfeo", id: taskId });
            } catch {
              // Keep sending summary intact even if one upstream task update fails
            }
          }
        }
      }
    }

    return { sent, failed, tasksCompleted, completedTaskRefs };
  });

export const listMailMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      q: z.string().max(200).default(""),
      direction: z.enum(["all", "in", "out"]).default("all"),
      mailboxId: z.string().max(40).default(""),
      contactId: z.string().uuid().optional(),
      email: z.string().max(255).optional(),
      includeCampaigns: z.boolean().default(true),
      page: z.number().int().min(0).default(0),
    }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const size = 50;
    const sel = (s: string): string => s;
    let q = supabase.from("mail_messages")
      .select(sel("id, contact_id, mailbox_id, direction, source, from_email, from_name, to_email, cc, subject, body_html, body_text, status, error, created_at, delivered_at, bounced_at, opened_at, clicked_at, opens_count, clicks_count, link_clicks"), { count: "exact" })
      .eq("user_id", userId);
    if (data.direction !== "all") q = q.eq("direction", data.direction);
    if (data.mailboxId) q = q.eq("mailbox_id", data.mailboxId);
    const email = data.email?.toLowerCase().replace(/[,()]/g, "");
    if (data.contactId && email) q = q.or(`contact_id.eq.${data.contactId},from_email.eq.${email},to_email.eq.${email}`);
    else if (data.contactId) q = q.eq("contact_id", data.contactId);
    const term = data.q.trim().replace(/[,()%*]/g, " ").trim();
    if (term) q = q.or(`subject.ilike.%${term}%,from_email.ilike.%${term}%,to_email.ilike.%${term}%,body_text.ilike.%${term}%`);
    const { data: rows, count, error } = await q
      .order("created_at", { ascending: false })
      .range(data.page * size, data.page * size + size - 1)
      .returns<{ id: string; contact_id: string | null; mailbox_id: string | null; direction: string; source: string; from_email: string; from_name: string | null; to_email: string; cc: string | null; subject: string; body_html: string | null; body_text: string | null; status: string; error: string | null; created_at: string; delivered_at: string | null; bounced_at: string | null; opened_at: string | null; clicked_at: string | null; opens_count: number; clicks_count: number; link_clicks: Record<string, number> | null }[]>();
    if (error) throw new Error(error.message);

    let campaigns: { id: string; email: string; status: string; sent_at: string | null; opened_at: string | null; clicked_at: string | null; subject: string; name: string }[] = [];
    if (data.includeCampaigns && data.direction !== "in" && data.page === 0) {
      let cq = supabase.from("campaign_recipients")
        .select("id, email, status, sent_at, opened_at, clicked_at, campaigns(name, subject)")
        .eq("user_id", userId).not("sent_at", "is", null);
      if (data.contactId && email) cq = cq.or(`contact_id.eq.${data.contactId},email.eq.${email}`);
      if (term) cq = cq.ilike("email", `%${term}%`);
      const { data: cr } = await cq.order("sent_at", { ascending: false }).limit(200);
      campaigns = (cr ?? []).map((r) => {
        const c = r.campaigns as unknown as { name: string; subject: string } | null;
        return { id: r.id, email: r.email, status: r.status, sent_at: r.sent_at, opened_at: r.opened_at, clicked_at: r.clicked_at, subject: c?.subject ?? "", name: c?.name ?? "" };
      });
    }
    const { data: mailboxes } = await supabase.from("mailboxes").select("id, label, from_email, provider, inbound_token").eq("user_id", userId);
    return { rows: rows ?? [], total: count ?? 0, pageSize: size, campaigns, mailboxes: mailboxes ?? [] };
  });

export const listMailThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      subject: z.string().max(400),
      messageId: z.string().uuid().optional(),
      contactId: z.string().uuid().optional(),
      email: z.string().max(255).optional(),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const sel = (s: string): string => s;
    const cols = sel("id, contact_id, mailbox_id, direction, source, from_email, from_name, to_email, cc, subject, body_html, body_text, status, error, created_at, delivered_at, bounced_at, opened_at, clicked_at, opens_count, clicks_count, link_clicks");
    type MailRow = { id: string; contact_id: string | null; mailbox_id: string | null; direction: string; source: string; from_email: string; from_name: string | null; to_email: string; cc: string | null; subject: string; body_html: string | null; body_text: string | null; status: string; error: string | null; created_at: string; delivered_at: string | null; bounced_at: string | null; opened_at: string | null; clicked_at: string | null; opens_count: number; clicks_count: number; link_clicks: Record<string, number> | null };

    const base = normalizeSubject(data.subject);
    const targetKey = subjectThreadKey(data.subject);
    const contactFilter = buildContactMailFilter(data.contactId, data.email);
    if (!targetKey) {
      if (!data.messageId) return { rows: [] as MailRow[] };
      let singleQ = supabase.from("mail_messages").select(cols).eq("user_id", userId).eq("id", data.messageId);
      if (contactFilter) singleQ = singleQ.or(contactFilter);
      const { data: rows, error } = await singleQ.returns<MailRow[]>();
      if (error) throw new Error(error.message);
      return { rows: rows ?? [] };
    }

    const escaped = base.replace(/[\\%_]/g, (m) => `\\${m}`);
    let threadQ = supabase
      .from("mail_messages")
      .select(cols)
      .eq("user_id", userId)
      .ilike("subject", `%${escaped}%`);
    if (contactFilter) threadQ = threadQ.or(contactFilter);
    const { data: rows, error } = await threadQ
      .order("created_at", { ascending: true })
      .limit(100)
      .returns<MailRow[]>();
    if (error) throw new Error(error.message);

    const matched = (rows ?? []).filter((r) => subjectThreadKey(r.subject) === targetKey);
    return { rows: matched };
  });

/** Finds the contact card (and message) to open when an email or a notification is clicked. */
export const resolveMailTarget = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ messageId: z.string().uuid().optional(), email: z.string().trim().max(255).optional(), kind: z.string().max(40).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let messageId: string | null = null;
    let contactId: string | null = null;
    let email = data.email?.toLowerCase() ?? "";
    if (data.messageId) {
      const { data: m } = await supabase.from("mail_messages").select("id, contact_id, direction, from_email, to_email")
        .eq("user_id", userId).eq("id", data.messageId).maybeSingle();
      if (m) {
        messageId = m.id;
        contactId = m.contact_id;
        email = (m.direction === "in" ? m.from_email : m.to_email)?.toLowerCase() ?? "";
      }
    } else if (email) {
      const outbound = data.kind === "open" || data.kind === "click";
      let mq = supabase.from("mail_messages").select("id, contact_id").eq("user_id", userId);
      mq = outbound ? mq.eq("direction", "out").eq("to_email", email).not(data.kind === "click" ? "clicked_at" : "opened_at", "is", null) : mq.eq("direction", "in").eq("from_email", email);
      const { data: m } = await mq.order(outbound ? (data.kind === "click" ? "clicked_at" : "opened_at") : "created_at", { ascending: false }).limit(1).maybeSingle();
      if (m) { messageId = m.id; contactId = m.contact_id; }
    }
    if (!contactId && email) {
      const { data: c } = await supabase.from("contacts").select("id").eq("user_id", userId).eq("email", email).limit(1).maybeSingle();
      contactId = c?.id ?? null;
    }
    return { contactId, messageId };
  });
