/** Bounce classification: turn a provider payload or a non-delivery report into a short reason + hard/soft class. */
export type BounceInfo = { reason: string; hard: boolean };

/** [pattern, French label, permanent?] — first match wins. */
const REASONS: [RegExp, string, boolean][] = [
  [/\b5\.1\.1\b|user (unknown|not found|doesn'?t exist|does not exist)|no such user|unknown (user|recipient|local recipient)|recipient (address )?(not found|unknown|rejected|invalid)|mailbox (not found|unavailable|not available)|does not exist|not our recipient|invalid recipient|no mailbox|unrouteable|unroutable|address (is )?(rejected|invalid)/i, "adresse inconnue", true],
  [/\b5\.2\.2\b|\b4\.2\.2\b|mailbox (is )?full|quota (exceeded|exhausted)|over quota|storage limit/i, "boîte pleine", false],
  [/\b5\.7\.1\b|relay (not )?denied|access denied|not permitted|message refused|blocked|blacklist|blacklisted|banned|spam/i, "refusée par le serveur destinataire", true],
  [/account (disabled|deleted)|user is disabled|recipient (is )?disabled|address (is )?no longer/i, "compte désactivé", true],
  [/\b4\.\d\.\d\b|\b4\d\d\b|try again|temporar|service unavailable|connection timed out|timed out|host or service not (available|verifiable)|deferred|greylist/i, "problème temporaire", false],
];

/** Read an SMTP code and a human reason out of a bounce report body. */
export function classifyBounce(text: string | null | undefined): BounceInfo | null {
  const t = (text ?? "").replace(/\s+/g, " ").slice(0, 6000);
  if (!t.trim()) return null;
  const code = t.match(/\b([45]\d\d)\b/)?.[1] ?? null;
  const hit = REASONS.find(([re]) => re.test(t));
  if (!code && !hit) return null;
  const hard = code ? code.startsWith("5") : (hit?.[2] ?? true);
  const reason = [code ? `SMTP ${code}` : null, hit?.[1] ?? null].filter(Boolean).join(" · ");
  return { reason: reason.slice(0, 300), hard };
}

/** Resend delivery-event payload: { type: "email.bounced", data: { bounce: { type, reason, subreason } } }. */
export function resendBounceInfo(data: Record<string, unknown> | null | undefined): BounceInfo | null {
  const b = (data?.["bounce"] ?? {}) as Record<string, unknown>;
  const type = String(b["type"] ?? data?.["bounce_type"] ?? "").toLowerCase();
  const parts = [b["reason"], b["subreason"], data?.["reason"]]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
  if (!type && !parts.length) return null;
  const text = parts.join(" ");
  const hit = REASONS.find(([re]) => re.test(text));
  const hard = type === "hard" || type === "block" || (hit ? hit[2] : !/\bsoft\b|temporar|\b4\d\d\b/i.test(text));
  const reason = [type ? `${type} bounce` : null, hit?.[1] ?? (text || null)].filter(Boolean).join(" · ");
  return { reason: reason.slice(0, 300), hard };
}

/**
 * Permanent failure? Only an explicitly temporary reason (quota, timeout, 4xx) is worth retrying:
 * anything else stays blocked so a dead address is not re-sent to run after run.
 */
export function isHardBounce(error: string | null | undefined): boolean {
  const t = (error ?? "").toLowerCase();
  return !/\bsoft\b|temporar|\b4\d\d\b|4\.\d\.\d|full|quota|timed out|timeout|try again|deferred|greylist|not (available|verifiable)/i.test(t);
}
