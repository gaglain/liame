import { PUBLIC_SITE_URL } from "@/lib/public-url";
/**
 * Real campaign delivery + open/click tracking.
 *
 * Every email is sent through the workspace sending mailbox (provider API),
 * with each link rewritten to a tracked redirect and an invisible 1x1 pixel
 * appended, so opens and clicks recorded on the Sends page are real.
 */
import { decryptSecret } from "@/lib/mailboxCrypto.server";
import { hardBouncedAddresses } from "@/lib/bounced-addresses";
import { hasPendingEmailWork } from "@/lib/idle-work-rules";
import { contactVars, renderPersonalizedText } from "@/lib/personalize";

type Mailbox = {
  id: string;
  label: string;
  provider: string;
  from_email: string;
  from_name: string;
  secret_ciphertext: string | null;
};

/** Public base URL used inside emails for the tracking pixel and links. */
export function trackingBaseUrl() {
  const raw = process.env["PUBLIC_APP_URL"] ?? process.env["APP_PUBLIC_URL"];
  return (raw || PUBLIC_SITE_URL).replace(/\/$/, "");
}

function escapeAttr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** Rewrite every http link to a tracked redirect and append the open pixel. */
export function injectTracking(html: string, token: string, base: string) {
  // Handles double- and single-quoted hrefs and HTML-escaped ampersands so every link gets its own counter.
  const tracked = html.replace(/href\s*=\s*(["'])(https?:\/\/[^"']+)\1/gi, (_match, _q: string, raw: string) => {
    const url = raw.replace(/&amp;/g, "&").trim();
    if (url.includes("/api/public/t/")) return `href="${escapeAttr(url)}"`;
    const redirect = `${base}/api/public/t/c?r=${token}&u=${encodeURIComponent(url)}`;
    return `href="${escapeAttr(redirect)}"`;
  });
  const pixel = `<img src="${base}/api/public/t/o?r=${token}" width="1" height="1" alt="" style="display:none;width:1px;height:1px" />`;
  return /<\/body>/i.test(tracked) ? tracked.replace(/<\/body>/i, `${pixel}</body>`) : `${tracked}${pixel}`;
}

function textToHtml(text: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0F172A">${text
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, "<br />")}</p>`)
    .join("")}</div>`;
}

type SendInput = {
  mailbox: Mailbox;
  to: string;
  subject: string;
  html: string;
  fromName?: string | null;
  fromEmail?: string | null;
  replyTo?: string | null;
  cc?: string[];
  bcc?: string[];
  extraTo?: string[];
  attachments?: { filename: string; content: string; type?: string }[];
  /** Untracked copy stored in Gmail Sent so the sender cannot trigger their own tracking. */
  sentCopyHtml?: string;
};

/** Call the linked Resend connection through the connector gateway. */
async function resendGateway(path: string, init?: RequestInit) {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const resendKey = process.env["RESEND_API_KEY"];
  if (!lovableKey || !resendKey) throw new Error("resend_not_linked");
  return fetch(`https://connector-gateway.lovable.dev/resend${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${lovableKey}`,
      "x-connection-api-key": resendKey,
      ...(init?.headers ?? {}),
    },
  });
}

/** Send one email through the mailbox provider. Returns the provider message id. */
export async function sendOne({ mailbox, to, subject, html, fromName, fromEmail, replyTo, cc = [], bcc = [], extraTo = [], attachments = [], sentCopyHtml }: SendInput) {
  const tos = [to, ...extraTo];
  const from = { email: fromEmail || mailbox.from_email, name: fromName || mailbox.from_name };

  if (mailbox.provider === "resend_linked") {
    const res = await resendGateway("/emails", {
      method: "POST",
      body: JSON.stringify({
        from: from.name ? `${from.name} <${from.email}>` : from.email,
        to: tos,
        ...(cc.length ? { cc } : {}),
        ...(bcc.length ? { bcc } : {}),
        ...(attachments.length ? { attachments: attachments.map((a) => ({ filename: a.filename, content: a.content })) } : {}),
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(body.message ?? `resend_${res.status}`);
    return body.id ?? null;
  }

  if (mailbox.provider === "gmail") {
    const { sendViaGmail } = await import("@/lib/gmail.server");
    return sendViaGmail({
      from: from.email,
      fromName: from.name || undefined,
      to: tos,
      cc,
      bcc,
      replyTo,
      subject,
      html,
      attachments,
      ...(sentCopyHtml !== undefined ? { sentCopyHtml } : {}),
    });
  }

  if (!mailbox.secret_ciphertext) throw new Error("mailbox_secret_missing");
  const secret = decryptSecret(mailbox.secret_ciphertext);

  if (mailbox.provider === "brevo") {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": secret, "content-type": "application/json" },
      body: JSON.stringify({
        sender: from,
        to: tos.map((email) => ({ email })),
        ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}),
        ...(bcc.length ? { bcc: bcc.map((email) => ({ email })) } : {}),
        ...(attachments.length ? { attachment: attachments.map((a) => ({ name: a.filename, content: a.content })) } : {}),
        subject,
        htmlContent: html,
        ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!res.ok) throw new Error(body.message ?? `brevo_${res.status}`);
    return body.messageId ?? null;
  }

  if (mailbox.provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: from.name ? `${from.name} <${from.email}>` : from.email,
        to: tos,
        ...(cc.length ? { cc } : {}),
        ...(bcc.length ? { bcc } : {}),
        ...(attachments.length ? { attachments: attachments.map((a) => ({ filename: a.filename, content: a.content })) } : {}),
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(body.message ?? `resend_${res.status}`);
    return body.id ?? null;
  }

  if (mailbox.provider === "sendgrid") {
    const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({
        personalizations: [{
          to: tos.map((email) => ({ email })),
          ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}),
          ...(bcc.length ? { bcc: bcc.map((email) => ({ email })) } : {}),
        }],
        ...(attachments.length ? { attachments: attachments.map((a) => ({ filename: a.filename, content: a.content, type: a.type || "application/octet-stream", disposition: "attachment" })) } : {}),
        from,
        subject,
        content: [{ type: "text/html", value: html }],
        ...(replyTo ? { reply_to: { email: replyTo } } : {}),
        tracking_settings: { click_tracking: { enable: false }, open_tracking: { enable: false } },
      }),
    });
    if (!res.ok) throw new Error(`sendgrid_${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.headers.get("x-message-id");
  }

  if (mailbox.provider === "mailgun") {
    const domain = from.email.split("@")[1] ?? "";
    const form = new FormData();
    form.set("from", from.name ? `${from.name} <${from.email}>` : from.email);
    form.set("to", tos.join(","));
    if (cc.length) form.set("cc", cc.join(","));
    if (bcc.length) form.set("bcc", bcc.join(","));
    form.set("subject", subject);
    form.set("html", html);
    form.set("o:tracking", "no");
    for (const a of attachments) {
      const bin = Uint8Array.from(atob(a.content), (c) => c.charCodeAt(0));
      form.append("attachment", new Blob([bin], { type: a.type || "application/octet-stream" }), a.filename);
    }
    if (replyTo) form.set("h:Reply-To", replyTo);
    const res = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`api:${secret}`).toString("base64")}` },
      body: form,
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(body.message ?? `mailgun_${res.status}`);
    return body.id ?? null;
  }

  // Direct SMTP needs a raw socket the serverless runtime cannot open.
  throw new Error("smtp_direct_not_supported_use_provider_api");
}

type Campaign = {
  id: string;
  subject: string;
  subject_b: string | null;
  body: string;
  body_b: string | null;
  html_body: string | null;
  html_body_b: string | null;
  editor_mode: string;
  from_name: string | null;
  reply_to: string | null;
  mailbox_id: string | null;
  orfeo_record_id: string | null;
  user_id: string;
};

function contentFor(campaign: Campaign, variant: string) {
  const isB = variant === "B";
  const subject = (isB ? campaign.subject_b : campaign.subject) || campaign.subject;
  const html = (isB ? campaign.html_body_b : campaign.html_body) || campaign.html_body;
  const text = (isB ? campaign.body_b : campaign.body) || campaign.body;
  return { subject, html: html && html.trim() ? html : textToHtml(text ?? "") };
}

/**
 * Send every email whose scheduled time has passed, honouring the daily limit
 * already baked into `scheduled_for`. Returns per-run counters.
 */
export async function dispatchDueEmails(options: { userId?: string; max?: number }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const max = Math.min(options.max ?? 200, 500);
  const base = trackingBaseUrl();

  let query = supabaseAdmin
    .from("campaign_recipients")
    .select("id, user_id, campaign_id, email, variant, track_token")
    .eq("status", "pending")
    .lte("scheduled_for", new Date().toISOString())
    .order("scheduled_for", { ascending: true })
    .limit(max);
  if (options.userId) query = query.eq("user_id", options.userId);

  const { data: due, error } = await query;
  if (error) throw new Error(error.message);
  if (!hasPendingEmailWork(due?.length ?? 0)) return { sent: 0, failed: 0, skipped: 0 };

  // Addresses that already hard-bounced are dropped before the provider is called.
  const bounced = await hardBouncedAddresses(supabaseAdmin, [...new Set(due.map((r) => r.user_id))]);

  const campaignCache = new Map<string, Campaign | null>();
  const mailboxCache = new Map<string, Mailbox | null>();
  const orfeoCache = new Map<string, Record<string, unknown>>();
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const row of due) {
    if (bounced.has(row.email.toLowerCase())) {
      await supabaseAdmin
        .from("campaign_recipients")
        .update({ status: "bounced", error: "adresse déjà rejetée lors d'un envoi précédent" })
        .eq("id", row.id);
      skipped += 1;
      continue;
    }
    let campaign = campaignCache.get(row.campaign_id);
    if (campaign === undefined) {
      const { data } = await supabaseAdmin
        .from("campaigns")
        .select(
          "id, user_id, subject, subject_b, body, body_b, html_body, html_body_b, editor_mode, from_name, reply_to, mailbox_id, orfeo_record_id",
        )
        .eq("id", row.campaign_id)
        .maybeSingle();
      campaign = (data as Campaign | null) ?? null;
      campaignCache.set(row.campaign_id, campaign);
    }
    if (!campaign) {
      skipped += 1;
      continue;
    }

    const mailboxKey = `${campaign.user_id}:${campaign.mailbox_id ?? "default"}`;
    let mailbox = mailboxCache.get(mailboxKey);
    if (mailbox === undefined) {
      let mbQuery = supabaseAdmin
        .from("mailboxes")
        .select("id, label, provider, from_email, from_name, secret_ciphertext")
        .eq("user_id", campaign.user_id);
      mbQuery = campaign.mailbox_id
        ? mbQuery.eq("id", campaign.mailbox_id)
        : mbQuery.order("is_default", { ascending: false }).order("created_at", { ascending: true });
      const { data } = await mbQuery.limit(1).maybeSingle();
      mailbox = (data as Mailbox | null) ?? null;
      mailboxCache.set(mailboxKey, mailbox);
    }
    if (!mailbox) {
      await supabaseAdmin
        .from("campaign_recipients")
        .update({ error: "no_sending_mailbox" })
        .eq("id", row.id);
      skipped += 1;
      continue;
    }

    let token = row.track_token;
    if (!token) {
      token = crypto.randomUUID().replace(/-/g, "");
      await supabaseAdmin.from("campaign_recipients").update({ track_token: token }).eq("id", row.id);
    }

    let { subject, html } = contentFor(campaign, row.variant);
    if (campaign.orfeo_record_id) {
      let vars = orfeoCache.get(campaign.orfeo_record_id);
      if (vars === undefined) {
        const { data } = await supabaseAdmin
          .from("orfeo_records")
          .select("label, data")
          .eq("id", campaign.orfeo_record_id)
          .maybeSingle();
        vars = data ? { titre: data.label, ...((data.data as Record<string, unknown>) ?? {}) } : {};
        orfeoCache.set(campaign.orfeo_record_id, vars);
      }
      const v = vars;
      const fill = (s: string) =>
        s.replace(/\{\{\s*orfeo\.([\w.-]+)\s*\}\}/g, (_m, k: string) => {
          const val = v[k];
          return val === null || val === undefined ? "" : typeof val === "object" ? JSON.stringify(val) : String(val);
        });
      subject = fill(subject);
      html = fill(html);
    }

    // Contact placeholders with fallbacks ({{prenom|Bonjour}}, {{structure|votre salle}}) + spintax ({a|b})
    if (/\{\{[^}]+\}\}|\{[^{}]*\|[^{}]*\}/.test(subject + html)) {
      const { data: c } = await supabaseAdmin
        .from("contacts")
        .select("first_name, last_name, tags, custom_fields")
        .eq("user_id", row.user_id).eq("email", row.email).maybeSingle();
      const cv = contactVars({ email: row.email, ...(c ?? {}) });
      subject = renderPersonalizedText(subject, cv);
      html = html.replace(/href="([^"]*)"/g, (_m, u: string) => `href="${renderPersonalizedText(u, cv, { encodeUri: true })}"`);
      html = renderPersonalizedText(html, cv, { escapeHtml: true });
    }

    try {
      const messageId = await sendOne({
        mailbox,
        to: row.email,
        subject,
        html: injectTracking(html, token, base),
        sentCopyHtml: html,
        fromName: campaign.from_name,
        replyTo: campaign.reply_to,
      });
      await supabaseAdmin
        .from("campaign_recipients")
        .update({
          status: "sent",
          sent_at: new Date().toISOString(),
          provider_message_id: messageId,
          error: null,
        })
        .eq("id", row.id);
      sent += 1;
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : "send_failed";
      await supabaseAdmin
        .from("campaign_recipients")
        .update({ error: message.slice(0, 300) })
        .eq("id", row.id);
      failed += 1;
    }
  }

  // Mark campaigns whose queue is now empty as sent.
  for (const campaignId of campaignCache.keys()) {
    const { count } = await supabaseAdmin
      .from("campaign_recipients")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .eq("status", "pending");
    if ((count ?? 0) === 0) {
      await supabaseAdmin
        .from("campaigns")
        .update({ status: "sent", sent_at: new Date().toISOString() })
        .eq("id", campaignId);
    }
  }

  return { sent, failed, skipped };
}
