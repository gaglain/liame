import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/approvals")({
  head: () => ({
    meta: [
      { title: "Approbation des inscriptions — Liame" },
      { name: "description", content: "Approuvez ou refusez les nouvelles inscriptions." },
      { property: "og:title", content: "Approbation des inscriptions — Liame" },
      { property: "og:description", content: "Gestion des demandes d'accès." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Approvals,
});

function Approvals() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["approvals"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("account_approvals")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const decide = async (user_id: string, status: "approved" | "rejected" | "pending") => {
    const { error } = await supabase
      .from("account_approvals")
      .update({ status, decided_at: new Date().toISOString() })
      .eq("user_id", user_id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(fr ? "Mis à jour" : "Updated");
    qc.invalidateQueries({ queryKey: ["approvals"] });
  };

  const label = (s: string) =>
    s === "approved" ? (fr ? "Approuvé" : "Approved") : s === "rejected" ? (fr ? "Refusé" : "Declined") : fr ? "En attente" : "Pending";

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{fr ? "Inscriptions" : "Sign-ups"}</h1>
        <p className="text-sm text-muted-foreground">
          {fr ? "Aucun nouveau compte n'accède à l'application sans votre approbation." : "No new account can access the app without your approval."}
        </p>
      </header>
      <Card>
        <CardContent className="divide-y divide-border p-0">
          {isLoading && <p className="p-4 text-sm text-muted-foreground">…</p>}
          {!isLoading && rows.length <= 1 && rows.every((r) => r.status === "approved") && (
            <p className="p-4 text-sm text-muted-foreground">{fr ? "Aucune demande en attente." : "No pending requests."}</p>
          )}
          {rows.map((r) => (
            <div key={r.user_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{r.email}</p>
                <p className="text-xs text-muted-foreground">
                  {label(r.status)} · {new Date(r.created_at).toLocaleString(locale)}
                </p>
              </div>
              <div className="flex gap-2">
                {r.status !== "approved" && (
                  <Button size="sm" onClick={() => decide(r.user_id, "approved")}>{fr ? "Approuver" : "Approve"}</Button>
                )}
                {r.status !== "rejected" && (
                  <Button size="sm" variant="outline" onClick={() => decide(r.user_id, "rejected")}>{fr ? "Refuser" : "Decline"}</Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </AppShell>
  );
}
