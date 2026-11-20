import { createFileRoute } from "@tanstack/react-router";
import { resendBounceInfo } from "@/lib/bounce";

/**
 * Inbound mail webhook. Point a provider's inbound parsing (Brevo, Mailgun,
 * SendGrid, Postmark…) or a forward/BCC rule at /api/public/inbound/<token>.
 * The secret token identifies the mailbox; unknown tokens are rejected.
 */
type Parsed = { from: string; fromName?: string; to: string; cc?: string; subject: string; html?: string; text?: string; id?: string };

const addr = (v: unknown): string => {
  const s = typeof v === "string" ? v : Array.isArray(v) ? addr(v[0]) : v && typeof v === "object" ? String((v as any).Address ?? (v as any).address ?? (v as any).email ?? (v as any).Email ?? "") : "";
  const m = s.match(/[^\s<>"',;]+@[^\s<>"',;]+/);
  return m ? m[0].toLowerCase() : "";
};

async function fetchResendContent(emailId: string): Promise<{ html?: string; text?: string }> {
  const key = process.env["RESEND_API_KEY"];
  if (!key || !emailId) return {};
  try {
    const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) return {};
    const j: any = await r.json();
    return { html: j.html ?? undefined, text: j.text ?? undefined };
  } catch { return {}; }
}

async function parse(body: any): Promise<Parsed[]> {
  // Resend inbound webhook: { type: "email.received", data: { email_id, from, to[], subject, ... } }
  if (body?.type === "email.received" && body.data) {
    const d = body.data;
    const content = await fetchResendContent(String(d.email_id ?? ""));
    const m: Parsed = { from: addr(d.from), to: addr(d.to), subject: String(d.subject ?? "") };
    const cc = Array.isArray(d.cc) ? d.cc.map(addr).filter(Boolean).join(", ") : "";
    if (cc) m.cc = cc;
    if (content.html) m.html = content.html;
    if (content.text) m.text = content.text;
    if (d.email_id) m.id = String(d.email_id);
    return [m];
  }
  if (Array.isArray(body.items)) {
    return body.items.map((i: any) => ({
      from: addr(i.From ?? i.from), fromName: i.From?.Name, to: addr(i.To ?? i.to), cc: (i.Cc ?? []).map(addr).join(", "),
      subject: String(i.Subject ?? ""), html: i.RawHtmlBody ?? i.ExtractedMarkdownMessage, text: i.RawTextBody, id: i.MessageId,
    }));
  }
  return [{
    from: addr(body.from ?? body.sender ?? body.From ?? body.FromFull), fromName: body.FromName,
    to: addr(body.to ?? body.recipient ?? body.To ?? body.ToFull), cc: body.cc ?? body.Cc,
    subject: String(body.subject ?? body.Subject ?? ""),
    html: body.html ?? body["body-html"] ?? body.HtmlBody, text: body.text ?? body["body-plain"] ?? body.TextBody,
    id: body["Message-Id"] ?? body.MessageID ?? body.message_id,
  }];
}

export const Route = createFileRoute("/api/public/inbound/$token")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!/^[a-f0-9]{32}$/.test(params.token)) return new Response("not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: mb } = await supabaseAdmin.from("mailboxes").select("id, user_id, from_email").eq("inbound_token", params.token).maybeSingle();
        if (!mb) return new Response("not found", { status: 404 });
        let body: any = {};
        const ct = request.headers.get("content-type") ?? "";
        if (ct.includes("json")) body = await request.json().catch(() => ({}));
        else { const f = await request.formData().catch(() => null); f?.forEach((v, k) => { if (typeof v === "string") body[k] = v; }); }
        // Resend delivery events (email.delivered / bounced / opened / clicked) for messages sent from the app.
        const ev = typeof body?.type === "string" ? body.type : "";
        if (/^email\.(sent|delivered|delivery_delayed|bounced|complained|opened|clicked)$/.test(ev)) {
          const pid = String(body.data?.email_id ?? "");
          if (!pid) return Response.json({ ok: true });
          const now = new Date().toISOString();
          const { data: msg } = await supabaseAdmin.from("mail_messages").select("id, status, opened_at, clicked_at, opens_count, clicks_count").eq("user_id", mb.user_id).eq("provider_message_id", pid).maybeSingle();
          if (msg) {
            const up: { delivered_at?: string; bounced_at?: string; opened_at?: string; clicked_at?: string; status?: string; opens_count?: number; clicks_count?: number; error?: string } = {};
            if (ev === "email.delivered") { up.delivered_at = now; if (msg.status === "sent") up.status = "delivered"; }
            if (ev === "email.bounced" || ev === "email.complained") {
              up.bounced_at = now;
              up.status = ev === "email.bounced" ? "bounced" : "complained";
              up.error = (ev === "email.bounced" ? resendBounceInfo(body.data)?.reason : null) ?? (ev === "email.complained" ? "signalé comme spam" : "rejet sans motif");
            }
            if (ev === "email.opened" && !msg.opened_at) { up.opened_at = now; up.opens_count = msg.opens_count + 1; if (["sent", "delivered"].includes(msg.status)) up.status = "opened"; }
            if (ev === "email.clicked" && !msg.clicked_at) { up.clicked_at = now; up.clicks_count = msg.clicks_count + 1; up.status = "clicked"; }
            if (Object.keys(up).length) await supabaseAdmin.from("mail_messages").update(up as never).eq("id", msg.id);
          }
          return Response.json({ ok: true });
        }
        const own = mb.from_email.toLowerCase();
        let saved = 0;
        for (const m of (await parse(body)).slice(0, 50)) {
          if (!m.from) continue;
          const out = m.from === own;
          const other = out ? m.to : m.from;
          const { data: c } = await supabaseAdmin.from("contacts").select("id").eq("user_id", mb.user_id).eq("email", other).maybeSingle();
          await supabaseAdmin.from("mail_messages").insert({
            user_id: mb.user_id, mailbox_id: mb.id, contact_id: c?.id ?? null, direction: out ? "out" : "in", source: "inbound",
            from_email: m.from, from_name: m.fromName ?? null, to_email: m.to || own, cc: m.cc || null,
            subject: m.subject.slice(0, 500), body_html: m.html?.slice(0, 500000) ?? null, body_text: m.text?.slice(0, 200000) ?? null,
            status: "received", provider_message_id: m.id ?? null,
          });
          if (!out) {
            await supabaseAdmin.from("notifications").insert({ user_id: mb.user_id, kind: "reply", title: `Nouveau message de ${m.from}`, body: m.subject.slice(0, 200), link: "/inbox" });
          }
          saved++;
        }
        return Response.json({ ok: true, saved });
      },
    },
  },
});
