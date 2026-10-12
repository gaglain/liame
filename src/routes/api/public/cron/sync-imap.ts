import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled job: reads every connected mailbox (received + sent). */
export const Route = createFileRoute("/api/public/cron/sync-imap")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncAllImap } = await import("@/lib/imap-sync.server");
        return Response.json(await syncAllImap(supabaseAdmin));
      },
    },
  },
});
