import { createFileRoute } from "@tanstack/react-router";

/** Open tracking pixel: stamps the recipient then returns a 1x1 transparent GIF. */
const PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

export const Route = createFileRoute("/api/public/t/o")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("r");
        if (token && /^[a-f0-9]{16,64}$/i.test(token)) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.rpc("track_email_event", { _token: token, _kind: "open" });
        }
        return new Response(PIXEL, {
          headers: {
            "content-type": "image/gif",
            "cache-control": "no-store, no-cache, must-revalidate, private",
          },
        });
      },
    },
  },
});
