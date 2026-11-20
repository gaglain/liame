import tls from "node:tls";
import PostalMime from "postal-mime";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { classifyBounce } from "./bounce";

/** Minimal IMAP client (TLS, LOGIN, LIST, SELECT, UID SEARCH/FETCH) over node:tls. */
type Untagged = { text: string; literals: Buffer[] };

class Imap {
  private sock!: tls.TLSSocket;
  private buf = Buffer.alloc(0);
  private wake: (() => void) | null = null;
  private failure: Error | null = null;
  private n = 0;

  async connect(host: string, port: number) {
    await new Promise<void>((resolve, reject) => {
      this.sock = tls.connect({ host, port, servername: host }, () => resolve());
      this.sock.setTimeout?.(30000);
      this.sock.on("data", (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); this.wake?.(); });
      this.sock.on("error", (e) => { this.failure = e; reject(e); this.wake?.(); });
      this.sock.on("close", () => { this.failure ??= new Error("imap_connection_closed"); this.wake?.(); });
      this.sock.on("timeout", () => { this.failure = new Error("imap_timeout"); this.sock.destroy(); });
    });
    await this.readLine(); // greeting
  }

  private async waitFor(cond: () => boolean) {
    const deadline = Date.now() + 30000;
    while (!cond()) {
      if (this.failure) throw this.failure;
      if (Date.now() > deadline) throw new Error("imap_timeout");
      await new Promise<void>((r) => { this.wake = r; setTimeout(r, 1000); });
      this.wake = null;
    }
  }

  private async readLine(): Promise<string> {
    await this.waitFor(() => this.buf.indexOf("\r\n") >= 0);
    const i = this.buf.indexOf("\r\n");
    const line = this.buf.subarray(0, i).toString("utf8");
    this.buf = this.buf.subarray(i + 2);
    return line;
  }

  private async readBytes(n: number): Promise<Buffer> {
    await this.waitFor(() => this.buf.length >= n);
    const out = Buffer.from(this.buf.subarray(0, n));
    this.buf = this.buf.subarray(n);
    return out;
  }

  async cmd(command: string): Promise<Untagged[]> {
    const tag = `A${++this.n}`;
    this.sock.write(`${tag} ${command}\r\n`);
    const items: Untagged[] = [];
    for (;;) {
      let line = await this.readLine();
      if (line.startsWith(`${tag} `)) {
        if (!/^\S+ OK/i.test(line)) throw new Error(line.slice(tag.length + 1).slice(0, 300));
        return items;
      }
      const item: Untagged = { text: "", literals: [] };
      for (;;) {
        const m = line.match(/\{(\d+)\}$/);
        if (!m) { item.text += line; break; }
        item.text += line;
        item.literals.push(await this.readBytes(Number(m[1])));
        line = await this.readLine();
      }
      items.push(item);
    }
  }

  close() { try { this.sock.write("Z LOGOUT\r\n"); this.sock.end(); } catch { /* ignore */ } }
}

const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

async function open(host: string, port: number, user: string, password: string) {
  const c = new Imap();
  await c.connect(host, port);
  await c.cmd(`LOGIN ${q(user)} ${q(password)}`);
  return c;
}

export async function testImapLogin(host: string, port: number, user: string, password: string) {
  const c = await open(host, port, user, password);
  c.close();
}

async function folders(c: Imap) {
  const rows = await c.cmd(`LIST "" "*"`);
  const out: { name: string; sent: boolean; flag: boolean; inbox: boolean }[] = [];
  for (const r of rows) {
    const m = r.text.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/i);
    if (!m) continue;
    let name = m[2]!.trim();
    if (name.startsWith('"')) name = name.slice(1, -1).replace(/\\(.)/g, "$1");
    const flags = m[1]!.toLowerCase();
    if (flags.includes("\\noselect")) continue;
    out.push({ name, flag: flags.includes("\\sent"), inbox: name.toUpperCase() === "INBOX", sent: flags.includes("\\sent") || /(^|[./])(sent|envoy|&AMk-l&AOk-ments envoy)/i.test(name) || /sent items|envoy/i.test(name) });
  }
  const sent = out.find((f) => f.flag) ?? out.find((f) => f.sent);
  return { inbox: "INBOX", sent: sent?.name ?? null };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type FolderState = { uidvalidity: string; last: number };
type Box = { id: string; user_id: string; from_email: string; imap_host: string; imap_port: number | null; imap_user: string | null; imap_state: unknown };

const addr = (v: string | undefined | null) => (v ?? "").trim().toLowerCase();

/** Pull new messages from INBOX and the Sent folder into mail_messages. */
export async function syncImapMailbox(db: SupabaseClient<Database>, box: Box, password: string) {
  const c = await open(box.imap_host, box.imap_port ?? 993, box.imap_user || box.from_email, password);
  const state = { ...((box.imap_state ?? {}) as Record<string, FolderState>) };
  const own = addr(box.from_email);
  let saved = 0;
  let bounced = 0;
  try {
    const f = await folders(c);
    const targets: { name: string; sent: boolean }[] = [{ name: f.inbox, sent: false }];
    if (f.sent) targets.push({ name: f.sent, sent: true });
    for (const t of targets) {
      const sel = await c.cmd(`SELECT ${q(t.name)}`);
      const uidvalidity = sel.map((s) => s.text.match(/UIDVALIDITY (\d+)/i)?.[1]).find(Boolean) ?? "0";
      const prev = state[t.name];
      const fresh = !prev || prev.uidvalidity !== uidvalidity;
      let search: string;
      if (fresh) {
        const d = new Date(Date.now() - 30 * 86400000);
        search = `UID SEARCH SINCE ${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
      } else search = `UID SEARCH UID ${prev.last + 1}:*`;
      const res = await c.cmd(search);
      const uids = res.flatMap((r) => (r.text.match(/^\* SEARCH(.*)$/i)?.[1] ?? "").trim().split(/\s+/).filter(Boolean).map(Number))
        .filter((u) => u > (fresh ? 0 : prev!.last)).sort((a, b) => a - b).slice(0, 150);
      let last = fresh ? 0 : prev!.last;
      for (let i = 0; i < uids.length; i += 15) {
        const chunk = uids.slice(i, i + 15);
        const rows = await c.cmd(`UID FETCH ${chunk.join(",")} (UID BODY.PEEK[]<0.400000>)`);
        const parsed = [];
        for (const r of rows) {
          const uid = Number(r.text.match(/UID (\d+)/i)?.[1] ?? 0);
          const raw = r.literals[0];
          if (!uid || !raw) continue;
          last = Math.max(last, uid);
          try { parsed.push(await PostalMime.parse(raw)); } catch { /* skip unparsable */ }
        }
        if (!parsed.length) continue;
        const ids = parsed.map((p) => p.messageId).filter((x): x is string => !!x);
        const { data: existing } = ids.length
          ? await db.from("mail_messages").select("provider_message_id").eq("user_id", box.user_id).in("provider_message_id", ids)
          : { data: [] };
        const known = new Set((existing ?? []).map((e) => e.provider_message_id));
        for (const p of parsed) {
          if (p.messageId && known.has(p.messageId)) continue;
          const from = addr(p.from?.address);
          const text = p.text ?? "";
          // Bounce report: mark the original message as rejected.
          if (!t.sent && /mailer-daemon|postmaster/i.test(from)) {
            const orig = [...text.matchAll(/Message-ID:\s*(<[^>]+>)/gi)].map((m) => m[1]!).filter((x) => x !== p.messageId);
            if (orig.length) {
              const reason = classifyBounce(`${p.subject ?? ""} ${text}`)?.reason ?? "rejet sans motif";
              const { count } = await db.from("mail_messages").update({ status: "bounced", bounced_at: new Date().toISOString(), error: reason }, { count: "exact" })
                .eq("user_id", box.user_id).in("provider_message_id", orig);
              bounced += count ?? 0;
            }
            continue;
          }
          const to = (p.to ?? []).map((x) => addr(x.address)).filter(Boolean);
          const out = t.sent || from === own;
          const other = out ? to[0] ?? "" : from;
          const { data: contact } = other
            ? await db.from("contacts").select("id").eq("user_id", box.user_id).eq("email", other).maybeSingle()
            : { data: null };
          const when = p.date && !isNaN(Date.parse(p.date)) ? new Date(p.date).toISOString() : new Date().toISOString();
          const { error } = await db.from("mail_messages").insert({
            user_id: box.user_id, mailbox_id: box.id, contact_id: contact?.id ?? null, direction: out ? "out" : "in", source: "imap",
            from_email: from || own, from_name: p.from?.name || null, to_email: to.join(", ") || own,
            cc: (p.cc ?? []).map((x) => addr(x.address)).filter(Boolean).join(", ") || null,
            subject: (p.subject ?? "").slice(0, 500), body_html: p.html?.slice(0, 500000) ?? null, body_text: text.slice(0, 200000) || null,
            status: out ? "delivered" : "received", delivered_at: out ? when : null,
            provider_message_id: p.messageId ?? null, created_at: when,
          });
          if (error) continue;
          saved++;
          if (!out && !fresh) {
            await db.from("notifications").insert({ user_id: box.user_id, kind: "reply", title: `Nouveau message de ${from}`, body: (p.subject ?? "").slice(0, 200), link: "/inbox" });
          }
        }
      }
      state[t.name] = { uidvalidity, last: Math.max(last, fresh ? 0 : prev!.last) };
    }
  } finally {
    c.close();
  }
  await db.from("mailboxes").update({ imap_state: state as never, imap_last_sync_at: new Date().toISOString(), imap_error: null }).eq("id", box.id);
  return { saved, bounced };
}
