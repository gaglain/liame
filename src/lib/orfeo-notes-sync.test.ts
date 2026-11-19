import { expect, test } from "bun:test";
import { reconcileOrfeoNotes } from "./orfeo-notes-sync";

function database(fail = false) {
  const calls: unknown[][] = [];
  const query = {
    upsert: async (rows: unknown) => { calls.push(['upsert', rows]); return { error: fail ? { message: 'write failed' } : null }; },
    delete: () => { calls.push(['delete']); return query; },
    eq: (key: string, value: string) => { calls.push(['eq', key, value]); return query; },
    lt: async (key: string) => { calls.push(['lt', key]); return { error: null }; },
  };
  return { calls, from: () => query };
}
test("une liste Orfeo vide retire les anciennes notes de cette connexion uniquement", async () => {
  const db = database();
  await reconcileOrfeoNotes(db, 'owner', 'connection', []);
  expect(db.calls).toEqual([['delete'], ['eq', 'user_id', 'owner'], ['eq', 'connection_id', 'connection'], ['eq', 'resource', 'note'], ['lt', 'synced_at']]);
});
test("une copie refusée ne déclenche pas la suppression des notes", async () => {
  const db = database(true);
  let failed = false;
  try { await reconcileOrfeoNotes(db, 'owner', 'connection', [{ pk: 6249625, content: 'note' }]); } catch { failed = true; }
  expect(failed).toBe(true);
  expect(db.calls.some(([operation]) => operation === 'delete')).toBe(false);
});