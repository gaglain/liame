import { createFileRoute } from "@tanstack/react-router";

/** Open tracking pixel: stamps the recipient then returns a 1x1 transparent GIF. */
const PIXEL_B64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const pixel = () => Uint8Array.from(atob(PIXEL_B64), (c) => c.charCodeAt(0));

export const Route = createFileRoute("/api/public/t/o")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("r");
        if (token && /^[a-f0-9]{16,64}$/i.test(token)) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.rpc("track_email_event", { _token: token, _kind: "open" });
        }
        return new Response(pixel(), {
          headers: {
            "content-type": "image/gif",
            "cache-control": "no-store, no-cache, must-revalidate, private",
          },
        });
      },
    },
  },
});
