import { expect, test } from "bun:test";
import { interestScore } from "@/components/MailCenter";

test("unopened email is cold (0)", () => { expect(interestScore({ opens: 0, clicks: 0, links: [] })).toBe(0); });
test("single open scores 20", () => { expect(interestScore({ opens: 1, clicks: 0, links: [] })).toBe(20); });
test("open + one link clicked scores 65", () => { expect(interestScore({ opens: 1, clicks: 1, links: [["https://a", 1]] })).toBe(65); });
