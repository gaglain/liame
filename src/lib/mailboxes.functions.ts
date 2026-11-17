import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Sending mailboxes: either a provider API key (Brevo, Resend, SendGrid, Mailgun)
 * or a plain SMTP mailbox. Credentials are stored encrypted and never returned
 * to the browser.
 */

const PROVIDERS = ["smtp", "brevo", "resend", "resend_linked", "sendgrid", "mailgun", "gmail"] as const;

const MailboxInput = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().max(120).default(""),
  provider: z.enum(PROVIDERS).default("smtp"),
  fromEmail: z.string().trim().email().max(190),
  fromName: z.string().trim().max(120).default(""),
  smtpHost: z.string().trim().max(190).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().default(true),
  smtpUser: z.string().trim().max(190).optional(),
  /** SMTP password or provider API key. Empty string keeps the stored one. */
  secret: z.string().max(500).default(""),
  isDefault: z.boolean().default(false),
});

export const getMailboxes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("mailboxes")
      .select(
        "id, label, provider, from_email, from_name, smtp_host, smtp_port, smtp_secure, smtp_user, status, last_error, last_checked_at, is_default, created_at",
      )
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    return { mailboxes: data ?? [] };
  });

export const saveMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => MailboxInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    if (data.provider === "smtp" && (!data.smtpHost || !data.smtpPort)) {
      throw new Error("smtp_host_port_required");
    }

    if (data.provider === "gmail") {
      // Verify the linked Google account and force the from address to it.
      const { gmailProfileEmail } = await import("./gmail.server");
      const email = await gmailProfileEmail();
      if (email !== data.fromEmail.toLowerCase()) {
        throw new Error(`gmail_address_mismatch:${email}`);
      }
    }

    let ciphertext: string | undefined;
    if (data.secret.trim()) {
      const { encryptSecret } = await import("./mailboxCrypto.server");
      ciphertext = encryptSecret(data.secret.trim());
    }

    const row = {
      user_id: userId,
      label: data.label || data.fromEmail,
      provider: data.provider,
      from_email: data.fromEmail.toLowerCase(),
      from_name: data.fromName,
      smtp_host: data.smtpHost ?? null,
      smtp_port: data.smtpPort ?? null,
      smtp_secure: data.smtpSecure,
      smtp_user: data.smtpUser ?? null,
      is_default: data.isDefault,
      status: "pending",
      last_error: null,
      ...(ciphertext ? { secret_ciphertext: ciphertext } : {}),
    };

    if (data.isDefault) {
      await supabase.from("mailboxes").update({ is_default: false }).eq("user_id", userId);
    }

    if (data.id) {
      const { error } = await supabase.from("mailboxes").update(row).eq("id", data.id).eq("user_id", userId);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }

    const { data: inserted, error } = await supabase.from("mailboxes").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    return { id: inserted.id };
  });

export const setDefaultMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await supabase.from("mailboxes").update({ is_default: false }).eq("user_id", userId);
    const { error } = await supabase
      .from("mailboxes")
      .update({ is_default: true })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("mailboxes")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** A Resend key restricted to sending fails on /domains but is still valid. */
async function resendKeyWorks(res: Response) {
  if (res.ok) return { ok: true, detail: "" };
  const text = await res.text();
  if (res.status === 401 && text.includes("restricted_api_key")) {
    return { ok: true, detail: "" };
  }
  return { ok: false, detail: `${res.status} ${text}` };
}

async function checkProvider(provider: string, secret: string) {
  if (provider === "resend_linked") {
    const lovableKey = process.env["LOVABLE_API_KEY"];
    const resendKey = process.env["RESEND_API_KEY"];
    if (!lovableKey || !resendKey) return { ok: false, detail: "resend_not_linked" };
    const res = await fetch("https://connector-gateway.lovable.dev/resend/domains", {
      headers: { authorization: `Bearer ${lovableKey}`, "x-connection-api-key": resendKey },
    });
    return resendKeyWorks(res);
  }
  if (provider === "brevo") {
    const res = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": secret } });
    return { ok: res.ok, detail: res.ok ? "" : `${res.status} ${await res.text()}` };
  }
  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${secret}` } });
    return resendKeyWorks(res);
  }
  if (provider === "sendgrid") {
    const res = await fetch("https://api.sendgrid.com/v3/scopes", { headers: { Authorization: `Bearer ${secret}` } });
    return { ok: res.ok, detail: res.ok ? "" : `${res.status} ${await res.text()}` };
  }
  if (provider === "mailgun") {
    const auth = Buffer.from(`api:${secret}`).toString("base64");
    const res = await fetch("https://api.mailgun.net/v3/domains", { headers: { Authorization: `Basic ${auth}` } });
    return { ok: res.ok, detail: res.ok ? "" : `${res.status} ${await res.text()}` };
  }
  return { ok: false, detail: "unknown_provider" };
}

/** Resolves the SMTP hostname over DNS-over-HTTPS (raw SMTP sockets are unavailable here). */
async function checkSmtpHost(host: string) {
  const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`);
  if (!res.ok) return { ok: false, detail: `dns_${res.status}` };
  const json = (await res.json()) as { Answer?: { data: string }[] };
  const found = (json.Answer ?? []).length > 0;
  return { ok: found, detail: found ? "" : "host_not_resolved" };
}

export const testMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: box } = await supabase
      .from("mailboxes")
      .select("id, provider, smtp_host, secret_ciphertext")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!box) throw new Error("mailbox_not_found");

    let result: { ok: boolean; detail: string };
    if (box.provider === "gmail") {
      try {
        const { gmailProfileEmail } = await import("./gmail.server");
        const email = await gmailProfileEmail();
        result = { ok: true, detail: email };
      } catch (e) {
        result = { ok: false, detail: e instanceof Error ? e.message : "gmail_error" };
      }
    } else if (box.provider === "resend_linked") {
      result = await checkProvider("resend_linked", "");
    } else {
      if (!box.secret_ciphertext) throw new Error("missing_credentials");
      const { decryptSecret } = await import("./mailboxCrypto.server");
      const secret = decryptSecret(box.secret_ciphertext);
      result =
        box.provider === "smtp"
          ? await checkSmtpHost(box.smtp_host ?? "")
          : await checkProvider(box.provider, secret);
    }

    await supabase
      .from("mailboxes")
      .update({
        status: result.ok ? "connected" : "error",
        last_error: result.detail ? result.detail.slice(0, 400) : null,
        last_checked_at: new Date().toISOString(),
      })
      .eq("id", box.id)
      .eq("user_id", userId);

    return { ok: result.ok, detail: result.detail.slice(0, 400) };
  });

/** DNS-over-HTTPS resolution (Google, Cloudflare fallback). */
async function dns(name: string, type: string): Promise<string[]> {
  const parse = (json: { Answer?: { data: string }[] }) =>
    (json.Answer ?? []).map((a) => a.data.replace(/^"|"$/g, "").replace(/"\s+"/g, ""));
  try {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`);
    if (res.ok) return parse(await res.json());
  } catch {
    /* fall through */
  }
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
    });
    if (res.ok) return parse(await res.json());
  } catch {
    /* ignore */
  }
  return [];
}

const DKIM_SELECTORS = [
  "inboxly",
  "default",
  "google",
  "selector1",
  "selector2",
  "mail",
  "k1",
  "s1",
  "s2",
  "brevo1",
  "resend",
  "smtp",
  "dkim",
  "mandrill",
  "zmail",
];

/**
 * Checks the SPF / DKIM / DMARC setup of the domain a mailbox sends from,
 * against live DNS. Returns the records found plus a 0-100 readiness score.
 */
export const checkMailboxAuth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), selector: z.string().trim().max(60).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: box } = await supabase
      .from("mailboxes")
      .select("id, from_email, smtp_host, provider")
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!box) throw new Error("mailbox_not_found");

    const domain = (box.from_email ?? "").split("@")[1]?.toLowerCase() ?? "";
    if (!domain) throw new Error("invalid_from_email");

    const selectors = data.selector?.trim() ? [data.selector.trim(), ...DKIM_SELECTORS] : DKIM_SELECTORS;

    const [mxRecords, txtRecords, dmarcRecords] = await Promise.all([
      dns(domain, "MX"),
      dns(domain, "TXT"),
      dns(`_dmarc.${domain}`, "TXT"),
    ]);

    let dkimRecord: string | null = null;
    let dkimSelector: string | null = null;
    for (const sel of selectors) {
      const records = await dns(`${sel}._domainkey.${domain}`, "TXT");
      const hit = records.find((r) => /p=[A-Za-z0-9+/=]{80,}/.test(r));
      if (hit) {
        dkimRecord = hit;
        dkimSelector = sel;
        break;
      }
    }

    const spfRecord = txtRecords.find((r) => r.toLowerCase().startsWith("v=spf1")) ?? null;
    const dmarcRecord = dmarcRecords.find((r) => r.toLowerCase().startsWith("v=dmarc1")) ?? null;
    const policy = dmarcRecord?.match(/p=(none|quarantine|reject)/i)?.[1]?.toLowerCase() ?? null;
    const spfLookups = spfRecord ? (spfRecord.match(/\b(include|a|mx|exists|redirect)[:=]/gi) ?? []).length : 0;
    const keyBits = /p=([A-Za-z0-9+/=]+)/.exec(dkimRecord ?? "")?.[1]
      ? Math.round((/p=([A-Za-z0-9+/=]+)/.exec(dkimRecord ?? "")![1]!.length * 6) / 100) * 100
      : 0;

    let score = 0;
    if (mxRecords.length > 0) score += 20;
    if (spfRecord) score += 25;
    if (spfRecord && spfLookups <= 10) score += 5;
    if (dkimRecord) score += 30;
    if (dmarcRecord) score += policy === "reject" ? 20 : policy === "quarantine" ? 16 : 10;

    return {
      domain,
      mx: mxRecords.slice(0, 5),
      spf: spfRecord,
      spfLookups,
      dkim: dkimRecord,
      dkimSelector,
      dkimKeyBits: keyBits,
      dmarc: dmarcRecord,
      dmarcPolicy: policy,
      score: Math.min(100, score),
    };
  });
