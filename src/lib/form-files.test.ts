import { expect, test } from "bun:test";
import { parseFormFiles, validFormFilePath, formFileNames } from "./form-files";
const path = "owner/form/doc/00000000-0000-4000-8000-000000000000/rapport.txt";
test("un fichier garde son nom pour la récupération et les récapitulatifs", () => {
  const value = JSON.stringify([{ path, name: "Mon rapport.txt", size: 12 }]);
  expect(parseFormFiles(value)[0]?.path).toBe(path);
  expect(formFileNames(value)).toBe("Mon rapport.txt");
  expect(parseFormFiles("")).toEqual([]);
});
test("un fichier doit appartenir au formulaire et à la question", () => {
  expect(validFormFilePath(path, "owner", "form", "doc")).toBe(true);
  expect(validFormFilePath(path, "other", "form", "doc")).toBe(false);
  expect(validFormFilePath(path, "owner", "other", "doc")).toBe(false);
  expect(validFormFilePath(path, "owner", "form", "other")).toBe(false);
  expect(validFormFilePath(path.replace("rapport.txt", "../rapport.txt"), "owner", "form", "doc")).toBe(false);
});
test("les fichiers malformés ou vides sont refusés", () => {
  for (const value of ["not json", JSON.stringify([{ path, name: "rapport.txt", size: 0 }])]) {
    let rejected = false;
    try { parseFormFiles(value); } catch { rejected = true; }
    expect(rejected).toBe(true);
  }
});