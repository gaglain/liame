/** Shared rules for tracked PDF links: who is reading, and how long on each page. */

export const SHARE_TOKEN_RE = /^[a-f0-9]{32}$/;
export const TRACK_TOKEN_RE = /^[a-f0-9]{16,64}$/i;
const MAX_PAGES = 1000;
const MAX_PAGE_SECONDS = 4 * 60 * 60;
/** A page counts as read once the reader stayed this long on it. */
export const READ_THRESHOLD_SECONDS = 2;

export type PageSeconds = Record<string, number>;

export function sharedDocumentPath(token: string) {
  return `/d/${token}`;
}

/** Reads the share token out of a viewer path, or null when the path is not a viewer page. */
export function shareTokenFromPath(pathname: string): string | null {
  const match = /^\/d\/([a-f0-9]{32})\/?$/.exec(pathname);
  return match?.[1] ?? null;
}

/**
 * When a tracked email link points at one of our own PDF viewer pages, pass the
 * recipient's token along so the reading can be attributed to that person.
 * Any other destination is returned untouched: the token never leaves our hosts.
 */
export function withDocumentReader(destination: URL, trackToken: string, ownHosts: string[]): URL {
  if (!TRACK_TOKEN_RE.test(trackToken)) return destination;
  if (!ownHosts.includes(destination.host)) return destination;
  if (!shareTokenFromPath(destination.pathname)) return destination;
  const next = new URL(destination.toString());
  next.searchParams.set("r", trackToken);
  return next;
}

/** Keeps the longest time seen per page; ignores pages outside the document and bad values. */
export function mergePageSeconds(existing: unknown, incoming: unknown, pageCount: number): PageSeconds {
  const limit = Math.min(Math.max(0, Math.floor(pageCount)), MAX_PAGES);
  const out: PageSeconds = {};
  for (const source of [existing, incoming]) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    for (const [key, raw] of Object.entries(source as Record<string, unknown>)) {
      const page = Number(key);
      if (!Number.isInteger(page) || page < 1 || page > limit) continue;
      const seconds = typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : 0;
      if (seconds <= 0) continue;
      out[String(page)] = Math.min(MAX_PAGE_SECONDS, Math.max(out[String(page)] ?? 0, seconds));
    }
  }
  return out;
}

export function totalSeconds(pages: PageSeconds): number {
  return Object.values(pages).reduce((sum, seconds) => sum + seconds, 0);
}

/** Page numbers the reader really stayed on, in order. */
export function pagesRead(pages: PageSeconds): number[] {
  return Object.entries(pages)
    .filter(([, seconds]) => seconds >= READ_THRESHOLD_SECONDS)
    .map(([page]) => Number(page))
    .sort((a, b) => a - b);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.floor(s / 60);
  const rest = s % 60;
  if (minutes < 60) return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
