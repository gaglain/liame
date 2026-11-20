/** Prospect interest: clicks weigh more than opens, repeated activity and distinct links raise the score (0–100). */
export function interestScore(t: { opens: number; clicks: number; links: [string, number][] | number }) {
  const nLinks = typeof t.links === "number" ? t.links : t.links.length;
  return Math.min(100, (t.opens > 0 ? 20 : 0) + Math.min(t.opens - 1, 5) * 4 * Number(t.opens > 0) + (t.clicks > 0 ? 40 : 0) + Math.min(t.clicks - 1, 5) * 4 * Number(t.clicks > 0) + Math.min(nLinks, 4) * 5);
}
export function interestLevel(score: number): "hot" | "warm" | "cold" {
  return score >= 60 ? "hot" : score >= 20 ? "warm" : "cold";
}
