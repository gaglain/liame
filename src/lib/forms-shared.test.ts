import { expect, test } from "bun:test";
import { renderTemplate, keyFromLabel, duplicateTitle } from "./forms-shared";

test("replaces custom field placeholders with answers", () => {
  expect(renderTemplate("Bonjour {{prenom}}, merci pour {{spectacle}}", { prenom: "Léa", spectacle: "Hamlet" }, false)).toBe("Bonjour Léa, merci pour Hamlet");
});

test("uses fallback when the answer is empty", () => {
  expect(renderTemplate("Bonjour {{prenom|à vous}}", { prenom: "" }, false)).toBe("Bonjour à vous");
});

test("escapes answers inside html emails", () => {
  expect(renderTemplate("<p>{{nom}}</p>", { nom: "<b>x</b>" }, true)).toBe("<p>&lt;b&gt;x&lt;/b&gt;</p>");
});

test("builds field keys from labels", () => {
  expect(keyFromLabel("Prénom du contact")).toBe("prenom_du_contact");
});

import { parseRecipients as pr } from "./forms-shared";
test("parseRecipients splits, dedupes and drops invalid", () => {
  expect(pr("a@x.fr, B@x.fr;\nb@x.fr  nope")).toEqual(["a@x.fr", "b@x.fr"]);
});

import { formatDateAnswer } from "./forms-shared";
test("formatDateAnswer renders ISO dates in the chosen format", () => {
  expect(formatDateAnswer("2026-12-31")).toBe("31/12/2026");
  expect(formatDateAnswer("2026-12-31", "dd/mm/yy")).toBe("31/12/26");
  expect(formatDateAnswer("2026-12-31", "mm/dd/yyyy")).toBe("12/31/2026");
  expect(formatDateAnswer("2026-12-31", "yyyy-mm-dd")).toBe("2026-12-31");
  expect(formatDateAnswer("pas une date", "dd/mm/yyyy")).toBe("pas une date");
  expect(formatDateAnswer("", "dd/mm/yyyy")).toBe("");
});

test("un formulaire dupliqué reprend le titre suivi de « (copie) », sans dépasser 200 caractères", () => {
  expect(duplicateTitle("Inscription festival")).toBe("Inscription festival (copie)");
  expect(duplicateTitle("x".repeat(200)).length).toBe(200);
});
