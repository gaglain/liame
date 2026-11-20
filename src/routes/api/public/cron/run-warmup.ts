import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled runner for peer-to-peer warm-up exchanges between connected mailboxes. */
export const Route = createFileRoute("/api/public/cron/run-warmup")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const { runWarmupCycle } = await import("@/lib/warmup.server");
        const result = await runWarmupCycle({ maxPerMailbox: 2 });
        return Response.json(result);
      },
    },
  },
});