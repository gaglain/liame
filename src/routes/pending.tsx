import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/pending")({
  head: () => ({
    meta: [
      { title: "Compte en attente d'approbation — Liame" },
      { name: "description", content: "Votre inscription doit être approuvée par l'administrateur avant l'accès." },
      { property: "og:title", content: "Compte en attente — Liame" },
      { property: "og:description", content: "Inscription en attente d'approbation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Pending,
});

function Pending() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const navigate = useNavigate();
  const [status, setStatus] = useState<string | null>(null);

  const check = async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return navigate({ to: "/auth" });
    const { data } = await supabase.rpc("request_account_access");
    setStatus(data ?? null);
    if (data === "approved") navigate({ to: "/overview" });
  };
  useEffect(() => {
    check();
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center px-4" style={{ background: "var(--gradient-hero)" }}>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            {status === "rejected"
              ? fr ? "Inscription refusée" : "Sign-up declined"
              : fr ? "Compte en attente d'approbation" : "Account pending approval"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            {status === "rejected"
              ? fr ? "L'administrateur a refusé l'accès à ce compte." : "The administrator declined access for this account."
              : fr
                ? "Votre inscription a bien été reçue. L'administrateur doit l'approuver avant que vous puissiez accéder à l'application."
                : "Your sign-up was received. The administrator must approve it before you can access the app."}
          </p>
          <div className="flex gap-2">
            <Button onClick={check}>{fr ? "Vérifier à nouveau" : "Check again"}</Button>
            <Button
              variant="outline"
              onClick={async () => {
                await supabase.auth.signOut();
                navigate({ to: "/auth" });
              }}
            >
              {fr ? "Se déconnecter" : "Sign out"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
