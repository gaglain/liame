/**
 * Fetches per-structure details (/api/structure/<pk>/) from Orfeo to enrich
 * `orfeo_records` with `category`, `tags`, and `web_addresses` (which Orfeo
 * omits from the paginated `/api/structure/` list endpoint).
 */
import { decryptSecret } from "@/lib/mailboxCrypto.server";
import type { Connection } from "@/lib/integrations.functions";

async function fetchOrfeoDetail(
  base: string,
  headers: Record<string, string>,
  pk: string,
): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const res = await fetch(`${base}/api/structure/${pk}/`, { headers });
    if (res.status === 429) {
      const retry = Number(res.headers.get("retry-after") ?? "2");
      const waitMs = Math.min(10_000, Math.max(1000, (Number.isFinite(retry) ? retry : 2) * 1000));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`orfeo_${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  }
  throw new Error("orfeo_rate_limited");
}

export async function syncOrfeoStructureDetailsBatch(
  supabase: any,
  conn: Connection & { id: string; user_id: string },
  options: { limit?: number } = {},
) {
  const limit = Math.min(options.limit ?? 50, 200);
  if (!conn.secret_ciphertext) return { updated: 0, remaining: 0, total: 0 };

  const secret = decryptSecret(conn.secret_ciphertext);
  const headers: Record<string, string> = {
    [conn.auth_header || "Authorization"]: `${conn.auth_scheme || "Token"} ${secret}`,
    Accept: "application/json",
  };
  const base = conn.base_url.replace(/\/$/, "");

  const [{ count: total }, { data: pending }] = await Promise.all([
    supabase
      .from("orfeo_records")
      .select("id", { count: "exact", head: true })
      .eq("user_id", conn.user_id)
      .eq("resource", "structure"),
    supabase
      .from("orfeo_records")
      .select("id, external_id, data")
      .eq("user_id", conn.user_id)
      .eq("resource", "structure")
      .is("data->>_detail_synced", null)
      .order("id", { ascending: true })
      .limit(limit),
  ]);

  if (!pending || pending.length === 0) {
    return { updated: 0, remaining: 0, total: total ?? 0 };
  }

  let updated = 0;
  for (const row of pending as { id: string; external_id: string; data: Record<string, unknown> }[]) {
    try {
      const detail = await fetchOrfeoDetail(base, headers, row.external_id);
      const merged: Record<string, unknown> = {
        ...(row.data ?? {}),
        category: detail?.["category"] ?? null,
        tags: Array.isArray(detail?.["tags"]) ? detail["tags"] : [],
        ...(detail?.["web_addresses"] ? { web_addresses: detail["web_addresses"] } : {}),
        _detail_synced: "1",
      };
      await supabase.from("orfeo_records").update({ data: merged }).eq("id", row.id);
      updated += 1;
    } catch (e) {
      if (e instanceof Error && e.message === "orfeo_rate_limited") break;
    }
  }

  const { count: remaining } = await supabase
    .from("orfeo_records")
    .select("id", { count: "exact", head: true })
    .eq("user_id", conn.user_id)
    .eq("resource", "structure")
    .is("data->>_detail_synced", null);

  return { updated, remaining: remaining ?? 0, total: total ?? 0 };
}