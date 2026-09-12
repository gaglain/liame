import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type DnsAnswer = { data?: string };

async function resolve(name: string, type: string): Promise<string[]> {
  try {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { Answer?: DnsAnswer[] };
    return (json.Answer ?? []).map((a) => (a.data ?? "").replace(/"/g, ""));
  } catch {
    return [];
  }
}

function cleanDomain(input: string) {
  return input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
}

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

async function runDomainCheck(
  supabase: { from: (t: string) => any },
  userId: string,
  row: { id: string; domain: string; dkim_selector: string },
) {
  const [mxRecords, txtRecords, dmarcRecords, dkimRecords] = await Promise.all([
    resolve(row.domain, "MX"),
    resolve(row.domain, "TXT"),
    resolve(`_dmarc.${row.domain}`, "TXT"),
    resolve(`${row.dkim_selector}._domainkey.${row.domain}`, "TXT"),
  ]);

  const spfRecord = txtRecords.find((r) => r.toLowerCase().startsWith("v=spf1")) ?? null;
  const dmarcRecord = dmarcRecords.find((r) => r.toLowerCase().startsWith("v=dmarc1")) ?? null;
  const policy = dmarcRecord?.match(/p=(none|quarantine|reject)/i)?.[1]?.toLowerCase() ?? null;

  const mx = mxRecords.length > 0;
  const spf = Boolean(spfRecord);
  const dkim = dkimRecords.some((r) => r.toLowerCase().includes("v=dkim1") || r.includes("p="));
  const dmarc = Boolean(dmarcRecord);

  let score = 0;
  if (mx) score += 25;
  if (spf) score += 25;
  if (dkim) score += 25;
  if (dmarc) score += policy === "reject" ? 25 : policy === "quarantine" ? 20 : 15;

  await supabase
    .from("sending_domains")
    .update({ mx, spf, dkim, dmarc, score, verified_at: new Date().toISOString() })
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
  });

  return { id: row.id, domain: row.domain, mx, spf, dkim, dmarc, policy, score };
}

export const getSendingDomains = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("sending_domains")
      .select(
        "id, domain, from_email, dkim_selector, dkim_public_key, spf_value, dmarc_value, tracking_cname, mx, spf, dkim, dmarc, score, verified_at, created_at",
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
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const domain = cleanDomain(data.domain);
    const publicKey = await generateDkimPublicKey();

    const { data: inserted, error } = await context.supabase
      .from("sending_domains")
      .insert({
        user_id: context.userId,
        domain,
        from_email: data.fromEmail ?? `contact@${domain}`,
        dkim_selector: "inboxly",
        dkim_public_key: publicKey,
        spf_value: "v=spf1 include:_spf.inboxly.email ~all",
        dmarc_value: `v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}; pct=100; adkim=r; aspf=r`,
        tracking_cname: "track.inboxly.email",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { ok: true, id: inserted.id, domain };
  });

export const verifySendingDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error: rowError } = await supabase
      .from("sending_domains")
      .select("id, domain, dkim_selector")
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
      .select("id, domain, dkim_selector")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    const results = [];
    for (const row of rows ?? []) {
      results.push(await runDomainCheck(supabase, userId, row));
    }
    return { results, count: results.length };
  });

export const updateDomainPolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        policy: z.enum(["none", "quarantine", "reject"]),
        spfMode: z.enum(["softfail", "fail"]),
        fromEmail: z.string().trim().max(160).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error: rowError } = await supabase
      .from("sending_domains")
      .select("id, domain")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (rowError) throw new Error(rowError.message);
    if (!row) throw new Error("not_found");

    const update: Record<string, string> = {
      spf_value: `v=spf1 include:_spf.inboxly.email ${data.spfMode === "fail" ? "-all" : "~all"}`,
      dmarc_value: `v=DMARC1; p=${data.policy}; rua=mailto:dmarc@${row.domain}; pct=100; adkim=r; aspf=r`,
    };
    if (data.fromEmail) update['from_email'] = data.fromEmail;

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
      .select("id, domain, mx, spf, dkim, dmarc, dmarc_policy, score, checked_at")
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
