import { expect, test } from "bun:test";
import { renderTemplate, keyFromLabel } from "./forms-shared";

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
