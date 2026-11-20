import { expect, test } from "bun:test";
import {
  EMPTY_CONTACT_FILTERS,
  matchesContactFilters,
  type FilterableContact,
  type OrfeoStructureMeta,
} from "./contact-filters";

const sampleContact: FilterableContact = {
  id: "c1",
  email: "prog@festival-ete.fr",
  status: "valid",
  first_name: "Claire",
  last_name: "Martin",
  phone: "02 98 00 00 00",
  tags: ["Festival d'Été", "JEUNE_PUBLIC_OK"],
  custom_fields: {
    orfeo_structure_id: "1234",
    structure: "Festival d'Été",
    code_postal: "29000",
    ville: "Quimper",
    departement: "Finistère",
    region: "Bretagne",
    pays: "France",
    fonction: "Programmatrice",
  },
};

const sampleStructure: OrfeoStructureMeta = {
  zipcode: "29000",
  city: "Quimper",
  notes: "Festival arts de la rue et musique en août",
  name: "Festival d'Été",
  periods: [7, 8],
  category: "ASSO_FESTIVAL",
  tags: ["FESTIVAL", "JEUNE_PUBLIC_OK"],
};

test("matches postal code prefix (code postal démarrant par)", () => {
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, postalStartsWith: "29, 35" }, sampleStructure),
  ).toBe(true);
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, postalStartsWith: "75, 69" }, sampleStructure),
  ).toBe(false);
});

test("matches exact postal code", () => {
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, postalExact: "29000" }, sampleStructure),
  ).toBe(true);
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, postalExact: "29100" }, sampleStructure),
  ).toBe(false);
});

test("matches Orfeo periods (months 1-12)", () => {
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, periods: [8] }, sampleStructure),
  ).toBe(true);
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, periods: [1, 2] }, sampleStructure),
  ).toBe(false);
});

test("matches keywords across structure notes and contact fields ignoring accents", () => {
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, keywords: "arts aout quimper" }, sampleStructure),
  ).toBe(true);
  expect(
    matchesContactFilters(sampleContact, { ...EMPTY_CONTACT_FILTERS, keywords: "jazz marseille" }, sampleStructure),
  ).toBe(false);
});

test("matches category/tag and email status filters", () => {
  expect(
    matchesContactFilters(
      sampleContact,
      { ...EMPTY_CONTACT_FILTERS, categoryOrTag: "jeune_public_ok", emailStatus: "valid" },
      sampleStructure,
    ),
  ).toBe(true);
  expect(
    matchesContactFilters(
      sampleContact,
      { ...EMPTY_CONTACT_FILTERS, category: "ASSO_FESTIVAL", tag: "FESTIVAL" },
      sampleStructure,
    ),
  ).toBe(true);
  expect(
    matchesContactFilters(
      sampleContact,
      { ...EMPTY_CONTACT_FILTERS, category: "SMAC" },
      sampleStructure,
    ),
  ).toBe(false);
  expect(
    matchesContactFilters(
      { ...sampleContact, status: "invalid" },
      { ...EMPTY_CONTACT_FILTERS, emailStatus: "not_invalid" },
      sampleStructure,
    ),
  ).toBe(false);
});