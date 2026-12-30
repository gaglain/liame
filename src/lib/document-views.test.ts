import { expect, test } from "bun:test";
import { formatDuration, mergePageSeconds, pagesRead, shareTokenFromPath, totalSeconds, withDocumentReader } from "./document-views";

const share = "0123456789abcdef0123456789abcdef";
const reader = "abcdefabcdefabcdefabcdefabcdefab";
const hosts = ["liame.gaglain.fr"];

test("un lien vers un PDF suivi reçoit l'identifiant du destinataire", () => {
  const out = withDocumentReader(new URL(`https://liame.gaglain.fr/d/${share}`), reader, hosts);
  expect(out.toString()).toBe(`https://liame.gaglain.fr/d/${share}?r=${reader}`);
});

test("l'identifiant du destinataire n'est jamais envoyé à un autre site ni à une autre page", () => {
  const other = new URL(`https://exemple.fr/d/${share}`);
  expect(withDocumentReader(other, reader, hosts).toString()).toBe(other.toString());
  const page = new URL("https://liame.gaglain.fr/campaigns");
  expect(withDocumentReader(page, reader, hosts).toString()).toBe(page.toString());
  const doc = new URL(`https://liame.gaglain.fr/d/${share}`);
  expect(withDocumentReader(doc, "pas-un-jeton", hosts).toString()).toBe(doc.toString());
});

test("seules les adresses de lecteur PDF sont reconnues", () => {
  expect(shareTokenFromPath(`/d/${share}`)).toBe(share);
  expect(shareTokenFromPath("/d/court")).toBeNull();
  expect(shareTokenFromPath(`/x/${share}`)).toBeNull();
});

test("le temps par page ne recule jamais et ignore les pages hors document", () => {
  const merged = mergePageSeconds({ "1": 30, "2": 5 }, { "1": 12, "2": 40, "9": 100, "0": 7, x: 3, "3": -4 }, 3);
  expect(merged).toEqual({ "1": 30, "2": 40 });
  expect(totalSeconds(merged)).toBe(70);
});

test("une page n'est lue qu'à partir de 2 secondes", () => {
  expect(pagesRead({ "3": 10, "1": 2, "2": 1 })).toEqual([1, 3]);
});

test("les durées s'affichent en secondes, minutes puis heures", () => {
  expect(formatDuration(45)).toBe("45 s");
  expect(formatDuration(125)).toBe("2 min 5 s");
  expect(formatDuration(3720)).toBe("1 h 2 min");
});
