import { expect, test } from "bun:test";
import { orfeoNotePath } from "./orfeo-note-rules";

  test("la suppression cible uniquement la note sélectionnée", () => {
    expect(orfeoNotePath("6249625")).toBe("/api/note/6249625/");
  });
  test("refuse un chemin qui sortirait de la rubrique notes", () => {
    let rejected = false;
    try { orfeoNotePath("../task/12"); } catch (error) {
      rejected = error instanceof Error && error.message === "Identifiant de note invalide";
    }
    expect(rejected).toBe(true);
  });