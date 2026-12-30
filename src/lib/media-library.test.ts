import { expect, test } from "bun:test";
import { ALL_MEDIA, UNFILED_MEDIA, filterMediaByFolder } from "./media-library";

const items = [
  { id: "a", folder_id: null },
  { id: "b", folder_id: "folder-1" },
  { id: "c", folder_id: "folder-2" },
];

test("tous les médias restent visibles sans filtre de dossier", () => {
  expect(filterMediaByFolder(items, ALL_MEDIA).map((item) => item.id)).toEqual(["a", "b", "c"]);
});

test("un dossier ne montre que ses médias et les médias sans dossier restent retrouvables", () => {
  expect(filterMediaByFolder(items, "folder-1").map((item) => item.id)).toEqual(["b"]);
  expect(filterMediaByFolder(items, UNFILED_MEDIA).map((item) => item.id)).toEqual(["a"]);
});
