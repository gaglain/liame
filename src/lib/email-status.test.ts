import { expect, test } from "bun:test";
import { emailStatusLabel } from "./email-status";
test("unknown is shown as not verified", () => { expect(emailStatusLabel("unknown", null, true).label).toBe("Email non vérifié"); });
test("invalid with no_mx explains domain", () => { const r = emailStatusLabel("invalid", "no_mx", true); expect(r.label).toBe("Email invalide"); expect(r.detail).toBe("Le domaine ne reçoit pas d'emails"); });
