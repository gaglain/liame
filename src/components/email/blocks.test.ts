import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cloneBlock, newBlock, blocksToText } from "./blocks";
describe("structured email designs", () => {
  test("saved sections can be cloned without sharing child IDs or content", () => {
    const original = newBlock("section", "fr");
    const clone = cloneBlock(original);
    assert.notEqual(clone.id, original.id);
    const source = original.children?.[0]?.[0];
    const child = clone.children?.[0]?.[0];
    assert.notEqual(child?.id, source?.id);
    if (!child || !source) throw new Error("Missing text in section");
    child.text = "Une autre campagne";
    assert.equal(source.text, "Écrivez votre message…");
  });
  test("plain text includes every column and excludes document settings", () => {
    const section = newBlock("section", "fr");
    section.children = [[{ id: "a", type: "text", text: "Colonne A" }], [{ id: "b", type: "text", text: "Colonne B" }]];
    assert.equal(blocksToText([newBlock("settings", "fr"), section]), "Colonne A\n\nColonne B");
  });
  test("design JSON preserves nested product details and email settings", () => {
    const section = newBlock("section", "fr");
    section.children = [[{ id: "p", type: "product", text: "Spectacle", price: "Sur demande" }]];
    const settings = { ...newBlock("settings", "fr"), width: 640, padding: 16 };
    const restored = JSON.parse(JSON.stringify([settings, section]));
    assert.equal(restored[0].width, 640);
    assert.equal(restored[1].children[0][0].price, "Sur demande");
  });
});
