import { expect, test } from "bun:test";
import { dailyAllowanceForDay, pickRotationMailbox, randomDelaySeconds, shouldStopEnrollment } from "./sequence-rules";

test("ramps up daily volume linearly and caps at dailyLimit", () => {
  const start = new Date("2026-11-01T08:00:00Z");
  expect(
    dailyAllowanceForDay({
      dailyLimit: 30,
      rampUpEnabled: true,
      rampUpStart: 10,
      rampUpIncrement: 5,
      startedAt: start,
      now: new Date("2026-11-01T12:00:00Z"),
    }),
  ).toBe(10);
  expect(
    dailyAllowanceForDay({
      dailyLimit: 30,
      rampUpEnabled: true,
      rampUpStart: 10,
      rampUpIncrement: 5,
      startedAt: start,
      now: new Date("2026-11-03T12:00:00Z"),
    }),
  ).toBe(20);
  expect(
    dailyAllowanceForDay({
      dailyLimit: 30,
      rampUpEnabled: true,
      rampUpStart: 10,
      rampUpIncrement: 5,
      startedAt: start,
      now: new Date("2026-11-20T12:00:00Z"),
    }),
  ).toBe(30);
});

test("rotates across mailboxes and avoids repeating the last used one", () => {
  expect(pickRotationMailbox(["m1", "m2", "m3"], "m1", 0)).toBe("m2");
  expect(pickRotationMailbox(["m1", "m2"], "m2", 1)).toBe("m1");
  expect(pickRotationMailbox(["m1"], "m1", 0)).toBe("m1");
  expect(pickRotationMailbox([], null, 0)).toBe(null);
});

test("picks a random delay within [minSec, maxSec]", () => {
  expect(randomDelaySeconds(60, 240, () => 0)).toBe(60);
  expect(randomDelaySeconds(60, 240, () => 0.9999)).toBe(240);
});

test("stops enrollment automatically on reply or bounce", () => {
  const replied = shouldStopEnrollment({
    stopOnReply: true,
    stopOnClick: false,
    hasReplied: true,
    hasClicked: false,
    isBounced: false,
    isUnsubscribed: false,
  });
  expect(replied.stop).toBe(true);
  if (replied.stop) expect(replied.status).toBe("replied");

  const kept = shouldStopEnrollment({
    stopOnReply: false,
    stopOnClick: false,
    hasReplied: true,
    hasClicked: false,
    isBounced: false,
    isUnsubscribed: false,
  });
  expect(kept.stop).toBe(false);
});