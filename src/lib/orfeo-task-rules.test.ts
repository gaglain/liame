import { expect, test } from "bun:test";
import { matchesOrfeoTaskSearch, normalizeOrfeoTaskTargetType, resolveOrfeoTaskTarget } from "./orfeo-task-rules";

test("rattache par défaut à la structure quand elle existe", () => {
  expect(resolveOrfeoTaskTarget({ person: "101", structure: "202" })).toEqual({
    content_type: "structure",
    object_id: 202,
  });
});

test("permet de choisir explicitement le contact plutôt que la structure", () => {
  expect(resolveOrfeoTaskTarget({ person: "101", structure: "202" }, "contact")).toEqual({
    content_type: "contact",
    object_id: 101,
  });
});

test("se replie sur le contact si aucune structure n'est liée", () => {
  expect(resolveOrfeoTaskTarget({ person: "101", structure: "" })).toEqual({
    content_type: "contact",
    object_id: 101,
  });
});

test("refuse un choix structure quand aucune structure n'est liée", () => {
  let message = "";
  try {
    resolveOrfeoTaskTarget({ person: "101", structure: "" }, "structure");
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  expect(message).toBe("Ce contact n'est pas relié à une structure Orfeo");
});

test("reconnaît les types structure et contact d'Orfeo", () => {
  expect(normalizeOrfeoTaskTargetType("structure")).toBe("structure");
  expect(normalizeOrfeoTaskTargetType("contact")).toBe("contact");
  expect(normalizeOrfeoTaskTargetType("entity")).toBe("contact");
  expect(normalizeOrfeoTaskTargetType("project")).toBe("other");
});

test("filtre les tâches Orfeo sans tenir compte des accents ni de l'ordre des mots", () => {
  const task = { title: "Relancer programmation été", entityName: "Festival au Village", assigned: "Laurent" };
  expect(matchesOrfeoTaskSearch(task, "village ete")).toBe(true);
  expect(matchesOrfeoTaskSearch(task, "laurent festival")).toBe(true);
  expect(matchesOrfeoTaskSearch(task, "besancon")).toBe(false);
});