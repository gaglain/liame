import { expect, test } from "bun:test";
import { buildOrfeoEmailNote, resolveOrfeoEmailTarget, shouldSyncEmailToOrfeo } from "./orfeo-mail-sync";

test("seuls les emails composés dans Liame et envoyés par Gmail sont remontés automatiquement", () => {
  expect(shouldSyncEmailToOrfeo("gmail", "app")).toBe(true);
  expect(shouldSyncEmailToOrfeo("gmail", "gmail")).toBe(false);
  expect(shouldSyncEmailToOrfeo("resend", "app")).toBe(false);
});

test("la note Orfeo conserve l'objet, les destinataires, la référence Gmail et le texte", () => {
  const note = buildOrfeoEmailNote({
    author: "Laurent Guillet",
    subject: "Programmation 2027",
    from: "laurent@example.fr",
    to: "contact@example.fr",
    cc: "equipe@example.fr",
    providerMessageId: "gmail:abc123",
    bodyHtml: "<p>Bonjour<br>Voici nos spectacles.</p>",
  });
  expect(note.includes("[Laurent Guillet] Email envoyé depuis Liame")).toBe(true);
  expect(note.includes("Objet : Programmation 2027")).toBe(true);
  expect(note.includes("À : contact@example.fr")).toBe(true);
  expect(note.includes("Cc : equipe@example.fr")).toBe(true);
  expect(note.includes("Référence Gmail : gmail:abc123")).toBe(true);
  expect(note.includes("Bonjour\nVoici nos spectacles.")).toBe(true);
});

test("une note d'email cible la structure en priorité pour être visible sur sa fiche Orfeo", () => {
  expect(resolveOrfeoEmailTarget({ person: "17662769", structure: "17464066" })).toEqual({
    contentType: "structure",
    objectId: 17464066,
  });
  expect(resolveOrfeoEmailTarget({ person: "17662769", structure: "" })).toEqual({
    contentType: "contact",
    objectId: 17662769,
  });
  expect(resolveOrfeoEmailTarget({})).toBe(null);
});
