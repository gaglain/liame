import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { MessageCircle, X, Maximize2 } from "lucide-react";
import { TeamChat } from "@/components/TeamChat";

export function ChatWidget({ fr }: { fr: boolean }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  if (pathname.startsWith("/chat")) return null;
  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3">
      <div className={open ? "flex h-[min(36rem,78vh)] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl" : "hidden"}>
        <div className="flex items-center gap-2 bg-primary px-3 py-2 text-primary-foreground">
          <MessageCircle className="h-4 w-4" /><span className="flex-1 text-sm font-medium">{fr ? "Discussion d'équipe" : "Team chat"}</span>
          <Link to="/chat" aria-label={fr ? "Plein écran" : "Full screen"}><Maximize2 className="h-4 w-4" /></Link>
          <button onClick={() => setOpen(false)} aria-label={fr ? "Fermer" : "Close"}><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1"><TeamChat fr={fr} compact onUnread={(n) => { if (!open) setUnread((u) => u + n); }} /></div>
      </div>
      <button onClick={() => { setOpen(!open); setUnread(0); }} aria-label={fr ? "Discussion d'équipe" : "Team chat"}
        className="relative grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90">
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {unread > 0 && !open && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-destructive px-1 text-xs leading-5 text-destructive-foreground">{unread}</span>}
      </button>
    </div>
  );
}
