import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled runner for smart sequences (auto-stop on reply, mailbox rotation, manual tasks). */
export const Route = createFileRoute("/api/public/cron/run-sequences")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;

        const { runDueSequences } = await import("@/lib/sequence-engine.server");
        const result = await runDueSequences({ max: 150 });
        return Response.json(result);
      },
    },
  },
});