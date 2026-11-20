import { expect, test } from "bun:test";
import { hardBouncedAddresses } from "./bounced-addresses";

/** Minimal stand-in for the Supabase client: every chain resolves the table's rows. */
function fakeDb(rows: Record<string, unknown[]>) {
  const chain = (table: string) => {
    const q: Record<string, unknown> = { select: () => q, eq: () => q, in: () => q, not: () => q, limit: () => q };
    q["then"] = (res: (v: unknown) => unknown) => res({ data: rows[table] ?? [], error: null });
    return q;
  };
  return { from: (table: string) => chain(table) };
}

test("a hard-bounced address is blocked, a full mailbox is not", async () => {
  const db = fakeDb({
    campaign_recipients: [
      { email: "Dead@Example.com", error: "SMTP 550 · adresse inconnue" },
      { email: "full@example.com", error: "SMTP 452 · boîte pleine" },
    ],
    mail_messages: [
      { to_email: "Gone@Example.com", cc: "Cc@Example.com", error: "hard bounce · Invalid recipient address" },
      { to_email: "later@example.com", cc: null, error: "451 · problème temporaire" },
    ],
  });
  const set = await hardBouncedAddresses(db, ["u1"]);
  expect(set.has("dead@example.com")).toBe(true);
  expect(set.has("gone@example.com")).toBe(true);
  expect(set.has("cc@example.com")).toBe(true);
  expect(set.has("full@example.com")).toBe(false);
  expect(set.has("later@example.com")).toBe(false);
});
