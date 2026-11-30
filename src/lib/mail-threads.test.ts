import { expect, test } from "bun:test";
import {
  buildContactMailFilter,
  groupMessagesIntoThreads,
  normalizeSubject,
  replySubject,
  snippetFromBody,
  splitQuotedHtml,
  splitQuotedText,
  subjectThreadKey,
} from "./mail-threads";

test("strips Re/Fwd/Tr/Rép prefixes including nested ones", () => {
  expect(normalizeSubject("Re: Festival du bitume et des plumes - Besançon")).toBe(
    "Festival du bitume et des plumes - Besançon",
  );
  expect(normalizeSubject("RE : Tr: Fwd: Rép : Proposition 2027")).toBe("Proposition 2027");
  expect(normalizeSubject("Re[2]: Spectacle Cornélius")).toBe("Spectacle Cornélius");
});

test("produces identical thread keys regardless of case, accents, and reply prefixes", () => {
  const a = subjectThreadKey("Festival du bitume et des plumes - Besançon");
  const b = subjectThreadKey("Re: festival du bitume et des plumes - besancon");
  const c = subjectThreadKey("TR: RE: Festival du bitume et des plumes - Besançon");
  expect(a).toBe(b);
  expect(b).toBe(c);
  expect(subjectThreadKey("   ")).toBe("");
});

test("builds a clean Re: subject without duplicating Re:", () => {
  expect(replySubject("Re: Re: Cornélius")).toBe("Re: Cornélius");
  expect(replySubject("Cornélius")).toBe("Re: Cornélius");
});

test("groups messages with the same normalized subject chronologically and keeps empty subjects separate", () => {
  const threads = groupMessagesIntoThreads([
    { key: "1", dir: "in", kind: "mail", who: "em.perron@gmail.com", from: "em.perron@gmail.com", subject: "Festival du bitume", date: "2026-11-23T14:40:00Z" },
    { key: "2", dir: "out", kind: "mail", who: "em.perron@gmail.com", from: "laurent@lamecanique-collectif.fr", subject: "Re: Festival du bitume", date: "2026-11-23T15:00:00Z" },
    { key: "3", dir: "in", kind: "mail", who: "em.perron@gmail.com", from: "em.perron@gmail.com", subject: "RE : Festival du bitume", date: "2026-11-23T15:02:00Z" },
    { key: "4", dir: "in", kind: "mail", who: "a@test.fr", from: "a@test.fr", subject: "", date: "2026-11-23T12:00:00Z" },
    { key: "5", dir: "in", kind: "mail", who: "b@test.fr", from: "b@test.fr", subject: "", date: "2026-11-23T13:00:00Z" },
  ]);

  expect(threads.length).toBe(3);
  expect(threads[0]!.items.map((m) => m.key)).toEqual(["1", "2", "3"]);
  expect(threads[0]!.latest.key).toBe("3");
  expect(threads[0]!.baseSubject).toBe("Festival du bitume");
  expect(threads[0]!.hasInbound).toBe(true);
  expect(threads[0]!.hasOutbound).toBe(true);
});

test("splits Gmail quoted HTML blocks from the new message", () => {
  const html = `<div>👍 Emilie Perron a réagi depuis Gmail</div><div class="gmail_quote"><div>Le lun. 23 nov. 2026 a écrit :</div><blockquote>Hello</blockquote></div>`;
  const { main, quoted } = splitQuotedHtml(html);
  expect(main.includes("Emilie Perron")).toBe(true);
  expect(main.includes("gmail_quote")).toBe(false);
  expect(quoted.includes("gmail_quote")).toBe(true);
});

test("splits plain-text French reply quotes", () => {
  const txt = "Bonjour,\nMerci pour le contact !\n\nLe 23 nov. 2026 à 14:40, Emilie <em@test.fr> a écrit :\n> Salut Laurent";
  const { main, quoted } = splitQuotedText(txt);
  expect(main).toBe("Bonjour,\nMerci pour le contact !");
  expect(quoted.includes("Salut Laurent")).toBe(true);
});

test("strips HTML tags from snippet even when stored inside body_text", () => {
  const s = snippetFromBody('<p class="body">Bonjour Franck,&nbsp;voici les infos</p>', null);
  expect(s).toBe("Bonjour Franck, voici les infos");
});

test("builds a contact-scoped filter for threads on a contact page", () => {
  expect(buildContactMailFilter("983b8b74-0c61-4cca-9d05-df556ecc57f9", "Christophe.Gueuret@reims.fr")).toBe(
    "contact_id.eq.983b8b74-0c61-4cca-9d05-df556ecc57f9,from_email.eq.christophe.gueuret@reims.fr,to_email.eq.christophe.gueuret@reims.fr,cc.ilike.*christophe.gueuret@reims.fr*",
  );
  expect(buildContactMailFilter(undefined, "test@example.com")).toBe(
    "from_email.eq.test@example.com,to_email.eq.test@example.com,cc.ilike.*test@example.com*",
  );
  expect(buildContactMailFilter(undefined, undefined)).toBe(null);
});