import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Send the emails whose scheduled time has passed, with real open/click tracking. */
export const sendDueEmails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ max: z.number().int().min(1).max(500).default(200) }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { dispatchDueEmails } = await import("@/lib/send-engine.server");
    return dispatchDueEmails({ userId: context.userId, max: data.max });
  });
