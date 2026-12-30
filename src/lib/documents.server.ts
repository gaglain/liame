import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SHARE_TOKEN_RE, TRACK_TOKEN_RE, mergePageSeconds, totalSeconds } from "./document-views";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findSharedAsset(token: string) {
  if (!SHARE_TOKEN_RE.test(token)) return null;
  const { data } = await supabaseAdmin
    .from("media_assets")
    .select("id, user_id, name, bucket, path, mime_type")
    .eq("share_token", token)
    .maybeSingle();
  if (!data || data.mime_type !== "application/pdf") return null;
  return data;
}

/** Public: name and a short-lived link to a PDF its owner chose to share. */
export async function loadSharedDocument(token: string) {
  const asset = await findSharedAsset(token);
  if (!asset) return null;
  const { data: signed } = await supabaseAdmin.storage.from(asset.bucket).createSignedUrl(asset.path, 60 * 60 * 3);
  if (!signed?.signedUrl) return null;
  return { name: asset.name, url: signed.signedUrl };
}

/** Finds who the tracked email was sent to; only within the document owner's own emails. */
async function resolveReader(ownerId: string, trackToken: string | undefined) {
  if (!trackToken || !TRACK_TOKEN_RE.test(trackToken)) return null;
  const { data: mail } = await supabaseAdmin
    .from("mail_messages")
    .select("id, contact_id, to_email")
    .eq("track_token", trackToken)
    .eq("user_id", ownerId)
    .maybeSingle();
  if (mail?.to_email) return { email: mail.to_email.toLowerCase(), contactId: mail.contact_id, source: "mail", sourceId: mail.id };
  const { data: recipient } = await supabaseAdmin
    .from("campaign_recipients")
    .select("campaign_id, contact_id, email")
    .eq("track_token", trackToken)
    .eq("user_id", ownerId)
    .maybeSingle();
  if (recipient?.email) return { email: recipient.email.toLowerCase(), contactId: recipient.contact_id, source: "campaign", sourceId: recipient.campaign_id };
  return null;
}

/** Public: opens a reading session once the PDF is really displayed in a browser. */
export async function startDocumentReading(token: string, trackToken: string | undefined, pageCount: number) {
  const asset = await findSharedAsset(token);
  if (!asset) return null;
  const reader = await resolveReader(asset.user_id, trackToken);
  let contactId = reader?.contactId ?? null;
  if (reader && !contactId) {
    const { data: contact } = await supabaseAdmin
      .from("contacts").select("id").eq("user_id", asset.user_id).eq("email", reader.email).limit(1).maybeSingle();
    contactId = contact?.id ?? null;
  }
  let firstReading = false;
  if (reader) {
    const { count } = await supabaseAdmin
      .from("document_views").select("id", { count: "exact", head: true })
      .eq("asset_id", asset.id).eq("email", reader.email);
    firstReading = (count ?? 0) === 0;
  }
  const { data: view, error } = await supabaseAdmin
    .from("document_views")
    .insert({
      user_id: asset.user_id,
      asset_id: asset.id,
      contact_id: contactId,
      email: reader?.email ?? null,
      source: reader?.source ?? null,
      source_id: reader?.sourceId ?? null,
      page_count: pageCount,
    })
    .select("id")
    .single();
  if (error) {
    console.error("document view start failed", error.message);
    return null;
  }
  if (reader && firstReading) {
    await supabaseAdmin.from("notifications").insert({
      user_id: asset.user_id,
      kind: "document",
      title: `${reader.email} a ouvert un PDF`,
      body: asset.name,
      link: contactId ? `/contact/${contactId}` : "/media",
    });
  }
  return { viewId: view.id };
}

/** Public: the view id is the only capability; time per page can only grow. */
export async function recordDocumentReading(viewId: string, pages: unknown) {
  if (!UUID_RE.test(viewId)) return false;
  const { data: view } = await supabaseAdmin
    .from("document_views").select("id, pages, page_count, started_at").eq("id", viewId).maybeSingle();
  if (!view) return false;
  if (Date.now() - new Date(view.started_at).getTime() > 12 * 60 * 60 * 1000) return false;
  const merged = mergePageSeconds(view.pages, pages, view.page_count);
  const { error } = await supabaseAdmin
    .from("document_views")
    .update({ pages: merged, total_seconds: totalSeconds(merged), last_seen_at: new Date().toISOString() })
    .eq("id", view.id);
  return !error;
}
