import { expect, test } from "bun:test";
import { hasEnabledWarmupWork, hasPendingEmailWork, hasRunnableSequenceWork } from "./idle-work-rules";

test("aucun email à envoyer ne démarre pas le traitement de campagne", () => {
  expect(hasPendingEmailWork(0)).toBe(false);
  expect(hasPendingEmailWork(1)).toBe(true);
});

test("une séquence sans inscription due ne démarre pas le traitement", () => {
  expect(hasRunnableSequenceWork(1, 0)).toBe(false);
  expect(hasRunnableSequenceWork(0, 1)).toBe(false);
  expect(hasRunnableSequenceWork(1, 1)).toBe(true);
});

test("aucun plan d'échauffement activé ne démarre pas le traitement", () => {
  expect(hasEnabledWarmupWork(0)).toBe(false);
  expect(hasEnabledWarmupWork(1)).toBe(true);
});
