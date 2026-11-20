import { expect, test } from "bun:test";
import { renderPersonalizedText, resolveSpintax } from "./personalize";

test("resolves spintax deterministically with custom rng", () => {
  expect(resolveSpintax("{Bonjour|Salut|Hello} le monde", () => 0)).toBe("Bonjour le monde");
  expect(resolveSpintax("{Bonjour|Salut|Hello} le monde", () => 0.5)).toBe("Salut le monde");
  expect(resolveSpintax("{Bonjour|Salut|Hello} le monde", () => 0.99)).toBe("Hello le monde");
});

test("resolves nested spintax without breaking {{variables}}", () => {
  const out = renderPersonalizedText(
    "{Bonjour|Salut} {{prenom|Madame, Monsieur}}, {j'espère {que vous allez bien|que tout va bien}|ravi de vous écrire}.",
    { first_name: "Claire" },
    { rng: () => 0 },
  );
  expect(out).toBe("Bonjour Claire, j'espère que vous allez bien.");
});

test("uses fallback text when a variable is missing or empty", () => {
  const out = renderPersonalizedText(
    "Bonjour {{prenom|cher programmateur}}, pour {{structure|votre lieu}}",
    { first_name: "", structure: null },
  );
  expect(out).toBe("Bonjour cher programmateur, pour votre lieu");
});

test("escapes HTML when requested", () => {
  const out = renderPersonalizedText(
    "<p>Bonjour {{prenom|ami}}</p>",
    { first_name: "<script>" },
    { escapeHtml: true },
  );
  expect(out).toBe("<p>Bonjour &lt;script&gt;</p>");
});