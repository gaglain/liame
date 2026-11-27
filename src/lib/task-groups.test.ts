import { expect, test } from "bun:test";
import { classifyTaskDueDate, formatTaskDueLabel, resolveBatchRecipients, type UnifiedTask } from "./task-groups";

// Friday Nov 27, 2026
const now = new Date(2026, 10, 27, 15, 0, 0);

test("classifies overdue, today, this week (up to Sunday), later, and missing due dates", () => {
  expect(classifyTaskDueDate("2026-11-24", now)).toBe("overdue");
  expect(classifyTaskDueDate("2026-11-27", now)).toBe("today");
  expect(classifyTaskDueDate("2026-11-28", now)).toBe("week");
  expect(classifyTaskDueDate("2026-11-29", now)).toBe("week");
  expect(classifyTaskDueDate("2026-12-01", now)).toBe("later");
  expect(classifyTaskDueDate(null, now)).toBe("none");
});

test("formats overdue dates relatively in French", () => {
  expect(formatTaskDueLabel("2026-11-24", true, now)).toBe("Il y a 3 jours");
  expect(formatTaskDueLabel("2026-11-13", true, now)).toBe("Il y a 2 semaines");
  expect(formatTaskDueLabel("2026-11-27", true, now)).toBe("Aujourd'hui");
});

test("deduplicates batch email recipients while separating tasks without email", () => {
  const base: Omit<UnifiedTask, "key" | "id" | "contactEmail" | "contactId" | "structureName" | "contactName"> = {
    source: "orfeo",
    title: "Relance",
    done: false,
    dueDate: "2026-11-24",
    assignedName: "Laurent",
    createdBy: "Laurent",
    canDelete: true,
  };
  const tasks: UnifiedTask[] = [
    { ...base, key: "orfeo:1", id: "1", contactEmail: "Alice@Example.com", contactId: "c1", structureName: "Art Rock", contactName: "Alice" },
    { ...base, key: "orfeo:2", id: "2", contactEmail: "alice@example.com", contactId: "c1", structureName: "Art Rock", contactName: "Alice" },
    { ...base, key: "orfeo:3", id: "3", contactEmail: "thomas@example.com", contactId: "c2", structureName: "Garonna", contactName: "Thomas" },
    { ...base, key: "orfeo:4", id: "4", contactEmail: null, contactId: null, structureName: "Sans mail", contactName: null },
  ];
  const res = resolveBatchRecipients(tasks);
  expect(res.recipients.length).toBe(2);
  expect(res.recipients[0]?.email).toBe("alice@example.com");
  expect(res.recipients[0]?.taskKeys).toEqual(["orfeo:1", "orfeo:2"]);
  expect(res.recipients[1]?.email).toBe("thomas@example.com");
  expect(res.recipients[1]?.taskKeys).toEqual(["orfeo:3"]);
  expect(res.missingEmailTasks.map((t) => t.id)).toEqual(["4"]);
});