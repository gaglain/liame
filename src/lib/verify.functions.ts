import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const DISPOSABLE = new Set([
  "mailinator.com",
  "yopmail.com",
  "tempmail.com",
  "temp-mail.org",
  "guerrillamail.com",
  "10minutemail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
  "fakeinbox.com",
  "jetable.org",
  "maildrop.cc",
]);

const ROLE_LOCALS = new Set([
  "info",
  "contact",
  "admin",
  "support",
  "sales",
  "hello",
  "noreply",
  "no-reply",
  "postmaster",
  "webmaster",
  "billing",
  "office",
  "team",
]);

const SYNTAX = /^[^\s@,;]+@[^\s@,;.]+(\.[^\s@,;.]+)+$/;

type Result = {
  email: string;
  status: "valid" | "risky" | "invalid" | "unknown";
  score: number;
  reason: string;
  is_disposable: boolean;
  is_role_account: boolean;
  mx_found: boolean;
};

async function hasMx(domain: string, cache: Map<string, boolean>): Promise<boolean> {
  const cached = cache.get(domain);
  if (cached !== undefined) return cached;
  let found = false;
  try {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
      { headers: { accept: "application/dns-json" } },
    );
    if (res.ok) {
      const json = (await res.json()) as { Status?: number; Answer?: { type: number }[] };
      found = json.Status === 0 && Boolean(json.Answer?.some((a) => a.type === 15));
      if (!found && json.Status === 0) {
        const aRes = await fetch(
          `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=A`,
          { headers: { accept: "application/dns-json" } },
        );
        if (aRes.ok) {
          const aJson = (await aRes.json()) as { Answer?: unknown[] };
          found = Boolean(aJson.Answer?.length);
        }
      }
    }
  } catch {
    found = false;
  }
  cache.set(domain, found);
  return found;
}

async function verifyOne(raw: string, cache: Map<string, boolean>): Promise<Result> {
  const email = raw.trim().toLowerCase();
  const base = {
    email,
    is_disposable: false,
    is_role_account: false,
    mx_found: false,
  };

  if (!SYNTAX.test(email)) {
    return { ...base, status: "invalid", score: 0, reason: "syntax" };
  }

  const [local, domain] = email.split("@") as [string, string];
  const disposable = DISPOSABLE.has(domain);
  const role = ROLE_LOCALS.has(local);
  const mx = await hasMx(domain, cache);

  if (!mx) {
    return { ...base, status: "invalid", score: 5, reason: "no_mx", is_disposable: disposable, is_role_account: role };
  }
  if (disposable) {
    return { ...base, status: "risky", score: 25, reason: "disposable", is_disposable: true, is_role_account: role, mx_found: true };
  }
  if (role) {
    return { ...base, status: "risky", score: 60, reason: "role", is_role_account: true, mx_found: true };
  }
  return { ...base, status: "valid", score: 95, reason: "ok", mx_found: true };
}

const Input = z.object({
  emails: z.string().min(1).max(60000),
  listName: z.string().trim().max(80).optional(),
});

export const verifyEmails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const emails = Array.from(
      new Set(
        data.emails
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),
    ).slice(0, 1000);

    if (emails.length === 0) return { verified: 0, credits: null as number | null };

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("credits")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);

    const credits = profile?.credits ?? 0;
    if (credits < emails.length) {
      throw new Error("insufficient_credits");
    }

    let listId: string | null = null;
    if (data.listName) {
      const { data: list, error } = await supabase
        .from("contact_lists")
        .insert({ user_id: userId, name: data.listName })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      listId = list.id;
    }

    const cache = new Map<string, boolean>();
    const results: Result[] = [];
    const size = 20;
    for (let i = 0; i < emails.length; i += size) {
      const chunk = emails.slice(i, i + size);
      results.push(...(await Promise.all(chunk.map((e) => verifyOne(e, cache)))));
    }

    const rows = results.map((r) => ({
      user_id: userId,
      list_id: listId,
      email: r.email,
      status: r.status,
      score: r.score,
      reason: r.reason,
      is_disposable: r.is_disposable,
      is_role_account: r.is_role_account,
      mx_found: r.mx_found,
      verified_at: new Date().toISOString(),
    }));

    const { error: insertError } = await supabase.from("contacts").insert(rows);
    if (insertError) throw new Error(insertError.message);

    const remaining = credits - emails.length;
    const { error: creditError } = await supabase
      .from("profiles")
      .update({ credits: remaining })
      .eq("id", userId);
    if (creditError) throw new Error(creditError.message);

    await supabase.from("credit_events").insert({
      user_id: userId,
      kind: "verification",
      amount: -emails.length,
      note: data.listName ?? null,
    });

    return { verified: results.length, credits: remaining };
  });

export const getWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [{ data: profile }, { data: contacts }] = await Promise.all([
      supabase.from("profiles").select("email, full_name, company, credits").eq("id", userId).maybeSingle(),
      supabase
        .from("contacts")
        .select("id, email, status, score, reason, verified_at")
        .eq("user_id", userId)
        .order("verified_at", { ascending: false })
        .limit(500),
    ]);

    const list = contacts ?? [];
    return {
      profile: profile ?? null,
      contacts: list,
      stats: {
        total: list.length,
        valid: list.filter((c) => c.status === "valid").length,
        risky: list.filter((c) => c.status === "risky").length,
        invalid: list.filter((c) => c.status === "invalid").length,
      },
    };
  });
