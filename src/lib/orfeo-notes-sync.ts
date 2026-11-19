/** Reconcile only a complete upstream note list; never call after a partial fetch. */
export async function reconcileOrfeoNotes(supabase: any, userId: string, connectionId: string, items: Record<string, unknown>[]) {
  const stamp = new Date().toISOString();
  for (let offset = 0; offset < items.length; offset += 500) {
    const rows = items.slice(offset, offset + 500).map((item) => {
      const id = item['pk'] ?? item['id'];
      if (id == null) throw new Error("Note Orfeo sans identifiant ; synchronisation interrompue");
      return { user_id: userId, connection_id: connectionId, resource: 'note', external_id: String(id), label: String(item['content'] ?? id).slice(0, 300), data: item, synced_at: stamp };
    });
    const { error } = await supabase.from('orfeo_records').upsert(rows, { onConflict: 'user_id,resource,external_id' });
    if (error) throw new Error(error.message);
  }
  const { error } = await supabase.from('orfeo_records').delete()
    .eq('user_id', userId).eq('connection_id', connectionId).eq('resource', 'note').lt('synced_at', stamp);
  if (error) throw new Error(error.message);
}