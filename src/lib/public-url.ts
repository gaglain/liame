/** Address people outside the app can reach (emails, shared links, webhooks). */
export const PUBLIC_SITE_URL = "https://liame.gaglain.fr";
export function publicOrigin() {
  if (typeof window === "undefined") return PUBLIC_SITE_URL;
  const h = window.location.hostname;
  return h === "localhost" || h.endsWith(".lovable.app") || h.endsWith(".lovableproject.com") ? PUBLIC_SITE_URL : window.location.origin;
}
