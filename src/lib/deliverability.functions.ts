import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type DnsAnswer = { data?: string; type?: number };

async function resolve(name: string, type: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
      { headers: { accept: "application/dns-json" } },
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { Answer?: DnsAnswer[] };
    return (json.Answer ?? []).map((a) => (a.data ?? "").replace(/^"|"$/g, ""));
  } catch {
    return [];
  }
}

const DKIM_SELECTORS = ["default", "google", "selector1", "selector2", "k1", "mail", "s1", "dkim"];

export const checkDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ domain: z.string().trim().min(3).max(120) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const domain = data.domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

    const [mxRecords, txtRecords, dmarcRecords] = await Promise.all([
      resolve(domain, "MX"),
      resolve(domain, "TXT"),
      resolve(`_dmarc.${domain}`, "TXT"),
    ]);

    const spfRecord = txtRecords.find((r) => r.toLowerCase().startsWith("v=spf1")) ?? null;
    const dmarcRecord = dmarcRecords.find((r) => r.toLowerCase().startsWith("v=dmarc1")) ?? null;
    const policyMatch = dmarcRecord?.match(/p=(none|quarantine|reject)/i);

    const dkimHits = await Promise.all(
      DKIM_SELECTORS.map(async (selector) => {
        const records = await resolve(`${selector}._domainkey.${domain}`, "TXT");
        return records.some((r) => r.toLowerCase().includes("v=dkim1") || r.toLowerCase().includes("p="));
      }),
    );

    const mx = mxRecords.length > 0;
    const spf = Boolean(spfRecord);
    const dkim = dkimHits.some(Boolean);
    const dmarc = Boolean(dmarcRecord);
    const policy = policyMatch?.[1]?.toLowerCase() ?? null;

    let score = 0;
    if (mx) score += 25;
    if (spf) score += 25;
    if (dkim) score += 25;
    if (dmarc) score += policy === "reject" ? 25 : policy === "quarantine" ? 20 : 15;

    const { error } = await context.supabase.from("domain_checks").insert({
      user_id: context.userId,
      domain,
      mx,
      spf,
      spf_record: spfRecord,
      dkim,
      dmarc,
      dmarc_policy: policy,
      score,
    });
    if (error) throw new Error(error.message);

    return { domain, mx, spf, spfRecord, dkim, dmarc, policy, score, mxHosts: mxRecords.slice(0, 5) };
  });

export const getDomainChecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("domain_checks")
      .select("id, domain, mx, spf, spf_record, dkim, dmarc, dmarc_policy, score, checked_at")
      .eq("user_id", context.userId)
      .order("checked_at", { ascending: false })
      .limit(30);
    return { checks: data ?? [] };
  });
