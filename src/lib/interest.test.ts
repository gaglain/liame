import { describe, expect, it } from "bun:test";
import { interestScore } from "@/components/MailCenter";

describe("interestScore", () => {
  it("unopened email is cold (0)", () => expect(interestScore({ opens: 0, clicks: 0, links: [] })).toBe(0));
  it("single open scores 20", () => expect(interestScore({ opens: 1, clicks: 0, links: [] })).toBe(20));
  it("open + one link clicked scores 65", () => expect(interestScore({ opens: 1, clicks: 1, links: [["https://a", 1]] })).toBe(65));
});
