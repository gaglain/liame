import { expect, test } from "bun:test";
import {
  buildContactEngagement,
  compareEngagement,
  EMPTY_ENGAGEMENT,
  matchesHeatFilter,
} from "./contact-engagement";

test("hottest ranking puts higher interest score before high-open low-click contacts", () => {
  const clicker = buildContactEngagement({
    opens: 1,
    clicks: 1,
    links: 1,
    lastActivity: "2026-11-20T10:00:00Z",
  });
  const openerOnly = buildContactEngagement({
    opens: 8,
    clicks: 0,
    links: 0,
    lastActivity: "2026-11-27T10:00:00Z",
  });
  expect(clicker.interestScore).toBe(65);
  expect(openerOnly.interestScore).toBe(40);
  expect(compareEngagement(clicker, openerOnly, "hottest") < 0).toBe(true);
});

test("most_active ranking puts higher total activity (opens + clicks) first, then latest activity", () => {
  const veryActive = buildContactEngagement({
    opens: 6,
    clicks: 2,
    links: 1,
    lastActivity: "2026-11-25T10:00:00Z",
  });
  const recentEqual = buildContactEngagement({
    opens: 5,
    clicks: 3,
    links: 1,
    lastActivity: "2026-11-27T12:00:00Z",
  });
  const lessActive = buildContactEngagement({
    opens: 1,
    clicks: 1,
    links: 1,
    lastActivity: "2026-11-27T14:00:00Z",
  });
  expect(compareEngagement(veryActive, lessActive, "most_active") < 0).toBe(true);
  expect(compareEngagement(recentEqual, veryActive, "most_active") < 0).toBe(true);
});

test("heat filters distinguish hot, warm, active, and cold contacts", () => {
  const hot = buildContactEngagement({ opens: 1, clicks: 1, links: 1, lastActivity: "2026-11-27T10:00:00Z" });
  const warm = buildContactEngagement({ opens: 2, clicks: 0, links: 0, lastActivity: "2026-11-26T10:00:00Z" });
  expect(matchesHeatFilter(hot, "hot")).toBe(true);
  expect(matchesHeatFilter(hot, "active")).toBe(true);
  expect(matchesHeatFilter(warm, "hot")).toBe(false);
  expect(matchesHeatFilter(warm, "warm")).toBe(true);
  expect(matchesHeatFilter(warm, "active")).toBe(true);
  expect(matchesHeatFilter(EMPTY_ENGAGEMENT, "cold")).toBe(true);
  expect(matchesHeatFilter(EMPTY_ENGAGEMENT, "active")).toBe(false);
});