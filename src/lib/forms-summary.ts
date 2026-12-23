import { parseDatePoll, parseTimedComments, respondentName, type FormField, type Vote } from "./forms-shared";
import { formFileNames } from "./form-files";

export type SlotTally = { slot: string; yes: number; maybe: number; no: number };
export type NamedComment = { seconds: number; text: string; name: string };
export type FieldSummary =
  | { kind: "choice"; field: FormField; answered: number; options: { label: string; count: number; pct: number }[] }
  | { kind: "number"; field: FormField; answered: number; avg: number; min: number; max: number }
  | { kind: "datepoll"; field: FormField; answered: number; slots: SlotTally[]; best: string[]; rows: { name: string; votes: Record<string, Vote> }[] }
  | { kind: "media"; field: FormField; answered: number; comments: NamedComment[] }
  | { kind: "text"; field: FormField; answered: number; samples: string[] };

type Answers = Record<string, string>;

export function tallyDatePoll(field: FormField, all: Answers[]): { slots: SlotTally[]; best: string[] } {
  const slots: SlotTally[] = field.options.filter(Boolean).map((slot) => ({ slot, yes: 0, maybe: 0, no: 0 }));
  for (const a of all) {
    const votes = parseDatePoll(a[field.key] ?? "");
    for (const s of slots) { const v = votes[s.slot]; if (v) s[v] += 1; }
  }
  const top = slots.reduce((m, s) => Math.max(m, s.yes), 0);
  const tied = slots.filter((s) => s.yes === top && top > 0);
  const topMaybe = tied.reduce((m, s) => Math.max(m, s.maybe), 0);
  return { slots, best: tied.filter((s) => s.maybe === topMaybe).map((s) => s.slot) };
}

export function collectComments(field: FormField, fields: FormField[], all: Answers[]): NamedComment[] {
  return all
    .flatMap((a) => parseTimedComments(a[field.key] ?? "").map((c) => ({ ...c, name: respondentName(fields, a) })))
    .sort((x, y) => x.seconds - y.seconds);
}

/** One summary per question, computed over every response. */
export function summarizeResponses(fields: FormField[], all: Answers[]): FieldSummary[] {
  const out: FieldSummary[] = [];
  for (const field of fields) {
    if (field.type === "heading") continue;
    if (field.type === "file") {
      const samples = all.map((a) => formFileNames(a[field.key] ?? "")).filter(Boolean);
      out.push({ kind: "text", field, answered: samples.length, samples: samples.slice(0, 20) });
      continue;
    }
    const filled = all.filter((a) => (a[field.key] ?? "").trim() !== "");
    const answered = filled.length;
    if (field.type === "select" || field.type === "radio" || field.type === "checkbox") {
      const labels = field.options.map((o) => o.trim()).filter(Boolean);
      const counts = new Map<string, number>(labels.map((l) => [l, 0]));
      let other = 0;
      for (const a of filled) {
        const raw = (a[field.key] ?? "").trim();
        const picked = field.type === "checkbox" ? raw.split(", ").map((x) => x.trim()).filter(Boolean) : [raw];
        let known = false;
        for (const p of picked) if (counts.has(p)) { counts.set(p, (counts.get(p) ?? 0) + 1); known = true; }
        if (!known) other += 1;
      }
      const options = [...counts.entries()].map(([label, count]) => ({ label, count, pct: answered ? Math.round((count / answered) * 100) : 0 }));
      if (other) options.push({ label: "Autre", count: other, pct: Math.round((other / answered) * 100) });
      out.push({ kind: "choice", field, answered, options });
    } else if (field.type === "number") {
      const nums = filled.map((a) => Number((a[field.key] ?? "").replace(",", "."))).filter((n) => Number.isFinite(n));
      const sum = nums.reduce((s, n) => s + n, 0);
      out.push({ kind: "number", field, answered: nums.length, avg: nums.length ? Math.round((sum / nums.length) * 100) / 100 : 0, min: nums.length ? Math.min(...nums) : 0, max: nums.length ? Math.max(...nums) : 0 });
    } else if (field.type === "datepoll") {
      const rows = filled.map((a) => ({ name: respondentName(fields, a), votes: parseDatePoll(a[field.key] ?? "") }));
      out.push({ kind: "datepoll", field, answered, ...tallyDatePoll(field, all), rows });
    } else if (field.type === "media") {
      out.push({ kind: "media", field, answered, comments: collectComments(field, fields, all) });
    } else {
      out.push({ kind: "text", field, answered, samples: filled.slice(0, 5).map((a) => (a[field.key] ?? "").trim()) });
    }
  }
  return out;
}
