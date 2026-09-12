import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";

const links = [
  { to: "/overview", key: "nav_overview" },
  { to: "/dashboard", key: "nav_verifier" },
  { to: "/campaigns", key: "nav_campaigns" },
  { to: "/sequences", key: "nav_sequences" },
  { to: "/crm", key: "nav_crm" },
  { to: "/deliverability", key: "nav_deliverability" },
  { to: "/authentication", key: "nav_authentication" },
  { to: "/ai", key: "nav_ai" },
  { to: "/analytics", key: "nav_analytics" },
  { to: "/settings", key: "nav_settings" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale, setLocale } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/auth" });
  };

  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold tracking-tight">{t("brand")}</span>
            <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
              {t("dash_unlimited")}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLocale(locale === "fr" ? "en" : "fr")}
              className="rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground"
            >
              {locale === "fr" ? "EN" : "FR"}
            </button>
            <Button variant="ghost" size="sm" onClick={signOut}>
              {t("signout")}
            </Button>
          </div>
        </div>
        <nav className="mx-auto max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1 pb-2 text-sm">
            {links.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className="block whitespace-nowrap rounded-md px-3 py-2 font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                  activeProps={{ className: "block whitespace-nowrap rounded-md px-3 py-2 font-medium bg-accent text-primary" }}
                >
                  {t(link.key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">{children}</main>
    </div>
  );
}
