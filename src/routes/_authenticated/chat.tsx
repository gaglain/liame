import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Hash, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({
    meta: [
      { title: "Discussion d'équipe — Liame" },
      { name: "description", content: "Échangez en interne avec votre équipe par canaux, en temps réel." },
      { property: "og:title", content: "Discussion d'équipe — Liame" },
      { property: "og:description", content: "Chat interne par canaux en temps réel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Chat,
});

type Channel = { id: string; name: string; created_by: string | null };
type Msg = { id: string; channel_id: string; user_id: string; author_name: string; body: string; created_at: string };

function Chat() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [active, setActive] = useState<string>("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [newChannel, setNewChannel] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      const { data: p } = await supabase.from("profiles").select("full_name, email").eq("id", data.user.id).maybeSingle();
      setMe({ id: data.user.id, name: p?.full_name || p?.email || data.user.email || "?" });
    });
    const load = () =>
      supabase
        .from("chat_channels")
        .select("id, name, created_by")
        .order("created_at")
        .then(({ data }) => {
          setChannels(data ?? []);
          setActive((cur) => (cur && data?.some((c) => c.id === cur) ? cur : (data?.[0]?.id ?? "")));
        });
    load();
    const ch = supabase
      .channel("chat-channels")
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_channels" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    supabase
      .from("chat_messages")
      .select("*")
      .eq("channel_id", active)
      .order("created_at", { ascending: false })
      .limit(200)
      .then(({ data }) => setMessages((data ?? []).reverse()));
    const ch = supabase
      .channel(`chat-${active}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages", filter: `channel_id=eq.${active}` },
        (p) => setMessages((prev) => (prev.some((m) => m.id === (p.new as Msg).id) ? prev : [...prev, p.new as Msg])),
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_messages" }, (p) =>
        setMessages((prev) => prev.filter((m) => m.id !== (p.old as Msg).id)),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [active]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !me || !active) return;
    setText("");
    const { data, error } = await supabase
      .from("chat_messages")
      .insert({ channel_id: active, user_id: me.id, author_name: me.name, body })
      .select()
      .single();
    if (error) { toast.error(error.message); return; }
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
  };

  const addChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newChannel.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
    if (!name || !me) return;
    const { data, error } = await supabase.from("chat_channels").insert({ name, created_by: me.id }).select().single();
    if (error) { toast.error(error.message); return; }
    setNewChannel("");
    setActive(data.id);
  };

  const removeMessage = async (id: string) => {
    const { error } = await supabase.from("chat_messages").delete().eq("id", id);
    if (error) toast.error(error.message);
    else setMessages((prev) => prev.filter((m) => m.id !== id));
  };

  const current = channels.find((c) => c.id === active);

  return (
    <AppShell>
      <h1 className="text-2xl font-semibold">{fr ? "Discussion d'équipe" : "Team chat"}</h1>
      <Card className="grid h-[70vh] overflow-hidden md:grid-cols-[220px_1fr]">
        <aside className="flex flex-col border-b border-border bg-muted/40 md:border-b-0 md:border-r">
          <div className="flex gap-1 overflow-x-auto p-2 md:flex-1 md:flex-col md:overflow-y-auto">
            {channels.map((c) => (
              <button
                key={c.id}
                onClick={() => setActive(c.id)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm",
                  c.id === active ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                )}
              >
                <Hash className="h-3.5 w-3.5" />
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </div>
          <form onSubmit={addChannel} className="flex gap-1 border-t border-border p-2">
            <Input value={newChannel} onChange={(e) => setNewChannel(e.target.value)} placeholder={fr ? "Nouveau canal" : "New channel"} className="h-8" />
            <Button type="submit" size="icon" className="h-8 w-8 shrink-0" aria-label={fr ? "Créer" : "Create"}>
              <Plus className="h-4 w-4" />
            </Button>
          </form>
        </aside>
        <section className="flex min-h-0 flex-col">
          <div className="border-b border-border px-4 py-2 font-medium">#{current?.name ?? ""}</div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && (
              <p className="text-sm text-muted-foreground">{fr ? "Aucun message. Lancez la discussion !" : "No messages yet. Start the conversation!"}</p>
            )}
            {messages.map((m) => (
              <div key={m.id} className="group flex gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                  {m.author_name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{m.author_name}</span>{" "}
                    <span className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString(locale)}</span>
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
                </div>
                {m.user_id === me?.id && (
                  <button onClick={() => removeMessage(m.id)} className="opacity-0 group-hover:opacity-100" aria-label={fr ? "Supprimer" : "Delete"}>
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </button>
                )}
              </div>
            ))}
            <div ref={bottom} />
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
            <Input
              value={text}
              maxLength={4000}
              onChange={(e) => setText(e.target.value)}
              placeholder={fr ? `Écrire dans #${current?.name ?? ""}` : `Message #${current?.name ?? ""}`}
            />
            <Button type="submit" disabled={!text.trim() || !active}>{fr ? "Envoyer" : "Send"}</Button>
          </form>
        </section>
      </Card>
    </AppShell>
  );
}
