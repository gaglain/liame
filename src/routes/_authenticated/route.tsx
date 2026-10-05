import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    const { data: status } = await supabase.rpc("request_account_access");
    if (status !== "approved") throw redirect({ to: "/pending" });
    return { user: data.user };
  },
  component: () => <Outlet />,
});
