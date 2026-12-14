import { expect, test } from "bun:test";
import { aggregateLinkClicks } from "./link-clicks";

const contacts = [{
  id: "contact-1",
  email: "alice@example.fr",
  first_name: "Alice",
  last_name: "Martin",
  tags: ["Festival"],
  custom_fields: { structure: "Un été à Reims", orfeo_structure_id: "123" },
}];

test("regroupe les clics répétés par URL et conserve une seule ligne par contact", () => {
  const result = aggregateLinkClicks([
    { url: "https://example.fr/programme", email: "ALICE@example.fr", contactId: "contact-1", clickedAt: "2026-12-14T10:00:00Z", count: 2, source: "Programmation 2027" },
    { url: "https://example.fr/programme", email: "alice@example.fr", contactId: "contact-1", clickedAt: "2026-12-13T09:00:00Z", count: 3, source: "Relance" },
  ], contacts);

  expect(result.length)["toBe"](1);
  expect(result[0]?.clicks)["toBe"](5);
  expect(result[0]?.contacts.length)["toBe"](1);
  expect(result[0]?.contacts[0])["toEqual"]({
    email: "alice@example.fr",
    contactId: "contact-1",
    name: "Alice Martin",
    structure: "Un été à Reims",
    orfeoLinked: true,
    clicks: 5,
    firstClickedAt: "2026-12-13T09:00:00Z",
    sources: ["Programmation 2027", "Relance"],
  });
});

test("sépare les contacts et les URL et ignore les compteurs vides", () => {
  const result = aggregateLinkClicks([
    { url: "https://example.fr/a", email: "alice@example.fr", clickedAt: null, count: 1, source: "Campagne" },
    { url: "https://example.fr/a", email: "bob@example.fr", clickedAt: null, count: 2, source: "Campagne" },
    { url: "https://example.fr/b", email: "alice@example.fr", clickedAt: null, count: 0, source: "Campagne" },
  ], contacts);

  expect(result.length)["toBe"](1);
  expect(result[0]?.contacts.map((contact) => contact.email))["toEqual"](["alice@example.fr", "bob@example.fr"]);
  expect(result[0]?.clicks)["toBe"](3);
  expect(result[0]?.contacts[1]?.contactId ?? null)["toBe"](null);
});
