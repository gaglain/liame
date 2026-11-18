import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled job (every 5 min): pulls only recent Orfeo changes. */
export const Route = createFileRoute("/api/public/cron/sync-orfeo-quick")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { quickSyncAllOrfeo } = await import("@/lib/orfeo-sync.server");
        return Response.json(await quickSyncAllOrfeo(supabaseAdmin));
      },
    },
  },
});
