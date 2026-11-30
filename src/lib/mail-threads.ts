const PREFIX_RE = /^(?:(?:re|fw|fwd|tr|r[eé]p|aw|sv|vs)\s*(?:\[\d+\])?\s*:\s*)+/i;

/** Strips leading reply/forward prefixes (Re:, Fwd:, Tr:, Rép:, etc.) and normalizes spacing. */
export function normalizeSubject(subject: string | null | undefined): string {
  return (subject ?? "").trim().replace(/\s+/g, " ").replace(PREFIX_RE, "").trim();
}

/** Returns a canonical grouping key for a subject, or "" if the subject has no base text. */
export function subjectThreadKey(subject: string | null | undefined): string {
  const base = normalizeSubject(subject);
  if (!base) return "";
  return base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function replySubject(subject: string | null | undefined): string {
  const base = normalizeSubject(subject);
  return base ? `Re: ${base}` : "Re:";
}

/** Builds a PostgREST OR filter that restricts mail_messages to a single contact/email. */
export function buildContactMailFilter(contactId?: string, email?: string): string | null {
  const parts: string[] = [];
  if (contactId) parts.push(`contact_id.eq.${contactId}`);
  const cleanEmail = email?.trim().toLowerCase().replace(/[,()*]/g, "");
  if (cleanEmail) {
    parts.push(`from_email.eq.${cleanEmail}`, `to_email.eq.${cleanEmail}`, `cc.ilike.*${cleanEmail}*`);
  }
  return parts.length ? parts.join(",") : null;
}

export type ThreadableItem = {
  key: string;
  dir: "in" | "out";
  kind: "mail" | "campaign";
  who: string;
  from: string;
  fromName?: string | null;
  subject: string;
  date: string;
  html?: string | null;
  text?: string | null;
};

export type MailThread<T extends ThreadableItem> = {
  threadKey: string;
  baseSubject: string;
  latest: T;
  items: T[];
  participants: string[];
  hasInbound: boolean;
  hasOutbound: boolean;
};

/** Groups items sharing the same normalized subject into Gmail-style threads, sorted by latest date desc. */
export function groupMessagesIntoThreads<T extends ThreadableItem>(items: T[]): MailThread<T>[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const sk = item.kind === "mail" ? subjectThreadKey(item.subject) : "";
    const key = sk ? `subj:${sk}` : `single:${item.key}`;
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }

  const threads: MailThread<T>[] = [];
  for (const [threadKey, bucket] of map) {
    const chronological = [...bucket].sort((a, b) => a.date.localeCompare(b.date));
    const latest = chronological[chronological.length - 1]!;
    const participants: string[] = [];
    const seen = new Set<string>();
    for (const m of chronological) {
      const label = (m.dir === "in" ? m.fromName?.trim() || m.who : m.who).trim();
      const norm = label.toLowerCase();
      if (label && !seen.has(norm)) {
        seen.add(norm);
        participants.push(label);
      }
    }
    threads.push({
      threadKey,
      baseSubject: normalizeSubject(latest.subject) || latest.subject,
      latest,
      items: chronological,
      participants,
      hasInbound: chronological.some((m) => m.dir === "in"),
      hasOutbound: chronological.some((m) => m.dir === "out"),
    });
  }

  return threads.sort((a, b) => b.latest.date.localeCompare(a.latest.date));
}

/** Extracts a short plain-text preview snippet from an email body. */
export function snippetFromBody(text?: string | null, html?: string | null, maxLen = 110): string {
  const source = text?.trim()
    ? /<[a-z][\s\S]*>/i.test(text)
      ? splitQuotedHtml(text).main
      : splitQuotedText(text).main || text
    : html
      ? splitQuotedHtml(html).main
      : "";
  const raw = source
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const clean = raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

const TEXT_QUOTE_MARKER = /^(?:Le .+ a écrit\s*:|On .+ wrote:|De\s*: .+|From\s*: .+|-{3,}\s*(?:Message d'origine|Original Message|Forwarded message)\s*-{3,})/i;

/** Splits plain-text email into the new message and the quoted reply history. */
export function splitQuotedText(text: string): { main: string; quoted: string } {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let cut = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (TEXT_QUOTE_MARKER.test(line) || (line.startsWith(">") && i > 0)) {
      cut = i;
      break;
    }
  }
  if (cut <= 0) return { main: text.trim(), quoted: "" };
  return {
    main: lines.slice(0, cut).join("\n").trim(),
    quoted: lines.slice(cut).join("\n").trim(),
  };
}

/** Splits HTML email into the primary content and any trailing Gmail/standard quoted history. */
export function splitQuotedHtml(html: string): { main: string; quoted: string } {
  const patterns = [
    /<div\b[^>]*class=["'][^"']*gmail_quote[^"']*["'][^>]*>/i,
    /<div\b[^>]*class=["'][^"']*yahoo_quoted[^"']*["'][^>]*>/i,
    /<div\b[^>]*id=["']divRplyFwdMsg["'][^>]*>/i,
    /<blockquote\b[^>]*type=["']cite["'][^>]*>/i,
  ];
  let idx = -1;
  for (const re of patterns) {
    const m = re.exec(html);
    if (m && m.index > 0 && (idx === -1 || m.index < idx)) idx = m.index;
  }
  if (idx <= 0) return { main: html, quoted: "" };
  const main = html.slice(0, idx).trim();
  const quoted = html.slice(idx).trim();
  const plainMain = main.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();
  if (!plainMain && !/<img\b/i.test(main)) return { main: html, quoted: "" };
  return { main, quoted };
}

const EMAIL_BASE_CSS = `
<style>
  html, body {
    margin: 0;
    padding: 16px 20px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    color: #0F172A;
    background: #FFFFFF;
    word-wrap: break-word;
    overflow-wrap: anywhere;
  }
  p { margin: 0 0 10px; }
  p:last-child { margin-bottom: 0; }
  a { color: #1D4ED8; text-decoration: underline; text-underline-offset: 2px; }
  img { max-width: 100%; height: auto; }
  blockquote {
    margin: 12px 0;
    padding: 4px 0 4px 12px;
    border-left: 3px solid #CBD5E1;
    color: #475569;
  }
  table { max-width: 100%; }
  pre { white-space: pre-wrap; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
</style>`;

/** Wraps an HTML email snippet or full document with clean base typography for sandboxed iframe rendering. */
export function wrapEmailHtml(html: string): string {
  if (/<head[\s>]/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1><base target="_blank">${EMAIL_BASE_CSS}`);
  }
  if (/<html[\s>]/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, `<html$1><head><meta charset="utf-8"><base target="_blank">${EMAIL_BASE_CSS}</head>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">${EMAIL_BASE_CSS}</head><body>${html}</body></html>`;
}

/** Estimates a comfortable iframe height (in px) without executing untrusted scripts inside the sandbox. */
export function estimateIframeHeight(html: string, min = 148, max = 460): number {
  const plain = html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const lines = plain
    .split("\n")
    .reduce((acc, l) => acc + (l.trim() ? Math.max(1, Math.ceil(l.trim().length / 82)) : 0.6), 0);
  const images = (html.match(/<img\b/gi) ?? []).length;
  const estimated = Math.round(40 + lines * 21 + images * 120);
  return Math.max(min, Math.min(max, estimated));
}