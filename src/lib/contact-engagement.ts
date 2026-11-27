import { interestLevel, interestScore } from "./interest";

export type HeatFilter = "all" | "hot" | "warm" | "cold" | "active";

export type ContactEngagement = {
  opens: number;
  clicks: number;
  links: number;
  activityCount: number;
  lastActivity: string | null;
  interestScore: number;
  interestLevel: "hot" | "warm" | "cold";
};

export type EngagementSummary = {
  hot: number;
  warm: number;
  active: number;
};

export const EMPTY_ENGAGEMENT: ContactEngagement = {
  opens: 0,
  clicks: 0,
  links: 0,
  activityCount: 0,
  lastActivity: null,
  interestScore: 0,
  interestLevel: "cold",
};

export function buildContactEngagement(input: {
  opens: number;
  clicks: number;
  links: number;
  lastActivity: string | null;
}): ContactEngagement {
  const score = interestScore({ opens: input.opens, clicks: input.clicks, links: input.links });
  return {
    opens: input.opens,
    clicks: input.clicks,
    links: input.links,
    activityCount: input.opens + input.clicks,
    lastActivity: input.lastActivity,
    interestScore: score,
    interestLevel: interestLevel(score),
  };
}

export function compareEngagement(
  a: ContactEngagement,
  b: ContactEngagement,
  mode: "hottest" | "most_active",
): number {
  if (mode === "hottest") {
    return (
      b.interestScore - a.interestScore ||
      b.clicks - a.clicks ||
      b.opens - a.opens ||
      (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "")
    );
  }
  return (
    b.activityCount - a.activityCount ||
    (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "") ||
    b.interestScore - a.interestScore
  );
}

export function matchesHeatFilter(engagement: ContactEngagement, heat: HeatFilter): boolean {
  switch (heat) {
    case "hot":
      return engagement.interestLevel === "hot";
    case "warm":
      return engagement.interestLevel === "warm";
    case "cold":
      return engagement.interestLevel === "cold";
    case "active":
      return engagement.activityCount > 0;
    default:
      return true;
  }
}