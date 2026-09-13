import { createFileRoute } from "@tanstack/react-router";

/** Click tracking: stamps the recipient then redirects to the original link. */
export const Route = createFileRoute("/api/public/t/c")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const token = params.get("r");
        const target = params.get("u") ?? "";

        let destination: URL | null = null;
        try {
          const parsed = new URL(target);
          if (parsed.protocol === "http:" || parsed.protocol === "https:") destination = parsed;
        } catch {
          destination = null;
        }

        if (token && /^[a-f0-9]{16,64}$/i.test(token)) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.rpc("track_email_event", {
            _token: token,
            _kind: "click",
            ...(destination ? { _url: destination.toString().slice(0, 500) } : {}),
          });
        }

        if (!destination) return new Response("invalid_link", { status: 400 });
        return new Response(null, {
          status: 302,
          headers: { location: destination.toString(), "cache-control": "no-store" },
        });
      },
    },
  },
});
