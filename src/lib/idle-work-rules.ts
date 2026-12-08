/** Shared no-work guards for scheduled email, sequence and warm-up runners. */
export function hasPendingEmailWork(dueRecipients: number): boolean {
  return dueRecipients > 0;
}

export function hasRunnableSequenceWork(activeSequences: number, dueEnrollments: number): boolean {
  return activeSequences > 0 && dueEnrollments > 0;
}

export function hasEnabledWarmupWork(enabledPlans: number): boolean {
  return enabledPlans > 0;
}
