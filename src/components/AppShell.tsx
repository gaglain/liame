import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  Inbox,
  ClipboardList,
  BarChart3,
  Bot,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ContactRound,
  Gauge,
  KeyRound,
  ListChecks,
  MailCheck,
  Flame,
  FileText,
  Menu,
  MessagesSquare,
  Megaphone,
  MousePointerClick,
  Send,
  Sparkles,

  Settings,
  Tags,
  ShieldCheck,
  UsersRound,
  X,
  type LucideIcon,
  MapPin,
  FolderOpen,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { NotificationBell } from "@/components/NotificationBell";
import { ChatWidget } from "@/components/ChatWidget";
import { BrandingEffects, useBranding } from "@/lib/branding";
import type { Branding } from "@/lib/branding.functions";

function BrandMark({ branding }: { branding: Branding }) {
  if (branding.logoDataUrl) {
    return (
      <img
        src={branding.logoDataUrl}
        alt={branding.appName}
        className="h-9 w-9 shrink-0 rounded-md object-contain"
      />
    );
  }
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
      {(branding.appName || "A").slice(0, 1).toUpperCase()}
    </span>
  );
}

type AppPath =
  | "/places"
  | "/overview"
  | "/dashboard"
  | "/campaigns"
  | "/sends"
  | "/email-tracking"
  | "/templates"
  | "/prospects"
  | "/inbox"
  | "/forms"
  | "/calendar"
  | "/contacts-tracking"
  | "/link-clicks"
  | "/media"
  | "/segments-tracking"
  | "/sequences"
  | "/crm"
  | "/lists"
  | "/enrichment"

  | "/deliverability"
  | "/authentication"
  | "/ai"
  | "/analytics"
  | "/settings"
  | "/mailboxes"
  | "/keys"
  | "/approvals"
  | "/chat"
  | "/orfeo";

type NavItem = { to: AppPath; key: string; icon: LucideIcon };
type NavGroup = { key: string; icon: LucideIcon; to?: AppPath; items: NavItem[] };

const overview: NavItem = { to: "/overview", key: "nav_overview", icon: Gauge };
const chat: NavItem = { to: "/chat", key: "nav_chat", icon: MessagesSquare };

const groups: NavGroup[] = [
  {
    key: "nav_group_marketing",
    icon: Megaphone,
    items: [
      { to: "/campaigns", key: "nav_campaigns", icon: Send },
      { to: "/inbox", key: "nav_inbox", icon: Inbox },
      { to: "/sends", key: "nav_sends", icon: MailCheck },
      { to: "/email-tracking", key: "nav_email_tracking", icon: MailCheck },
      { to: "/templates", key: "nav_templates", icon: FileText },
      { to: "/media", key: "nav_media", icon: FolderOpen },
      { to: "/prospects", key: "nav_prospects", icon: Flame },
      { to: "/calendar", key: "nav_calendar", icon: CalendarClock },
      { to: "/contacts-tracking", key: "nav_contacts_tracking", icon: MousePointerClick },
      { to: "/link-clicks", key: "nav_link_clicks", icon: MousePointerClick },
      { to: "/segments-tracking", key: "nav_segments_tracking", icon: Tags },
      { to: "/sequences", key: "nav_sequences", icon: ListChecks },
      { to: "/forms", key: "nav_forms", icon: ClipboardList },
      { to: "/ai", key: "nav_ai", icon: Bot },
    ],
  },
  {
    key: "nav_group_contacts",
    icon: UsersRound,
    to: "/crm",
    items: [
      { to: "/crm", key: "nav_crm", icon: ContactRound },
      { to: "/dashboard", key: "nav_verifier", icon: MailCheck },
      { to: "/lists", key: "nav_lists", icon: ListChecks },
      { to: "/enrichment", key: "nav_enrichment", icon: Sparkles },
      { to: "/orfeo", key: "nav_orfeo", icon: KeyRound },
      { to: "/places", key: "nav_places", icon: MapPin },
    ],
  },
  {
    key: "nav_group_deliverability",
    icon: ShieldCheck,
    items: [
      { to: "/deliverability", key: "nav_deliverability", icon: ShieldCheck },
      { to: "/authentication", key: "nav_authentication", icon: MailCheck },
    ],
  },
  {
    key: "nav_group_analysis",
    icon: BarChart3,
    items: [{ to: "/analytics", key: "nav_analytics", icon: BarChart3 }],
  },
  {
    key: "nav_group_configuration",
    icon: Settings,
    items: [
      { to: "/settings", key: "nav_settings", icon: Settings },
      { to: "/mailboxes", key: "nav_mailboxes", icon: MailCheck },
      { to: "/keys", key: "nav_keys", icon: KeyRound },
      { to: "/approvals", key: "nav_approvals", icon: UsersRound },
    ],
  },
];

function Navigation({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      groups.map((group) => [
        group.key,
        group.items.some((item) => item.to === pathname && item.to !== group.to),
      ]),
    ),
  );

  const navLink = (item: NavItem, nested = false) => {
    const Icon = item.icon;
    const active = pathname === item.to;
    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={onNavigate}
        title={collapsed ? t(item.key) : undefined}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-10 min-w-0 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
          nested && !collapsed && "ml-3 border-l border-sidebar-border pl-4",
          active
            ? "bg-sidebar-accent text-sidebar-primary"
            : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
          collapsed && "justify-center px-0",
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {!collapsed && <span className="truncate">{t(item.key)}</span>}
      </Link>
    );
  };

  return (
    <nav aria-label={t("nav_main")} className="space-y-1 px-3 py-4">
      {navLink(overview)}
      {navLink(chat)}
      {groups.map((group) => {
        const GroupIcon = group.icon;
        const subItems = group.to ? group.items.filter((item) => item.to !== group.to) : group.items;
        const groupActive = Boolean(group.to && pathname === group.to);
        const containsActiveSub = subItems.some((item) => item.to === pathname);
        const isOpen = openGroups[group.key] || containsActiveSub;

        if (collapsed) {
          return (
            <div key={group.key} className="space-y-1 border-t border-sidebar-border pt-1">
              {group.items.map((item) => navLink(item))}
            </div>
          );
        }

        if (group.to) {
          return (
            <div key={group.key}>
              <div className="flex items-center gap-1">
                <Link
                  to={group.to}
                  onClick={onNavigate}
                  aria-current={groupActive ? "page" : undefined}
                  className={cn(
                    "flex h-10 min-w-0 flex-1 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                    groupActive
                      ? "bg-sidebar-accent text-sidebar-primary"
                      : containsActiveSub
                        ? "text-sidebar-foreground hover:bg-sidebar-accent/70"
                        : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                  )}
                >
                  <GroupIcon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-left">{t(group.key)}</span>
                  <span className="rounded bg-sidebar-accent/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    CRM
                  </span>
                </Link>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-10 w-8 shrink-0 text-muted-foreground hover:text-sidebar-foreground"
                  onClick={() => setOpenGroups((current) => ({ ...current, [group.key]: !isOpen }))}
                  aria-expanded={isOpen}
                  aria-label={t(group.key)}
                >
                  <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} />
                </Button>
              </div>
              {isOpen && <div className="space-y-1 pb-1">{subItems.map((item) => navLink(item, true))}</div>}
            </div>
          );
        }

        return (
          <div key={group.key}>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpenGroups((current) => ({ ...current, [group.key]: !isOpen }))}
              className={cn(
                "h-10 w-full justify-start gap-3 px-3 text-muted-foreground hover:text-sidebar-foreground",
                containsActiveSub && "text-sidebar-foreground",
              )}
              aria-expanded={isOpen}
            >
              <GroupIcon className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate text-left">{t(group.key)}</span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} />
            </Button>
            {isOpen && <div className="space-y-1 pb-1">{subItems.map((item) => navLink(item, true))}</div>}
          </div>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale, setLocale } = useI18n();
  const branding = useBranding();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/auth" });
  };

  return (
    <div className="min-h-screen bg-surface lg:grid lg:grid-cols-[auto_minmax(0,1fr)]">
      <BrandingEffects />
      <ChatWidget fr={locale === "fr"} />
      <aside
        className={cn(
          "sticky top-0 hidden h-screen border-r border-sidebar-border bg-sidebar transition-[width] duration-200 lg:flex lg:flex-col",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <div className="grid h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-sidebar-border px-3">
          <Link to="/overview" className="flex min-w-0 items-center gap-2 overflow-hidden">
            <BrandMark branding={branding} />
            {!collapsed && <span className="truncate text-lg font-semibold">{branding.appName}</span>}
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? t("nav_expand") : t("nav_collapse")}
            title={collapsed ? t("nav_expand") : t("nav_collapse")}
          >
            {collapsed ? <ChevronRight /> : <ChevronLeft />}
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Navigation collapsed={collapsed} />
        </div>
        {!collapsed && (
          <div className="border-t border-sidebar-border p-4">
            <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
              {t("dash_unlimited")}
            </Badge>
          </div>
        )}
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
          <div className="grid h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 lg:hidden"
                onClick={() => setMobileOpen(true)}
                aria-label={t("nav_open")}
              >
                <Menu />
              </Button>
              <span className="truncate font-semibold lg:hidden">{branding.appName}</span>
              <Badge variant="outline" className="hidden border-primary/30 bg-accent text-accent-foreground sm:inline-flex lg:hidden">
                {t("dash_unlimited")}
              </Badge>
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <NotificationBell fr={locale === "fr"} />
              <Button variant="outline" size="sm" onClick={() => setLocale(locale === "fr" ? "en" : "fr")}>
                {locale === "fr" ? "EN" : "FR"}
              </Button>
              <Button variant="ghost" size="sm" onClick={signOut}>
                {t("signout")}
              </Button>
            </div>
          </div>
        </header>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-foreground/35"
              onClick={() => setMobileOpen(false)}
              aria-label={t("nav_close")}
            />
            <aside className="relative flex h-full w-[min(20rem,88vw)] flex-col border-r border-sidebar-border bg-sidebar shadow-xl">
              <div className="grid h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-sidebar-border px-4">
                <Link to="/overview" onClick={() => setMobileOpen(false)} className="flex min-w-0 items-center gap-2">
                  <BrandMark branding={branding} />
                  <span className="truncate text-lg font-semibold">{branding.appName}</span>
                </Link>
                <Button type="button" variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label={t("nav_close")}>
                  <X />
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <Navigation collapsed={false} onNavigate={() => setMobileOpen(false)} />
              </div>
              <div className="border-t border-sidebar-border p-4">
                <Badge variant="outline" className="border-primary/30 bg-accent text-accent-foreground">
                  {t("dash_unlimited")}
                </Badge>
              </div>
            </aside>
          </div>
        )}

        <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
