import { expect, test } from "bun:test";
import { fieldSchema, encodeDatePoll, parseDatePoll, formatSlot, formatTimecode, parseTimedComments, encodeTimedComment, respondentName } from "./forms-shared";
import { summarizeResponses } from "./forms-summary";

const f = (o: Record<string, unknown>) => fieldSchema.parse({ id: String(o["key"]), label: String(o["key"]), ...o });
/** Compare only the listed top-level properties of a summary. */
const match = (actual: unknown, expected: Record<string, unknown>) =>
  expect(Object.fromEntries(Object.keys(expected).map((k) => [k, (actual as Record<string, unknown>)[k]]))).toEqual(expected);
const prenom = f({ key: "prenom", type: "text", crmField: "first_name" });

test("survey summary counts each choice and its share of respondents", () => {
  const q = f({ key: "avis", type: "radio", options: ["Oui", "Non"] });
  const [s] = summarizeResponses([q], [{ avis: "Oui" }, { avis: "Oui" }, { avis: "Non" }, { avis: "" }]);
  match(s, { kind: "choice", answered: 3, options: [{ label: "Oui", count: 2, pct: 67 }, { label: "Non", count: 1, pct: 33 }] });
});

test("survey summary counts every ticked box of a multiple-choice answer", () => {
  const q = f({ key: "jours", type: "checkbox", options: ["Lundi", "Mardi"] });
  const [s] = summarizeResponses([q], [{ jours: "Lundi, Mardi" }, { jours: "Mardi" }]);
  match(s, { options: [{ label: "Lundi", count: 1, pct: 50 }, { label: "Mardi", count: 2, pct: 100 }] });
});

test("survey summary averages number answers", () => {
  const [s] = summarizeResponses([f({ key: "note", type: "number" })], [{ note: "4" }, { note: "5" }, { note: "" }]);
  match(s, { kind: "number", answered: 2, avg: 4.5, min: 4, max: 5 });
});

test("date poll votes round-trip and the best date is the one with most yes", () => {
  const q = f({ key: "dates", type: "datepoll", options: ["2027-01-12T14:00", "2027-01-13"] });
  const a = encodeDatePoll({ "2027-01-12T14:00": "yes", "2027-01-13": "maybe" }).join(", ");
  expect(parseDatePoll(a)).toEqual({ "2027-01-12T14:00": "yes", "2027-01-13": "maybe" });
  const b = encodeDatePoll({ "2027-01-12T14:00": "no", "2027-01-13": "yes" }).join(", ");
  const c = encodeDatePoll({ "2027-01-13": "yes" }).join(", ");
  const [, s] = summarizeResponses([prenom, q], [{ prenom: "Léa", dates: a }, { prenom: "Tom", dates: b }, { prenom: "Zoé", dates: c }]);
  match(s, { kind: "datepoll", answered: 3, best: ["2027-01-13"], slots: [{ slot: "2027-01-12T14:00", yes: 1, maybe: 0, no: 1 }, { slot: "2027-01-13", yes: 2, maybe: 1, no: 0 }] });
  expect(formatSlot("2027-01-12T14:00")).toBe("12/01/2027 14:00");
});

test("date poll ignores dates and votes that are not valid", () => {
  expect(parseDatePoll("2027-01-12=yes, nope=yes, 2027-01-13=peut-etre")).toEqual({ "2027-01-12": "yes" });
});

test("timed comments keep their timecode and are gathered in playback order", () => {
  expect(formatTimecode(83)).toBe("1:23");
  expect(formatTimecode(3723)).toBe("1:02:03");
  const mine = [encodeTimedComment({ seconds: 83, text: "Belle\ntransition" }), encodeTimedComment({ seconds: 5, text: "Intro" })].join("\n");
  expect(parseTimedComments(mine)).toEqual([{ seconds: 5, text: "Intro" }, { seconds: 83, text: "Belle transition" }]);
  const q = f({ key: "video", type: "media" });
  const [, s] = summarizeResponses([prenom, q], [{ prenom: "Léa", video: mine }, { prenom: "", video: "[0:30] Son faible" }]);
  match(s, { kind: "media", answered: 2, comments: [{ seconds: 5, text: "Intro", name: "Léa" }, { seconds: 30, text: "Son faible", name: "Anonyme" }, { seconds: 83, text: "Belle transition", name: "Léa" }] });
});

test("respondent name uses first and last name questions", () => {
  const nom = f({ key: "nom", type: "text", crmField: "last_name" });
  expect(respondentName([prenom, nom], { prenom: "Léa", nom: "Martin" })).toBe("Léa Martin");
});
