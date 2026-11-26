import { buildOrfeoEmailNote, resolveOrfeoEmailTarget, shouldSyncEmailToOrfeo } from "./orfeo-mail-sync";

type Db = any;
type OrfeoConnection = {
  id: string;
  user_id: string;
  base_url: string;
  contacts_path: string;
  auth_scheme: string;
  auth_header: string;
  secret_ciphertext: string | null;
};

/** Push a Gmail email written in Liame to its linked Orfeo contact as a note. */
export async function syncMailMessageToOrfeo(db: Db, connection: OrfeoConnection, messageId: string) {
  const { data: message, error } = await db.from("mail_messages")
    .select("id, contact_id, mailbox_id, source, subject, from_email, to_email, cc, body_html, body_text, provider_message_id, mailboxes(provider)")
    .eq("id", messageId).eq("user_id", connection.user_id).maybeSingle();
  if (error) throw new Error(error.message);
  const provider = (message?.mailboxes as { provider?: string } | null)?.provider ?? "";
  if (!message || !shouldSyncEmailToOrfeo(provider, message.source) || !message.provider_message_id) return "skipped";
  if (!message.contact_id) return "not_linked";

  const { data: contact } = await db.from("contacts").select("custom_fields")
    .eq("id", message.contact_id).eq("user_id", connection.user_id).maybeSingle();
  const fields = (contact?.custom_fields ?? {}) as Record<string, string>;
  const targetEntity = resolveOrfeoEmailTarget({
    person: fields["orfeo_person_id"] || fields["orfeo_id"] || "",
    structure: fields["orfeo_structure_id"] || "",
  });
  if (!targetEntity || !Number.isFinite(targetEntity.objectId)) return "not_linked";

  // Reserve the message atomically before calling Orfeo. Concurrent cron runs
  // cannot create the same note twice.
  const { data: reservation, error: reservationError } = await db.from("orfeo_records").insert({
    user_id: connection.user_id,
    connection_id: connection.id,
    resource: "liame_email",
    external_id: message.id,
    label: message.subject || "Email Liame",
    data: { status: "pending", provider_message_id: message.provider_message_id },
    synced_at: new Date().toISOString(),
  }).select("id").maybeSingle();
  if (reservationError) {
    if (reservationError.code === "23505") return "synced";
    throw new Error(reservationError.message);
  }
  if (!reservation) return "synced";

  const { data: profile } = await db.from("profiles").select("full_name, email").eq("id", connection.user_id).maybeSingle();
  const content = buildOrfeoEmailNote({
    author: String(profile?.full_name || profile?.email || ""),
    subject: message.subject || "(sans objet)",
    from: message.from_email,
    to: message.to_email,
    cc: message.cc,
    providerMessageId: message.provider_message_id,
    bodyHtml: message.body_html,
    bodyText: message.body_text,
  });

  const { callConnection, shortReason } = await import("./integrations.functions");
  const target = `${new URL(connection.base_url).origin}/api/note/`;
  let response;
  try {
    response = await callConnection(connection, target, "token", undefined, {
      method: "POST",
      body: {
        content: content.replace(/[<>&]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[char]!),
        content_type: targetEntity.contentType,
        object_id: targetEntity.objectId,
      },
      maxRetries: 6,
      timeoutMs: 15000,
    });
  } catch (cause) {
    await db.from("orfeo_records").delete().eq("id", reservation.id);
    throw cause;
  }
  if (!response.ok) {
    await db.from("orfeo_records").delete().eq("id", reservation.id);
    throw new Error(`Orfeo (${response.status}) : ${shortReason(response.status, response.text)}`);
  }
  const created = JSON.parse(response.text || "{}") as Record<string, unknown>;
  if (created["pk"] == null) throw new Error("Orfeo a répondu sans identifiant de note");
  const stamp = new Date().toISOString();
  const { error: noteError } = await db.from("orfeo_records").upsert({
    user_id: connection.user_id,
    connection_id: connection.id,
    resource: "note",
    external_id: String(created["pk"]),
    label: String(created["content"] ?? content).slice(0, 300),
    data: created,
    synced_at: stamp,
  }, { onConflict: "user_id,resource,external_id" });
  if (noteError) throw new Error(noteError.message);
  const { error: markerError } = await db.from("orfeo_records").update({
    label: message.subject || "Email Liame",
    data: { status: "synced", note_id: String(created["pk"]), provider_message_id: message.provider_message_id },
    synced_at: stamp,
  }).eq("id", reservation.id);
  if (markerError) throw new Error(markerError.message);
  return "synced";
}

/** Retry recent Gmail sends, including messages sent before this safeguard existed. */
export async function syncPendingOrfeoEmails(db: Db, connection: OrfeoConnection) {
  const { data: messages, error } = await db.from("mail_messages")
    .select("id, mailboxes!inner(provider)")
    .eq("user_id", connection.user_id).eq("source", "app").eq("direction", "out")
    .eq("mailboxes.provider", "gmail").like("provider_message_id", "gmail:%")
    .gte("created_at", "2026-11-26T08:45:00.000Z")
    .order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  let synced = 0;
  const errors: string[] = [];
  for (const message of messages ?? []) {
    try {
      if (await syncMailMessageToOrfeo(db, connection, message.id) === "synced") synced++;
    } catch (cause) {
      errors.push(cause instanceof Error ? cause.message : "Échec de remontée email Orfeo");
    }
  }
  return { synced, errors };
}
