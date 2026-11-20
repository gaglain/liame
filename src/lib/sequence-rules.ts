/**
 * Pure business rules for Lemlist/Lemwarm-style sequences and warm-up:
 * - Progressive daily ramp-up
 * - Multi-mailbox rotation
 * - Randomised inter-send delay
 * - Auto-stop on reply / click / bounce / unsubscribe
 */

export function dailyAllowanceForDay(params: {
  dailyLimit: number;
  rampUpEnabled: boolean;
  rampUpStart: number;
  rampUpIncrement: number;
  startedAt?: string | Date | null;
  now?: Date;
}): number {
  const limit = Math.max(1, Math.floor(params.dailyLimit));
  if (!params.rampUpEnabled) return limit;
  const start = Math.max(1, Math.floor(params.rampUpStart));
  const inc = Math.max(0, Math.floor(params.rampUpIncrement));
  const now = params.now ?? new Date();
  const started = params.startedAt ? new Date(params.startedAt) : now;
  const daysElapsed = Math.max(0, Math.floor((now.getTime() - started.getTime()) / 86_400_000));
  return Math.min(limit, start + daysElapsed * inc);
}

/** Pick the next mailbox id in rotation, avoiding the last used mailbox when multiple exist. */
export function pickRotationMailbox(
  mailboxIds: string[],
  lastMailboxId: string | null | undefined,
  index: number,
): string | null {
  if (mailboxIds.length === 0) return null;
  if (mailboxIds.length === 1) return mailboxIds[0] ?? null;
  const candidate = mailboxIds[Math.abs(index) % mailboxIds.length] ?? mailboxIds[0]!;
  if (lastMailboxId && candidate === lastMailboxId) {
    const nextIdx = (Math.abs(index) + 1) % mailboxIds.length;
    return mailboxIds[nextIdx] ?? candidate;
  }
  return candidate;
}

/** Return a randomised delay in seconds between minSec and maxSec (inclusive). */
export function randomDelaySeconds(
  minSec: number,
  maxSec: number,
  rng: () => number = Math.random,
): number {
  const low = Math.max(0, Math.floor(Math.min(minSec, maxSec)));
  const high = Math.max(low, Math.floor(Math.max(minSec, maxSec)));
  if (high === low) return low;
  return low + Math.floor(rng() * (high - low + 1));
}

export type StopDecision =
  | { stop: false }
  | { stop: true; status: "replied" | "bounced" | "unsubscribed" | "completed"; reason: string };

export function shouldStopEnrollment(params: {
  stopOnReply: boolean;
  stopOnClick: boolean;
  hasReplied: boolean;
  hasClicked: boolean;
  isBounced: boolean;
  isUnsubscribed: boolean;
}): StopDecision {
  if (params.isBounced) {
    return { stop: true, status: "bounced", reason: "Adresse rejetée (bounce)" };
  }
  if (params.isUnsubscribed) {
    return { stop: true, status: "unsubscribed", reason: "Contact désinscrit" };
  }
  if (params.stopOnReply && params.hasReplied) {
    return { stop: true, status: "replied", reason: "Réponse reçue" };
  }
  if (params.stopOnClick && params.hasClicked) {
    return { stop: true, status: "completed", reason: "Lien cliqué" };
  }
  return { stop: false };
}