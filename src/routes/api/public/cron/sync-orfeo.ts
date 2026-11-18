import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Scheduled job: copies Orfeo data into the app and refreshes CRM contacts. */
export const Route = createFileRoute("/api/public/cron/sync-orfeo")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncAllOrfeo } = await import("@/lib/orfeo-sync.server");
        return Response.json(await syncAllOrfeo(supabaseAdmin));
      },
    },
  },
});
