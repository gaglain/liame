import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { resolveMailTarget } from "@/lib/mail.functions";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Notif = { id: string; kind?: string | null; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

export function NotificationBell({ fr }: { fr: boolean }) {
  const [items, setItems] = useState<Notif[]>([]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const resolveTarget = useServerFn(resolveMailTarget);
  const mailEmail = (n: Notif) => (n.link && n.link.startsWith("/contact/") ? null : /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(n.title)?.[0] ?? null);
  const openMailNotif = async (n: Notif, email: string) => {
    setOpen(false);
    try {
      const r = await resolveTarget({ data: { email, ...(n.kind ? { kind: n.kind } : {}) } });
      if (r.contactId) {
        navigate({ to: "/contact/$id", params: { id: r.contactId }, search: r.messageId ? { mail: r.messageId } : {} });
        return;
      }
    } catch { /* fall back */ }
    navigate({ to: (n.link ?? "/inbox") as "/inbox" });
  };

  useEffect(() => {
    let active = true;
    supabase
      .from("notifications")
      .select("id, kind, title, body, link, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data }) => active && setItems(data ?? []));
    const channel = supabase
      .channel("notifications-bell")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
        const n = payload.new as Notif;
        setItems((prev) => [n, ...prev].slice(0, 30));
        toast(n.title, { description: n.body ?? undefined });
      })
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const unread = items.filter((i) => !i.read_at).length;
  const markAll = async () => {
    const ids = items.filter((i) => !i.read_at).map((i) => i.id);
    if (!ids.length) return;
    const now = new Date().toISOString();
    await supabase.from("notifications").update({ read_at: now }).in("id", ids);
    setItems((prev) => prev.map((i) => ({ ...i, read_at: i.read_at ?? now })));
  };

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) void markAll(); }}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="relative" aria-label="Notifications">
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <p className="border-b border-border px-3 py-2 text-sm font-medium">Notifications</p>
        <div className="max-h-96 overflow-y-auto">
          {items.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">
              {fr ? "Vous serez prévenu dès qu'un contact ouvre un email." : "You'll be notified when a contact opens an email."}
            </p>
          )}
          {items.map((n) => {
            const em = mailEmail(n);
            return (
            <Link key={n.id} to={(n.link ?? "/contacts-tracking") as "/contacts-tracking"} onClick={(e) => { if (em) { e.preventDefault(); void openMailNotif(n, em); } else setOpen(false); }} className="block border-b border-border px-3 py-2 hover:bg-muted">
              <p className="text-sm">{n.title}</p>
              <p className="truncate text-xs text-muted-foreground">
                {n.body ? `${n.body} · ` : ""}
                {new Date(n.created_at).toLocaleString(fr ? "fr" : "en")}
              </p>
            </Link>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
