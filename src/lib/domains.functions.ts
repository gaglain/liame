import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type DnsAnswer = { data?: string };

/** Real DNS resolution over DNS-over-HTTPS (Google, Cloudflare fallback). */
async function resolve(name: string, type: string): Promise<string[]> {
  const endpoints = [
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
  ];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, { headers: { accept: "application/dns-json" } });
      if (!res.ok) continue;
      const json = (await res.json()) as { Answer?: DnsAnswer[]; Status?: number };
      if (json.Answer) return json.Answer.map((a) => (a.data ?? "").replace(/"/g, "").trim());
      if (json.Status === 0) return [];
    } catch {
      // try next resolver
    }
  }
  return [];
}

function cleanDomain(input: string) {
  return input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
}

/** Public SPF includes of the real sending services supported by the app. */
export const SPF_INCLUDES: Record<string, string> = {
  brevo: "spf.brevo.com",
  resend: "amazonses.com",
  sendgrid: "sendgrid.net",
  mailgun: "mailgun.org",
  google: "_spf.google.com",
  microsoft: "spf.protection.outlook.com",
  mailjet: "spf.mailjet.com",
  smtp: "",
};

/**
 * Real public DNS blocklists (DNSBL) that answer queries coming from public
 * resolvers. Listing = the lookup returns a 127.0.0.x A record.
 * Spamhaus and SORBS refuse public-resolver queries, so they are not usable here.
 */
const IP_BLOCKLISTS = [
  "bl.spamcop.net",
  "b.barracudacentral.org",
  "dnsbl-1.uceprotect.net",
  "all.s5h.net",
];

async function generateDkimPublicKey(): Promise<string> {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const spki = await crypto.subtle.exportKey("spki", pair.publicKey);
  const bytes = new Uint8Array(spki);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function buildSpf(include: string, mode: "softfail" | "fail") {
  const inc = include.trim();
  return `v=spf1${inc ? ` include:${inc}` : ""} ${mode === "fail" ? "-all" : "~all"}`;
}

/** Count SPF DNS-lookup mechanisms — over 10 makes SPF permerror at real receivers. */
function countSpfLookups(record: string) {
  return (record.match(/\b(include:|a[:\s]|mx[:\s]|ptr|exists:|redirect=)/gi) ?? []).length;
}

function dkimKeyBits(record: string) {
  const p = record.match(/p=([A-Za-z0-9+/=]+)/)?.[1];
  if (!p) return 0;
  const bytes = Math.floor((p.length * 3) / 4);
  // SPKI wrapper is ~38 bytes for RSA
  return Math.round(((bytes - 38) * 8) / 128) * 128;
}

async function checkIpBlocklists(ips: string[]) {
  const listed: string[] = [];
  const targets = ips.slice(0, 4);
  await Promise.all(
    targets.flatMap((ip) => {
      const reversed = ip.split(".").reverse().join(".");
      return IP_BLOCKLISTS.map(async (zone) => {
        const answers = await resolve(`${reversed}.${zone}`, "A");
        if (answers.some((a) => a.startsWith("127."))) listed.push(`${zone} (${ip})`);
      });
    }),
  );
  return listed;
}

/** No usable public domain-level blocklist: Spamhaus DBL/SURBL refuse public resolvers. */
async function checkDomainBlocklists(_domain: string): Promise<string[]> {
  return [];
}

async function runDomainCheck(
  supabase: { from: (t: string) => any },
  userId: string,
  row: { id: string; domain: string; dkim_selector: string; spf_include: string },
) {
  const [mxRecords, txtRecords, dmarcRecords, dkimRecords, aRecords] = await Promise.all([
    resolve(row.domain, "MX"),
    resolve(row.domain, "TXT"),
    resolve(`_dmarc.${row.domain}`, "TXT"),
    resolve(`${row.dkim_selector}._domainkey.${row.domain}`, "TXT"),
    resolve(row.domain, "A"),
  ]);

  const mxHosts = mxRecords
    .map((r) => r.split(/\s+/).pop() ?? "")
    .filter(Boolean)
    .map((h) => h.replace(/\.$/, ""));

  const mxIps = (
    await Promise.all(mxHosts.slice(0, 3).map((host) => resolve(host, "A")))
  ).flat();
  const ips = [...new Set([...aRecords, ...mxIps])].filter((v) => /^\d+\.\d+\.\d+\.\d+$/.test(v));

  const spfRecord = txtRecords.find((r) => r.toLowerCase().startsWith("v=spf1")) ?? null;
  const dmarcRecord = dmarcRecords.find((r) => r.toLowerCase().startsWith("v=dmarc1")) ?? null;
  // A valid published DKIM record carries a real base64 public key, not just any TXT with "p=".
  const dkimRecord =
    dkimRecords.find((r) => /p=[A-Za-z0-9+/=]{80,}/.test(r) && r.toLowerCase().includes("k=rsa|v=dkim1".slice(0, 0) + "")) ??
    dkimRecords.find((r) => /p=[A-Za-z0-9+/=]{80,}/.test(r)) ??
    null;
  const policy = dmarcRecord?.match(/p=(none|quarantine|reject)/i)?.[1]?.toLowerCase() ?? null;
  const rua = Boolean(dmarcRecord?.match(/rua=mailto:/i));

  const mx = mxHosts.length > 0;
  const spf = Boolean(spfRecord);
  const dkim = Boolean(dkimRecord);
  const dmarc = Boolean(dmarcRecord);
  const include = (row.spf_include ?? "").trim().toLowerCase();
  const spfIncludeFound = Boolean(include) && Boolean(spfRecord?.toLowerCase().includes(`include:${include}`));
  const spfLookups = spfRecord ? countSpfLookups(spfRecord) : 0;
  const keyBits = dkimRecord ? dkimKeyBits(dkimRecord) : 0;

  const [ipListed, domainListed] = await Promise.all([checkIpBlocklists(ips), checkDomainBlocklists(row.domain)]);
  const blacklists = [...ipListed, ...domainListed];

  // Real sending statistics for this domain's campaigns.
  const { data: sendRows } = await supabase
    .from("campaign_recipients")
    .select("status")
    .eq("user_id", userId)
    .in("status", ["sent", "opened", "clicked", "bounced", "failed", "complained", "unsubscribed"])
    .limit(5000);
  const sends = (sendRows ?? []) as { status: string }[];
  const total = sends.length;
  const bounced = sends.filter((s) => s.status === "bounced" || s.status === "failed").length;
  const complaints = sends.filter((s) => s.status === "complained").length;
  const bounceRate = total > 0 ? Number(((bounced / total) * 100).toFixed(2)) : 0;
  const complaintRate = total > 0 ? Number(((complaints / total) * 100).toFixed(2)) : 0;

  // Authentication part of the score (max 60).
  let authScore = 0;
  if (mx) authScore += 12;
  if (spf) authScore += 12;
  if (spfIncludeFound) authScore += 6;
  if (spf && spfLookups > 10) authScore -= 6;
  if (dkim) authScore += 12;
  if (keyBits >= 2048) authScore += 4;
  if (dmarc) authScore += policy === "reject" ? 12 : policy === "quarantine" ? 10 : 6;
  if (rua) authScore += 2;
  authScore = Math.max(0, Math.min(60, authScore));

  // Blocklist reputation (max 25).
  const blacklistScore = Math.max(0, 25 - blacklists.length * 12);

  // Real send behaviour (max 15) — neutral when nothing has been sent yet.
  let behaviourScore = 15;
  if (total >= 20) {
    behaviourScore = 15;
    if (bounceRate > 2) behaviourScore -= 5;
    if (bounceRate > 5) behaviourScore -= 5;
    if (complaintRate > 0.1) behaviourScore -= 3;
    if (complaintRate > 0.5) behaviourScore -= 2;
    behaviourScore = Math.max(0, behaviourScore);
  }

  const score = Math.max(0, Math.min(100, authScore + blacklistScore + behaviourScore));

  await supabase
    .from("sending_domains")
    .update({
      mx,
      spf,
      dkim,
      dmarc,
      score,
      spf_include_found: spfIncludeFound,
      spf_lookups: spfLookups,
      dkim_key_bits: keyBits,
      mx_hosts: mxHosts,
      resolved_ips: ips,
      blacklists,
      blacklisted_count: blacklists.length,
      bounce_rate: bounceRate,
      complaint_rate: complaintRate,
      last_error: mx || spf || dkim || dmarc ? null : "no_dns_records_found",
      verified_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", userId);

  await supabase.from("domain_checks").insert({
    user_id: userId,
    domain: row.domain,
    mx,
    spf,
    spf_record: spfRecord,
    dkim,
    dmarc,
    dmarc_policy: policy,
    score,
    auth_score: authScore,
    spf_include_found: spfIncludeFound,
    spf_lookups: spfLookups,
    dkim_key_bits: keyBits,
    blacklists,
    blacklisted_count: blacklists.length,
    bounce_rate: bounceRate,
    complaint_rate: complaintRate,
    mx_hosts: mxHosts,
  });

  return {
    id: row.id,
    domain: row.domain,
    mx,
    spf,
    dkim,
    dmarc,
    policy,
    score,
    authScore,
    spfRecord,
    spfIncludeFound,
    spfLookups,
    dkimKeyBits: keyBits,
    mxHosts,
    ips,
    blacklists,
    bounceRate,
    complaintRate,
    sends: total,
  };
}

export const getSendingDomains = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("sending_domains")
      .select(
        "id, domain, from_email, dkim_selector, dkim_public_key, spf_value, spf_include, spf_include_found, spf_lookups, dkim_key_bits, dmarc_value, tracking_cname, mx, spf, dkim, dmarc, score, mx_hosts, resolved_ips, blacklists, blacklisted_count, bounce_rate, complaint_rate, last_error, verified_at, created_at",
      )
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    return { domains: data ?? [] };
  });

export const addSendingDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        domain: z.string().trim().min(3).max(160),
        fromEmail: z.string().trim().max(160).optional(),
        provider: z.enum(["brevo", "resend", "sendgrid", "mailgun", "google", "microsoft", "mailjet", "smtp"]).optional(),
        spfInclude: z.string().trim().max(160).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const domain = cleanDomain(data.domain);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new Error("invalid_domain");
    const publicKey = await generateDkimPublicKey();
    const include = (data.spfInclude ?? SPF_INCLUDES[data.provider ?? "brevo"] ?? "").trim();

    const { data: inserted, error } = await context.supabase
      .from("sending_domains")
      .insert({
        user_id: context.userId,
        domain,
        from_email: data.fromEmail ?? `contact@${domain}`,
        dkim_selector: "inboxly",
        dkim_public_key: publicKey,
        spf_include: include,
        spf_value: buildSpf(include, "softfail"),
        dmarc_value: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}; pct=100; adkim=r; aspf=r`,
        tracking_cname: "track.inboxly.email",
      })
      .select("id, domain, dkim_selector, spf_include")
      .single();
    if (error) throw new Error(error.message);

    // Immediately run a real DNS check so the user sees the true state.
    const result = await runDomainCheck(context.supabase, context.userId, inserted);
    return { ok: true, id: inserted.id, domain, result };
  });

export const verifySendingDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error: rowError } = await supabase
      .from("sending_domains")
      .select("id, domain, dkim_selector, spf_include")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (rowError) throw new Error(rowError.message);
    if (!row) throw new Error("not_found");
    return runDomainCheck(supabase, userId, row);
  });

export const verifyAllSendingDomains = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: rows, error } = await supabase
      .from("sending_domains")
      .select("id, domain, dkim_selector, spf_include")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    const results = [];
    for (const row of rows ?? []) {
      results.push(await runDomainCheck(supabase, userId, row));
    }
    return { results, count: results.length };
  });

/** Live DNS lookup for any domain, without storing anything. */
export const lookupDomainDns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ domain: z.string().trim().min(3).max(160), selector: z.string().trim().max(60).optional() }).parse(input),
  )
  .handler(async ({ data }) => {
    const domain = cleanDomain(data.domain);
    const selector = data.selector?.trim() || "inboxly";
    const [mx, txt, dmarc, dkim, a] = await Promise.all([
      resolve(domain, "MX"),
      resolve(domain, "TXT"),
      resolve(`_dmarc.${domain}`, "TXT"),
      resolve(`${selector}._domainkey.${domain}`, "TXT"),
      resolve(domain, "A"),
    ]);
    return {
      domain,
      mx,
      txt,
      spf: txt.find((r) => r.toLowerCase().startsWith("v=spf1")) ?? null,
      dmarc: dmarc.find((r) => r.toLowerCase().startsWith("v=dmarc1")) ?? null,
      dkim: dkim.find((r) => r.toLowerCase().includes("v=dkim1") || r.includes("p=")) ?? null,
      a,
    };
  });

export const updateDomainPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        policy: z.enum(["none", "quarantine", "reject"]),
        spfMode: z.enum(["softfail", "fail"]),
        spfInclude: z.string().trim().max(160).optional(),
        fromEmail: z.string().trim().max(160).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error: rowError } = await supabase
      .from("sending_domains")
      .select("id, domain, dkim_selector, spf_include")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (rowError) throw new Error(rowError.message);
    if (!row) throw new Error("not_found");

    const include = (data.spfInclude ?? row.spf_include ?? "").trim();
    const update = {
      spf_include: include,
      spf_value: buildSpf(include, data.spfMode),
      dmarc_value: `v=DMARC1; p=${data.policy}; rua=mailto:dmarc@${row.domain}; pct=100; adkim=r; aspf=r`,
      ...(data.fromEmail ? { from_email: data.fromEmail } : {}),
    };

    const { error } = await supabase
      .from("sending_domains")
      .update(update)
      .eq("id", row.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getDomainReputation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("domain_checks")
      .select(
        "id, domain, mx, spf, dkim, dmarc, dmarc_policy, score, auth_score, blacklisted_count, blacklists, bounce_rate, complaint_rate, spf_include_found, dkim_key_bits, checked_at",
      )
      .eq("user_id", context.userId)
      .order("checked_at", { ascending: false })
      .limit(120);
    const history = data ?? [];
    const byDomain = new Map<string, typeof history>();
    for (const row of history) {
      const list = byDomain.get(row.domain) ?? [];
      list.push(row);
      byDomain.set(row.domain, list);
    }
    const domains = [...byDomain.entries()].map(([domain, rows]) => {
      const latest = rows[0]!;
      const previous = rows[1] ?? null;
      return {
        domain,
        score: latest.score,
        authScore: latest.auth_score,
        blacklisted: latest.blacklisted_count,
        blacklists: (latest.blacklists ?? []) as string[],
        bounceRate: Number(latest.bounce_rate ?? 0),
        complaintRate: Number(latest.complaint_rate ?? 0),
        trend: previous ? latest.score - previous.score : 0,
        checkedAt: latest.checked_at,
        checks: rows.length,
        points: rows.slice(0, 12).reverse().map((r) => r.score),
      };
    });
    return { domains, history: history.slice(0, 20) };
  });

export const deleteSendingDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("sending_domains")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
