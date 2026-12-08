/**
 * Peer-to-peer mailbox warm-up between the user's own connected mailboxes.
 * Sends short, natural French check-in emails with progressive daily ramp-up
 * and optional automatic replies from another connected mailbox.
 */
import { hasEnabledWarmupWork } from "@/lib/idle-work-rules";
import { resolveSpintax } from "@/lib/personalize";
import { sendOne } from "@/lib/send-engine.server";
import { dailyAllowanceForDay } from "@/lib/sequence-rules";

const SUBJECT_TEMPLATES = [
  "{Point rapide|Petit point|Question rapide} sur {le planning|la semaine|les dates d'automne|le calendrier}",
  "{Confirmation|Validation|Suivi} — {réunion|dossier|programmation} {de cette semaine|du mois}",
  "{Bonjour|Salut}, {disponible|un créneau} {demain|jeudi|cette semaine} ?",
  "{Note|Mémo} {interne|d'équipe} : {préparation|mise à jour} {tournée|saison}",
];

const BODY_TEMPLATES = [
  "<p>{Bonjour|Salut},</p><p>{Petit message rapide pour vérifier que tout est bien en place|Je fais un point rapide sur l'avancement} pour {le dossier de la semaine|le planning des prochaines dates|la préparation de la saison}.</p><p>{Dis-moi si c'est bon de ton côté|N'hésite pas si tu veux qu'on ajuste un point}.</p><p>{Bonne journée|À très vite},</p>",
  "<p>{Bonjour|Hello},</p><p>{Je viens de mettre à jour les éléments|Tout est prêt de notre côté} pour {les prochains échanges|la suite du calendrier|la présentation}.</p><p>{On se tient au courant d'ici la fin de journée|Merci pour ton retour quand tu as un moment}.</p><p>{Bien à toi|Bonne suite de journée},</p>",
];

const REPLY_TEMPLATES = [
  "<p>{Merci pour ton message|Bien reçu, merci} !</p><p>{C'est tout bon de mon côté|Parfait, je valide de mon côté}, {on reste là-dessus|je note ça pour la suite}.</p><p>{Bonne journée|À bientôt},</p>",
  "<p>{Super, merci pour le suivi|Top, c'est bien noté} !</p><p>{Je reviens vers toi si besoin|On fait comme ça} pour {la semaine prochaine|la suite du planning}.</p><p>{À très vite|Belle journée},</p>",
];

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)] ?? items[0]!;
}

function sameUtcDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

export async function runWarmupCycle(options: { userId?: string; maxPerMailbox?: number } = {}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const maxPerMailbox = Math.min(options.maxPerMailbox ?? 2, 5);

  let planQuery = supabaseAdmin
    .from("warmup_plans")
    .select("id, user_id, mailbox_id, enabled, daily_start, daily_increment, daily_max, reply_rate, started_at, sent_today, replied_today, last_run_at")
    .eq("enabled", true);
  if (options.userId) planQuery = planQuery.eq("user_id", options.userId);

  const { data: plans, error } = await planQuery;
  if (error) throw new Error(error.message);
  if (!hasEnabledWarmupWork(plans?.length ?? 0)) return { sent: 0, replied: 0, failed: 0, skipped: 0 };

  const userIds = [...new Set(plans.map((p) => p.user_id))];
  const { data: mailboxes } = await supabaseAdmin
    .from("mailboxes")
    .select("id, user_id, label, provider, from_email, from_name, secret_ciphertext")
    .in("user_id", userIds)
    .neq("provider", "smtp");

  const boxesByUser = new Map<string, NonNullable<typeof mailboxes>>();
  for (const mb of mailboxes ?? []) {
    const list = boxesByUser.get(mb.user_id) ?? [];
    list.push(mb);
    boxesByUser.set(mb.user_id, list);
  }

  let sent = 0;
  let replied = 0;
  let failed = 0;
  let skipped = 0;

  for (const plan of plans) {
    const userBoxes = boxesByUser.get(plan.user_id) ?? [];
    const fromBox = userBoxes.find((b) => b.id === plan.mailbox_id);
    const peers = userBoxes.filter((b) => b.id !== plan.mailbox_id && b.from_email !== fromBox?.from_email);
    if (!fromBox || peers.length === 0) {
      skipped += 1;
      continue;
    }

    const isSameDay = plan.last_run_at ? sameUtcDay(new Date(plan.last_run_at), now) : false;
    let sentToday = isSameDay ? plan.sent_today : 0;
    let repliedToday = isSameDay ? plan.replied_today : 0;

    const targetToday = dailyAllowanceForDay({
      dailyLimit: plan.daily_max,
      rampUpEnabled: true,
      rampUpStart: plan.daily_start,
      rampUpIncrement: plan.daily_increment,
      startedAt: plan.started_at,
      now,
    });

    const budget = Math.min(maxPerMailbox, Math.max(0, targetToday - sentToday));
    if (budget <= 0) continue;

    for (let i = 0; i < budget; i += 1) {
      const peer = pick(peers);
      const subject = resolveSpintax(pick(SUBJECT_TEMPLATES));
      const html = resolveSpintax(pick(BODY_TEMPLATES));
      try {
        await sendOne({ mailbox: fromBox, to: peer.from_email, subject, html });
        await supabaseAdmin.from("warmup_logs").insert({
          user_id: plan.user_id,
          from_mailbox_id: fromBox.id,
          to_mailbox_id: peer.id,
          subject,
          kind: "send",
          status: "sent",
        });
        sentToday += 1;
        sent += 1;

        if (Math.random() * 100 < plan.reply_rate) {
          const replySubject = `Re: ${subject}`;
          const replyHtml = resolveSpintax(pick(REPLY_TEMPLATES));
          try {
            await sendOne({ mailbox: peer, to: fromBox.from_email, subject: replySubject, html: replyHtml });
            await supabaseAdmin.from("warmup_logs").insert({
              user_id: plan.user_id,
              from_mailbox_id: peer.id,
              to_mailbox_id: fromBox.id,
              subject: replySubject,
              kind: "reply",
              status: "sent",
            });
            repliedToday += 1;
            replied += 1;
          } catch (replyErr) {
            await supabaseAdmin.from("warmup_logs").insert({
              user_id: plan.user_id,
              from_mailbox_id: peer.id,
              to_mailbox_id: fromBox.id,
              subject: replySubject,
              kind: "reply",
              status: "failed",
              error: replyErr instanceof Error ? replyErr.message.slice(0, 240) : "reply_failed",
            });
          }
        }
      } catch (err) {
        await supabaseAdmin.from("warmup_logs").insert({
          user_id: plan.user_id,
          from_mailbox_id: fromBox.id,
          to_mailbox_id: peer.id,
          subject,
          kind: "send",
          status: "failed",
          error: err instanceof Error ? err.message.slice(0, 240) : "send_failed",
        });
        failed += 1;
      }
    }

    await supabaseAdmin
      .from("warmup_plans")
      .update({
        sent_today: sentToday,
        replied_today: repliedToday,
        last_run_at: now.toISOString(),
      })
      .eq("id", plan.id);
  }

  return { sent, replied, failed, skipped };
}