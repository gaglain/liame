import { expect, test } from "bun:test";
import { classifyBounce, isHardBounce, resendBounceInfo } from "./bounce";

test("550 unknown user is a hard bounce with a reason", () => {
  const b = classifyBounce("550 5.1.1 The email account that you tried to reach does not exist.");
  expect(b?.hard).toBe(true);
  expect((b?.reason ?? "").includes("SMTP 550")).toBe(true);
  expect((b?.reason ?? "").includes("adresse inconnue")).toBe(true);
});

test("full mailbox is a soft bounce", () => {
  const b = classifyBounce("452 4.2.2 The email account is over quota and unable to receive mail.");
  expect(b?.hard).toBe(false);
  expect((b?.reason ?? "").includes("boîte pleine")).toBe(true);
});

test("an unrelated inbox message is not a bounce", () => {
  expect(classifyBounce("Merci pour votre retour, nous serons ravis de programmer le spectacle.")).toBe(null);
});

test("Resend hard bounce payload keeps its type and reason", () => {
  const b = resendBounceInfo({ bounce: { type: "hard", reason: "Invalid recipient address" } });
  expect(b?.hard).toBe(true);
  expect((b?.reason ?? "").includes("hard bounce")).toBe(true);
});

test("an address is only re-sent when the failure was temporary", () => {
  expect(isHardBounce("SMTP 451 · problème temporaire")).toBe(false);
  expect(isHardBounce("SMTP 550 · adresse inconnue")).toBe(true);
  expect(isHardBounce(null)).toBe(true);
});
