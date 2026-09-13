import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled dispatcher: sends every due email of every workspace. */
export const Route = createFileRoute("/api/public/cron/dispatch-emails")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const { dispatchDueEmails } = await import("@/lib/send-engine.server");
        const result = await dispatchDueEmails({ max: 500 });
        return new Response(JSON.stringify(result), { headers: { "content-type": "application/json" } });
      },
    },
  },
});
