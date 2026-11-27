/**
 * Gmail integration through the linked Google connector (connector gateway).
 * Sends messages and pulls the inbox + sent folder into mail_messages,
 * mirroring what the IMAP sync does for classic mailboxes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { classifyBounce } from "./bounce";

const GATEWAY = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";

/** Call the Gmail API through the connector gateway. */
export async function gmailGateway(path: string, init?: RequestInit): Promise<Response> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const gmailKey = process.env["GOOGLE_MAIL_API_KEY"];
  if (!lovableKey || !gmailKey) throw new Error("gmail_not_linked");
  const res = await fetch(`${GATEWAY}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${lovableKey}`,
      "x-connection-api-key": gmailKey,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`gmail_${res.status}: ${text.slice(0, 300)}`);
  }
  return res;
}

/** Email address of the connected Google account. */
export async function gmailProfileEmail(): Promise<string> {
  const res = await gmailGateway("/users/me/profile");
  const body = (await res.json()) as { emailAddress?: string };
  if (!body.emailAddress) throw new Error("gmail_profile_missing");
  return body.emailAddress.toLowerCase();
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const b64url = (s: string) => b64(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const header = (v: string) => (/^[\x00-\x7F]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);

type Attachment = { filename: string; content: string; type?: string };
type GmailComposeInput = {
  from: string;
  fromName?: string | undefined;
  to: string[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string | null | undefined;
  subject: string;
  html: string;
  attachments?: Attachment[];
  messageId?: string;
  date?: string;
};
type GmailGateway = (path: string, init?: RequestInit) => Promise<Response>;

/** Build an RFC 2822 message (multipart/mixed when attachments are present). */
function buildRawMessage(opts: GmailComposeInput): string {
  const lines = [
    `From: ${opts.fromName ? `${header(opts.fromName)} <${opts.from}>` : opts.from}`,
    `To: ${opts.to.join(", ")}`,
  ];
  if (opts.cc?.length) lines.push(`Cc: ${opts.cc.join(", ")}`);
  if (opts.bcc?.length) lines.push(`Bcc: ${opts.bcc.join(", ")}`);
  if (opts.replyTo) lines.push(`Reply-To: ${opts.replyTo}`);
  if (opts.date) lines.push(`Date: ${opts.date}`);
  if (opts.messageId) lines.push(`Message-ID: ${opts.messageId}`);
  lines.push(`Subject: ${header(opts.subject)}`, "MIME-Version: 1.0");

  const htmlPart = [
    "Content-Type: text/html; charset=\"UTF-8\"",
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.html),
  ].join("\r\n");

  const attachments = opts.attachments ?? [];
  if (!attachments.length) {
    return [...lines, "Content-Type: text/html; charset=\"UTF-8\"", "Content-Transfer-Encoding: base64", "", b64(opts.html)].join("\r\n");
  }
  const boundary = `liame_${crypto.randomUUID().replace(/-/g, "")}`;
  const parts = [`--${boundary}`, htmlPart];
  for (const a of attachments) {
    parts.push(
      `--${boundary}`,
      `Content-Type: ${a.type || "application/octet-stream"}; name="${a.filename.replace(/"/g, "")}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${a.filename.replace(/"/g, "")}"`,
      "",
      a.content,
    );
  }
  parts.push(`--${boundary}--`);
  return [...lines, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", ...parts].join("\r\n");
}

/**
 * Replace Gmail's tracked Sent copy with an untracked one. The recipient keeps
 * the tracked message, while opening or clicking the sender's own copy is inert.
 */
export async function replaceGmailSentCopy(
  gateway: GmailGateway,
  opts: GmailComposeInput,
  cleanHtml: string,
  trackedId: string,
  threadId?: string,
): Promise<string> {
  const raw = b64url(buildRawMessage({ ...opts, html: cleanHtml }));
  const insertRes = await gateway("/users/me/messages?internalDateSource=dateHeader", {
    method: "POST",
    body: JSON.stringify({ raw, labelIds: ["SENT"], ...(threadId ? { threadId } : {}) }),
  });
  const inserted = (await insertRes.json()) as { id?: string };
  if (!inserted.id) throw new Error("gmail_sent_copy_missing_id");
  try {
    await gateway(`/users/me/messages/${trackedId}/trash`, { method: "POST" });
  } catch (error) {
    // Do not leave two copies in Sent if the tracked original cannot be removed.
    await gateway(`/users/me/messages/${inserted.id}/trash`, { method: "POST" }).catch(() => undefined);
    throw error;
  }
  return inserted.id;
}

/** Send one email through the connected Gmail account. Returns the Gmail message id. */
export async function sendViaGmail(opts: GmailComposeInput & { sentCopyHtml?: string }): Promise<string | null> {
  const domain = opts.from.split("@")[1] ?? "liame.app";
  const message = {
    ...opts,
    messageId: opts.messageId ?? `<${crypto.randomUUID()}@${domain}>`,
    date: opts.date ?? new Date().toUTCString(),
  };
  const raw = b64url(buildRawMessage(message));
  const res = await gmailGateway("/users/me/messages/send", { method: "POST", body: JSON.stringify({ raw }) });
  const body = (await res.json()) as { id?: string; threadId?: string };
  if (!body.id) return null;
  if (opts.sentCopyHtml === undefined) return `gmail:${body.id}`;
  try {
    const cleanId = await replaceGmailSentCopy(gmailGateway, message, opts.sentCopyHtml, body.id, body.threadId);
    return `gmail:${cleanId}`;
  } catch (error) {
    // The email was delivered: never report it as failed if Sent cleanup fails.
    console.warn("Gmail Sent copy cleanup failed", error instanceof Error ? error.message : error);
    return `gmail:${body.id}`;
  }
}

type GmailHeader = { name: string; value: string };
type GmailPart = {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
};
type GmailMessage = {
  id: string;
  labelIds?: string[];
  internalDate?: string;
  payload?: GmailPart;
};

const hdr = (headers: GmailHeader[] | undefined, name: string) =>
  headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

const decodeBody = (data: string | undefined) => {
  if (!data) return "";
  try {
    return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  } catch {
    return "";
  }
};

/** Walk the MIME tree and return the first html and plain-text bodies. */
function extractBodies(part: GmailPart | undefined): { html: string; text: string } {
  let html = "";
  let text = "";
  const walk = (p: GmailPart | undefined) => {
    if (!p) return;
    if (p.mimeType === "text/html" && !html) html = decodeBody(p.body?.data);
    if (p.mimeType === "text/plain" && !text) text = decodeBody(p.body?.data);
    for (const child of p.parts ?? []) walk(child);
  };
  walk(part);
  return { html, text };
}

const addr = (v: string) => v.trim().toLowerCase();

/** Parse an address header into email + display name. */
function parseAddress(value: string): { email: string; name: string } {
  const m = value.match(/^(.*?)\s*<([^>]+)>/);
  if (m) return { email: addr(m[2]!), name: m[1]!.replace(/^"|"$/g, "").trim() };
  return { email: addr(value), name: "" };
}

const emailList = (value: string) =>
  value
    .split(",")
    .map((v) => parseAddress(v).email)
    .filter(Boolean);

type Box = { id: string; user_id: string; from_email: string; imap_state: unknown };

/**
 * Pull new messages from the Gmail inbox and sent folder into mail_messages.
 * State (last sync timestamp) is stored in the mailbox's imap_state column,
 * under the "gmail" key, so no schema change is needed.
 */
export async function syncGmailMailbox(db: SupabaseClient<Database>, box: Box) {
  const state = { ...((box.imap_state ?? {}) as Record<string, { after?: number }>) };
  const prev = state["gmail"];
  const fresh = !prev?.after;
  const after = prev?.after ?? Math.floor((Date.now() - 30 * 86400000) / 1000);
  const own = addr(box.from_email);
  let saved = 0;
  let bounced = 0;

  for (const folder of ["inbox", "sent"] as const) {
    const listRes = await gmailGateway(
      `/users/me/messages?maxResults=100&q=${encodeURIComponent(`in:${folder} after:${after}`)}`,
    );
    const list = (await listRes.json()) as { messages?: { id: string }[] };
    const ids = (list.messages ?? []).map((m) => m.id);
    if (!ids.length) continue;

    const keys = ids.map((id) => `gmail:${id}`);
    const { data: existing } = await db
      .from("mail_messages")
      .select("provider_message_id")
      .eq("user_id", box.user_id)
      .in("provider_message_id", keys);
    const known = new Set((existing ?? []).map((e) => e.provider_message_id));
    if (folder === "sent" && known.size) {
      // Emails written in the app and sent via Gmail: found in Sent => delivered, keep tracking.
      await db.from("mail_messages").update({ delivered_at: new Date().toISOString() })
        .eq("user_id", box.user_id).in("provider_message_id", [...known]).is("delivered_at", null);
    }

    for (const id of ids) {
      const key = `gmail:${id}`;
      if (known.has(key)) continue;
      const msgRes = await gmailGateway(`/users/me/messages/${id}?format=full`);
      const msg = (await msgRes.json()) as GmailMessage;
      const headers = msg.payload?.headers;
      const from = parseAddress(hdr(headers, "From"));
      const to = emailList(hdr(headers, "To"));
      const cc = emailList(hdr(headers, "Cc"));
      const subject = hdr(headers, "Subject").slice(0, 500);
      const { html, text } = extractBodies(msg.payload);
      const when = msg.internalDate ? new Date(Number(msg.internalDate)).toISOString() : new Date().toISOString();
      const out = folder === "sent" || from.email === own;

      // Bounce report: mark the original message as rejected.
      if (!out && /mailer-daemon|postmaster/i.test(from.email)) {
        const refs = [...text.matchAll(/Message-ID:\s*(<[^>]+>)/gi)].map((m) => m[1]!);
        if (refs.length) {
          const reason = classifyBounce(`${subject} ${text}`)?.reason ?? "rejet sans motif";
          const { count } = await db
            .from("mail_messages")
            .update({ status: "bounced", bounced_at: new Date().toISOString(), error: reason }, { count: "exact" })
            .eq("user_id", box.user_id)
            .in("provider_message_id", refs);
          bounced += count ?? 0;
        }
        continue;
      }

      const other = out ? to[0] ?? "" : from.email;
      const { data: contact } = other
        ? await db.from("contacts").select("id").eq("user_id", box.user_id).eq("email", other).maybeSingle()
        : { data: null };

      const { error } = await db.from("mail_messages").insert({
        user_id: box.user_id,
        mailbox_id: box.id,
        contact_id: contact?.id ?? null,
        direction: out ? "out" : "in",
        source: "gmail",
        from_email: from.email || own,
        from_name: from.name || null,
        to_email: to.join(", ") || own,
        cc: cc.join(", ") || null,
        subject,
        body_html: html.slice(0, 500000) || null,
        body_text: text.slice(0, 200000) || null,
        status: out ? "delivered" : "received",
        delivered_at: out ? when : null,
        provider_message_id: key,
        created_at: when,
      });
      if (error) continue;
      saved++;
      if (!out && !fresh) {
        await db.from("notifications").insert({
          user_id: box.user_id,
          kind: "reply",
          title: `Nouveau message de ${from.email}`,
          body: subject.slice(0, 200),
          link: "/inbox",
        });
      }
    }
  }

  state["gmail"] = { after: Math.floor(Date.now() / 1000) };
  await db
    .from("mailboxes")
    .update({ imap_state: state as never, imap_last_sync_at: new Date().toISOString(), imap_error: null })
    .eq("id", box.id);
  return { saved, bounced };
}
