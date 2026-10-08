import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { MessageCircle, X, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Channel = { id: string; name: string };
type Msg = { id: string; channel_id: string; user_id: string; author_name: string; body: string; created_at: string };

export function ChatWidget({ fr }: { fr: boolean }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [active, setActive] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: p } = await supabase.from("profiles").select("full_name, email").eq("id", data.user.id).maybeSingle();
      setMe({ id: data.user.id, name: p?.full_name || p?.email || data.user.email || "?" });
    });
    supabase.from("chat_channels").select("id, name").order("created_at").then(({ data }) => {
      setChannels(data ?? []);
      setActive((cur) => cur || data?.[0]?.id || "");
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    supabase.from("chat_messages").select("*").eq("channel_id", active).order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => setMessages((data ?? []).reverse()));
  }, [active]);

  useEffect(() => {
    const ch = supabase
      .channel("chat-widget")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (p) => {
        const m = p.new as Msg;
        if (m.channel_id === active) setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (!openRef.current && m.user_id !== me?.id) setUnread((n) => n + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [active, me?.id]);

  useEffect(() => { if (open) { setUnread(0); bottom.current?.scrollIntoView({ block: "end" }); } }, [open, messages]);

  if (pathname.startsWith("/chat")) return null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !me || !active) return;
    setText("");
    const { data } = await supabase.from("chat_messages").insert({ channel_id: active, user_id: me.id, author_name: me.name, body }).select().single();
    if (data) setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="flex h-[min(32rem,75vh)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          <div className="flex items-center gap-2 bg-primary px-3 py-2 text-primary-foreground">
            <MessageCircle className="h-4 w-4" />
            <select value={active} onChange={(e) => setActive(e.target.value)}
              className="min-w-0 flex-1 rounded bg-primary text-sm font-medium text-primary-foreground outline-none">
              {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
            </select>
            <button onClick={() => setOpen(false)} aria-label={fr ? "Fermer" : "Close"}><X className="h-4 w-4" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {messages.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucun message." : "No messages."}</p>}
            {messages.map((m) => {
              const mine = m.user_id === me?.id;
              return (
                <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                  {!mine && <span className="text-xs text-muted-foreground">{m.author_name}</span>}
                  <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-1.5 text-sm ${mine ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{m.body}</p>
                </div>
              );
            })}
            <div ref={bottom} />
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-border p-2">
            <Input value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} placeholder={fr ? "Écrire un message…" : "Write a message…"} className="h-9" />
            <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={!text.trim()} aria-label={fr ? "Envoyer" : "Send"}><Send className="h-4 w-4" /></Button>
          </form>
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-label={fr ? "Discussion d'équipe" : "Team chat"}
        className="relative grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90">
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {unread > 0 && !open && (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-destructive px-1 text-xs leading-5 text-destructive-foreground">{unread}</span>
        )}
      </button>
    </div>
  );
}
