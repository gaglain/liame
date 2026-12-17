import { expect, test } from "bun:test";
import { buildTaskFicheResolver, matchOrfeoUser, matchesOrfeoTaskSearch, normalizeOrfeoTaskTargetType, resolveOrfeoPatchContentType, resolveOrfeoTaskTarget } from "./orfeo-task-rules";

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

test("restaure content_type structure/contact lors d'un PATCH sur une tâche Orfeo", () => {
  expect(resolveOrfeoPatchContentType("entity", "structure")).toBe("structure");
  expect(resolveOrfeoPatchContentType("entity", "contact")).toBe("contact");
  expect(resolveOrfeoPatchContentType(null, "structure")).toBe("structure");
  expect(resolveOrfeoPatchContentType("structure", "contact")).toBe("structure");
  expect(resolveOrfeoPatchContentType("project", null)).toBe("project");
});

test("filtre les tâches Orfeo sans tenir compte des accents ni de l'ordre des mots", () => {
  const task = { title: "Relancer programmation été", entityName: "Festival au Village", assigned: "Laurent" };
  expect(matchesOrfeoTaskSearch(task, "village ete")).toBe(true);
  expect(matchesOrfeoTaskSearch(task, "laurent festival")).toBe(true);
  expect(matchesOrfeoTaskSearch(task, "besancon")).toBe(false);
});

test("associe Laurent Guillet (ou laurent@...) au compte Orfeo Laurent et jamais à Guillaume", () => {
  const users = [
    { pk: "15957", name: "Guillaume Trombetta" },
    { pk: "25294", name: "Laurent" },
    { pk: "15976", name: "Yannick Polge" },
  ];
  expect(matchOrfeoUser({ fullName: "Laurent Guillet", emails: ["gaglain.inc@gmail.com"] }, users)).toEqual({
    pk: "25294",
    name: "Laurent",
  });
  expect(matchOrfeoUser({ fullName: null, emails: ["laurent@lamecanique-collectif.fr"] }, users)).toEqual({
    pk: "25294",
    name: "Laurent",
  });
});

test("ne renvoie aucun compte Orfeo en cas d'ambiguïté de prénom", () => {
  const users = [
    { pk: "1", name: "Laurent A" },
    { pk: "2", name: "Laurent B" },
  ];
  expect(matchOrfeoUser({ fullName: "Laurent Guillet", emails: ["laurent@test.fr"] }, users)).toBe(null);
});

const ficheContacts = [
  { id: "direct", orfeoStructureId: "100", orfeoPersonId: "200", orfeoId: "" },
  { id: "legacy", orfeoStructureId: "", orfeoPersonId: "", orfeoId: "300" },
  { id: "person-only", orfeoStructureId: "", orfeoPersonId: "410", orfeoId: "" },
];
const resolveFiche = buildTaskFicheResolver(ficheContacts, [{ person: "410", structure: "400" }, { person: "500", structure: "100" }]);

test("ouvre la fiche directement liée à la structure ou au contact", () => {
  expect(resolveFiche("structure", "100")?.id).toBe("direct");
  expect(resolveFiche("contact", "200")?.id).toBe("direct");
});

test("retrouve la fiche par l'ancien identifiant Orfeo", () => {
  expect(resolveFiche("structure", "300")?.id).toBe("legacy");
});

test("atteint une structure par l'un de ses contacts, et un contact par sa structure", () => {
  expect(resolveFiche("structure", "400")?.id).toBe("person-only");
  expect(resolveFiche("contact", "500")?.id).toBe("direct");
});

test("ne renvoie aucune fiche quand rien n'est lié dans Liame", () => {
  expect(resolveFiche("structure", "999")).toBe(null);
});
