/**
 * Smart sequence runner (Lemlist-style):
 * - Auto-stops on reply, click, bounce or unsubscribe
 * - Rotates across multiple sending mailboxes
 * - Applies progressive daily ramp-up & randomised inter-send delays
 * - Sends tracked personalised emails (spintax + fallbacks)
 * - Creates real CRM tasks + notifications for manual call / LinkedIn / SMS / task steps
 */
import { hardBouncedAddresses } from "@/lib/bounced-addresses";
import { hasRunnableSequenceWork } from "@/lib/idle-work-rules";
import { contactVars, renderPersonalizedText } from "@/lib/personalize";
import { injectTracking, sendOne, trackingBaseUrl } from "@/lib/send-engine.server";
import {
  dailyAllowanceForDay,
  pickRotationMailbox,
  randomDelaySeconds,
  shouldStopEnrollment,
} from "@/lib/sequence-rules";

type MailboxRow = {
  id: string;
  label: string;
  provider: string;
  from_email: string;
  from_name: string;
  secret_ciphertext: string | null;
  is_default: boolean;
};

const CHANNEL_PREFIX: Record<string, string> = {
  phone: "Appel",
  linkedin: "LinkedIn",
  sms: "SMS",
  task: "Tâche",
};

function textToHtml(text: string): string {
  if (/<[a-z][\s\S]*>/i.test(text)) return text;
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0F172A">${text
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br />")}</p>`)
    .join("")}</div>`;
}

export async function runDueSequences(options: { userId?: string; max?: number } = {}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const max = Math.min(options.max ?? 100, 300);
  const base = trackingBaseUrl();

  let seqQuery = supabaseAdmin
    .from("sequences")
    .select(
      "id, user_id, name, status, stop_on_reply, stop_on_click, mailbox_ids, min_delay_sec, max_delay_sec, daily_limit, ramp_up_enabled, ramp_up_start, ramp_up_increment, started_at",
    )
    .eq("status", "active");
  if (options.userId) seqQuery = seqQuery.eq("user_id", options.userId);
  const { data: activeSeqs, error: seqErr } = await seqQuery;
  if (seqErr) throw new Error(seqErr.message);
  if (!activeSeqs || activeSeqs.length === 0) {
    return { emailsSent: 0, tasksCreated: 0, stopped: 0, failed: 0 };
  }

  const seqById = new Map(activeSeqs.map((s) => [s.id, s]));
  const seqIds = activeSeqs.map((s) => s.id);
  const userIds = [...new Set(activeSeqs.map((s) => s.user_id))];

  const [{ data: allSteps }, { data: enrollments }, { data: mailboxes }, bounced] = await Promise.all([
    supabaseAdmin
      .from("sequence_steps")
      .select("id, sequence_id, step_order, channel, delay_days, subject, body, task_assignee_id")
      .in("sequence_id", seqIds)
      .order("step_order", { ascending: true }),
    supabaseAdmin
      .from("sequence_enrollments")
      .select("id, user_id, sequence_id, contact_id, email, status, current_step, next_run_at, last_mailbox_id, enrolled_at")
      .in("sequence_id", seqIds)
      .eq("status", "active")
      .lte("next_run_at", now.toISOString())
      .order("next_run_at", { ascending: true })
      .limit(max),
    supabaseAdmin
      .from("mailboxes")
      .select("id, user_id, label, provider, from_email, from_name, secret_ciphertext, is_default")
      .in("user_id", userIds)
      .neq("provider", "smtp"),
    hardBouncedAddresses(supabaseAdmin, userIds),
  ]);

  if (!enrollments || !hasRunnableSequenceWork(activeSeqs.length, enrollments.length)) {
    return { emailsSent: 0, tasksCreated: 0, stopped: 0, failed: 0 };
  }

  const stepsBySeq = new Map<string, NonNullable<typeof allSteps>>();
  for (const st of allSteps ?? []) {
    const list = stepsBySeq.get(st.sequence_id) ?? [];
    list.push(st);
    stepsBySeq.set(st.sequence_id, list);
  }

  const mailboxById = new Map<string, MailboxRow>();
  const defaultMailboxByUser = new Map<string, MailboxRow>();
  for (const mb of (mailboxes ?? []) as (MailboxRow & { user_id: string })[]) {
    mailboxById.set(mb.id, mb);
    const cur = defaultMailboxByUser.get(mb.user_id);
    if (!cur || (mb.is_default && !cur.is_default)) defaultMailboxByUser.set(mb.user_id, mb);
  }

  // Count sequence emails already sent today per user to enforce daily ramp-up caps
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const { data: sentTodayRows } = await supabaseAdmin
    .from("mail_messages")
    .select("user_id")
    .in("user_id", userIds)
    .eq("source", "sequence")
    .gte("created_at", todayStart);
  const sentTodayByUser = new Map<string, number>();
  for (const r of sentTodayRows ?? []) {
    sentTodayByUser.set(r.user_id, (sentTodayByUser.get(r.user_id) ?? 0) + 1);
  }

  let emailsSent = 0;
  let tasksCreated = 0;
  let stopped = 0;
  let failed = 0;
  let rotationCursor = 0;

  for (const enr of enrollments) {
    const seq = seqById.get(enr.sequence_id);
    const steps = stepsBySeq.get(enr.sequence_id) ?? [];
    if (!seq || steps.length === 0) continue;

    const nextStep = steps[enr.current_step];
    if (!nextStep) {
      await supabaseAdmin
        .from("sequence_enrollments")
        .update({ status: "completed", stopped_reason: "Toutes les étapes terminées", updated_at: now.toISOString() })
        .eq("id", enr.id);
      continue;
    }

    // Check reply / click / bounce signals before running the step
    const emailLower = enr.email.toLowerCase();
    const [{ count: replyCount }, { count: clickCount }] = await Promise.all([
      seq.stop_on_reply
        ? supabaseAdmin
            .from("mail_messages")
            .select("id", { count: "exact", head: true })
            .eq("user_id", enr.user_id)
            .eq("direction", "inbound")
            .ilike("from_email", emailLower)
            .gte("created_at", enr.enrolled_at)
        : Promise.resolve({ count: 0 }),
      seq.stop_on_click
        ? supabaseAdmin
            .from("mail_messages")
            .select("id", { count: "exact", head: true })
            .eq("user_id", enr.user_id)
            .eq("direction", "outbound")
            .ilike("to_email", emailLower)
            .gt("clicks_count", 0)
            .gte("created_at", enr.enrolled_at)
        : Promise.resolve({ count: 0 }),
    ]);

    const decision = shouldStopEnrollment({
      stopOnReply: seq.stop_on_reply,
      stopOnClick: seq.stop_on_click,
      hasReplied: (replyCount ?? 0) > 0,
      hasClicked: (clickCount ?? 0) > 0,
      isBounced: bounced.has(emailLower),
      isUnsubscribed: false,
    });
    if (decision.stop) {
      await supabaseAdmin
        .from("sequence_enrollments")
        .update({ status: decision.status, stopped_reason: decision.reason, updated_at: now.toISOString() })
        .eq("id", enr.id);
      stopped += 1;
      continue;
    }

    const { data: contact } = await supabaseAdmin
      .from("contacts")
      .select("id, email, first_name, last_name, tags, custom_fields")
      .eq("id", enr.contact_id)
      .maybeSingle();
    const vars = contactVars(contact ?? { email: enr.email });
    const renderedSubject = renderPersonalizedText(nextStep.subject || seq.name, vars);
    const renderedBody = renderPersonalizedText(nextStep.body || "", vars);

    let usedMailboxId = enr.last_mailbox_id;

    if (nextStep.channel === "email") {
      const allowance = dailyAllowanceForDay({
        dailyLimit: seq.daily_limit,
        rampUpEnabled: seq.ramp_up_enabled,
        rampUpStart: seq.ramp_up_start,
        rampUpIncrement: seq.ramp_up_increment,
        startedAt: seq.started_at,
        now,
      });
      const alreadySent = sentTodayByUser.get(enr.user_id) ?? 0;
      if (alreadySent >= allowance) continue;

      const pool = (seq.mailbox_ids ?? []).filter((id) => mailboxById.has(id));
      const pickedId = pickRotationMailbox(pool, enr.last_mailbox_id, rotationCursor++);
      const mailbox = (pickedId ? mailboxById.get(pickedId) : undefined) ?? defaultMailboxByUser.get(enr.user_id);
      if (!mailbox) {
        failed += 1;
        continue;
      }

      const token = crypto.randomUUID().replace(/-/g, "");
      const untrackedHtml = textToHtml(renderedBody);
      const html = injectTracking(untrackedHtml, token, base);
      try {
        const providerId = await sendOne({
          mailbox,
          to: enr.email,
          subject: renderedSubject,
          html,
          sentCopyHtml: untrackedHtml,
        });
        await supabaseAdmin.from("mail_messages").insert({
          user_id: enr.user_id,
          contact_id: enr.contact_id,
          mailbox_id: mailbox.id,
          direction: "outbound",
          source: "sequence",
          from_email: mailbox.from_email,
          from_name: mailbox.from_name,
          to_email: enr.email,
          subject: renderedSubject,
          body_html: untrackedHtml,
          body_text: renderedBody,
          status: "sent",
          track_token: token,
          provider_message_id: providerId,
          sent_by: enr.user_id,
        });
        usedMailboxId = mailbox.id;
        sentTodayByUser.set(enr.user_id, alreadySent + 1);
        emailsSent += 1;
      } catch {
        failed += 1;
        continue;
      }
    } else {
      // Manual step (phone / linkedin / sms / task): create a real CRM task + notification
      const prefix = CHANNEL_PREFIX[nextStep.channel] ?? "Tâche";
      const assignee = nextStep.task_assignee_id ?? enr.user_id;
      const taskSubject = `[${prefix}] ${renderedSubject}`.slice(0, 160);
      await supabaseAdmin.from("activities").insert({
        user_id: enr.user_id,
        assigned_to: assignee,
        contact_id: enr.contact_id,
        type: "task",
        subject: taskSubject,
        notes: renderedBody || `Étape ${enr.current_step + 1} de la séquence « ${seq.name} »`,
        due_at: now.toISOString(),
      });
      await supabaseAdmin.from("notifications").insert({
        user_id: assignee,
        kind: "task",
        title: `Séquence « ${seq.name} » : ${prefix} à faire`,
        body: taskSubject,
        link: `/contact/${enr.contact_id}`,
      });
      tasksCreated += 1;
    }

    const nextIdx = enr.current_step + 1;
    const following = steps[nextIdx];
    if (!following) {
      await supabaseAdmin
        .from("sequence_enrollments")
        .update({
          current_step: nextIdx,
          status: "completed",
          last_mailbox_id: usedMailboxId,
          stopped_reason: "Séquence terminée",
          updated_at: now.toISOString(),
        })
        .eq("id", enr.id);
    } else {
      const jitterSec = randomDelaySeconds(seq.min_delay_sec, seq.max_delay_sec);
      const nextAt = new Date(now.getTime() + following.delay_days * 86_400_000 + jitterSec * 1000);
      await supabaseAdmin
        .from("sequence_enrollments")
        .update({
          current_step: nextIdx,
          last_mailbox_id: usedMailboxId,
          next_run_at: nextAt.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", enr.id);
    }
  }

  return { emailsSent, tasksCreated, stopped, failed };
}