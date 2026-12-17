export type TaskBucket = "overdue" | "today" | "week" | "later" | "none";

export type UnifiedTask = {
  key: string;
  source: "liame" | "orfeo";
  id: string;
  title: string;
  notes?: string | null;
  done: boolean;
  dueDate: string | null;
  assignedName: string | null;
  assignedId?: string | null;
  createdBy: string | null;
  canReassign?: boolean;
  canDelete: boolean;
  targetType?: "structure" | "contact";
  /** Orfeo object the task is attached to, used to open its Orfeo fiche when no Liame contact exists. */
  orfeoObjectId?: string;
  structureName: string | null;
  contactName: string | null;
  contactId: string | null;
  contactEmail: string | null;
};

/** Parse YYYY-MM-DD or ISO date string into a local calendar day midnight timestamp. */
function toDayStart(value: string | Date): number | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    return new Date(y, m, d).getTime();
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Classify a task due date into Orfeo-like buckets:
 * - overdue: before today
 * - today: today
 * - week: strictly after today up to Sunday of the current ISO week
 * - later: after this Sunday
 * - none: missing or invalid due date
 */
export function classifyTaskDueDate(dueDate: string | null | undefined, now: Date = new Date()): TaskBucket {
  if (!dueDate) return "none";
  const target = toDayStart(dueDate);
  const today = toDayStart(now);
  if (target === null || today === null) return "none";
  if (target < today) return "overdue";
  if (target === today) return "today";
  // ISO week runs Monday (1) to Sunday (0 -> 7)
  const dow = now.getDay() === 0 ? 7 : now.getDay();
  const endOfWeek = today + (7 - dow) * DAY_MS;
  if (target <= endOfWeek) return "week";
  return "later";
}

/** Format a task due date like Orfeo: relative in the past, readable weekday+date in the future. */
export function formatTaskDueLabel(dueDate: string | null | undefined, fr: boolean, now: Date = new Date()): string {
  if (!dueDate) return "—";
  const target = toDayStart(dueDate);
  const today = toDayStart(now);
  if (target === null || today === null) return "—";
  const diffDays = Math.round((target - today) / DAY_MS);
  if (diffDays === 0) return fr ? "Aujourd'hui" : "Today";
  if (diffDays === -1) return fr ? "Hier" : "Yesterday";
  if (diffDays < -1) {
    const abs = Math.abs(diffDays);
    if (abs < 7) return fr ? `Il y a ${abs} jours` : `${abs} days ago`;
    if (abs < 30) {
      const w = Math.floor(abs / 7);
      return fr ? `Il y a ${w} semaine${w > 1 ? "s" : ""}` : `${w} week${w > 1 ? "s" : ""} ago`;
    }
    if (abs < 365) {
      const m = Math.floor(abs / 30);
      return fr ? `Il y a ${m} mois` : `${m} month${m > 1 ? "s" : ""} ago`;
    }
    const y = Math.floor(abs / 365);
    return fr ? `Il y a ${y} an${y > 1 ? "s" : ""}` : `${y} year${y > 1 ? "s" : ""} ago`;
  }
  if (diffDays === 1) return fr ? "Demain" : "Tomorrow";
  const d = new Date(target);
  return new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(d);
}

export type BatchRecipient = {
  email: string;
  contactId: string | null;
  label: string;
  taskKeys: string[];
};

/**
 * Resolve unique individual email recipients from selected tasks.
 * Each unique email receives one separate email; tasks without a contact email are reported separately.
 */
export function resolveBatchRecipients(tasks: UnifiedTask[]): {
  recipients: BatchRecipient[];
  missingEmailTasks: UnifiedTask[];
} {
  const byEmail = new Map<string, BatchRecipient>();
  const missingEmailTasks: UnifiedTask[] = [];
  for (const t of tasks) {
    const email = (t.contactEmail ?? "").trim().toLowerCase();
    if (!email) {
      missingEmailTasks.push(t);
      continue;
    }
    const existing = byEmail.get(email);
    if (existing) {
      existing.taskKeys.push(t.key);
      if (!existing.contactId && t.contactId) existing.contactId = t.contactId;
    } else {
      const label = [t.structureName, t.contactName].filter(Boolean).join(" › ") || email;
      byEmail.set(email, { email, contactId: t.contactId, label, taskKeys: [t.key] });
    }
  }
  return { recipients: [...byEmail.values()], missingEmailTasks };
}

export type TaskReference = Pick<UnifiedTask, "source" | "id">;

/** Return only tasks actually completed by a batch send, ready for the follow-up edit dialog. */
export function completedTasksForBatchEdit(tasks: UnifiedTask[], completedRefs: TaskReference[]): UnifiedTask[] {
  const completedKeys = new Set(completedRefs.map((ref) => `${ref.source}:${ref.id}`));
  return tasks
    .filter((task) => completedKeys.has(`${task.source}:${task.id}`))
    .map((task) => ({ ...task, done: true }));
}

export type BatchTaskEditInput = {
  title: string;
  dateMode: "keep" | "set" | "clear";
  dueDate: string;
};

/** Apply only requested batch changes; completion and all other task fields stay untouched. */
export function applyBatchTaskEdit(task: UnifiedTask, input: BatchTaskEditInput): UnifiedTask {
  return {
    ...task,
    title: input.title.trim() || task.title,
    dueDate: input.dateMode === "keep" ? task.dueDate : input.dateMode === "clear" ? null : input.dueDate,
  };
}

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}
