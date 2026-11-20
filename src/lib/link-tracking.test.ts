import { expect, test } from "bun:test";
import { injectTracking } from "./send-engine.server";

const tok = "abcdef0123456789";
test("each link gets its own tracked redirect carrying its original URL", () => {
  const out = injectTracking(`<a href="https://a.fr/x">A</a> <a href='https://b.fr/?p=1&amp;q=2'>B</a>`, tok, "https://liame.gaglain.fr");
  expect(out.includes(`u=${encodeURIComponent("https://a.fr/x")}`)).toBe(true);
  expect(out.includes(`u=${encodeURIComponent("https://b.fr/?p=1&q=2")}`)).toBe(true);
  expect(out.match(/\/api\/public\/t\/c\?r=/g)?.length).toBe(2);
});
test("mailto links are left untouched", () => {
  expect(injectTracking(`<a href="mailto:x@y.fr">m</a>`, tok, "https://l.fr").includes(`href="mailto:x@y.fr"`)).toBe(true);
});
