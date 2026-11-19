import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Hash, Lock, Plus, Paperclip, Send, Trash2, X, ChevronLeft, FileText } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listTeamMembers } from "@/lib/tasks.functions";
import { cn } from "@/lib/utils";

type Channel = { id: string; name: string; kind: string; created_by: string | null };
type Att = { path: string; name: string; size: number; type: string };
type Msg = { id: string; channel_id: string; user_id: string; author_name: string; body: string; created_at: string; attachments: Att[]; mentions: string[] };
type Member = { id: string; name: string; me: boolean };

export const dmName = (a: string, b: string) => `dm-${[a, b].sort().join("-")}`;

/** Splits text into plain text, links and @mentions for display. */
function RichText({ text, members, meId }: { text: string; members: Member[]; meId: string }) {
  const names = members.map((m) => m.name).filter(Boolean).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(https?:\\/\\/[^\\s<]+)${names.length ? `|@(${names.join("|")})` : ""}`, "g");
  const out: React.ReactNode[] = [];
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<a key={k++} href={m[1]} target="_blank" rel="noreferrer" className="break-all text-primary underline">{m[1]}</a>);
    else { const me = members.find((x) => x.name === m![2])?.id === meId; out.push(<span key={k++} className={cn("rounded px-0.5 font-medium", me ? "bg-primary/20 text-primary" : "bg-accent text-accent-foreground")}>@{m[2]}</span>); }
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

function Attachment({ a }: { a: Att }) {
  const [url, setUrl] = useState("");
  const isImg = a.type.startsWith("image/");
  useEffect(() => { supabase.storage.from("chat-files").createSignedUrl(a.path, 3600).then(({ data }) => setUrl(data?.signedUrl ?? "")); }, [a.path]);
  if (isImg && url) return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={a.name} className="mt-1 max-h-48 rounded-md border border-border" /></a>;
  if (url && (a.type === "application/pdf" || /\.pdf$/i.test(a.name))) return (
    <div className="mt-1 w-full max-w-md overflow-hidden rounded-md border border-border bg-background">
      <iframe src={url} title={a.name} className="h-64 w-full" />
      <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-2 py-1 text-xs hover:bg-muted"><FileText className="h-4 w-4 shrink-0" /><span className="truncate">{a.name}</span></a>
    </div>
  );
  return (
    <a href={url || undefined} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1 text-xs hover:bg-muted">
      <FileText className="h-4 w-4 shrink-0" /><span className="truncate">{a.name}</span><span className="text-muted-foreground">{Math.ceil(a.size / 1024)} Ko</span>
    </a>
  );
}

export function TeamChat({ fr, compact = false, onUnread }: { fr: boolean; compact?: boolean; onUnread?: (n: number) => void }) {
  const fTeam = useServerFn(listTeamMembers);
  const { data: team = [] } = useQuery({ queryKey: ["team"], queryFn: () => fTeam() });
  const [meId, setMeId] = useState("");
  const meM = team.find((m) => m.id === meId);
  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => { if (mounted) setMeId(data.user?.id ?? ""); });
    return () => { mounted = false; };
  }, []);
  const connectedCreator = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw new Error(fr ? "Reconnectez-vous pour créer une conversation." : "Sign in again to create a conversation.");
    setMeId(data.user.id);
    return data.user.id;
  };
  const [channels, setChannels] = useState<Channel[]>([]);
  const [active, setActive] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [showList, setShowList] = useState(!compact);
  const [creating, setCreating] = useState<{ name: string; priv: boolean; members: string[] } | null>(null);
  const [mentionQ, setMentionQ] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef(active); activeRef.current = active;

  const loadChannels = async () => {
    const { data, error } = await supabase.from("chat_channels").select("id, name, kind, created_by").order("created_at");
    if (error) { toast.error(error.message); return; }
    const list = (data ?? []) as Channel[];
    setChannels(list);
    setActive((cur) => cur || list.find((c) => c.kind === "channel")?.id || "");
  };
  useEffect(() => { if (meId) loadChannels(); }, [meId]);

  useEffect(() => {
    if (!active) return;
    supabase.from("chat_messages").select("*").eq("channel_id", active).order("created_at", { ascending: false }).limit(100)
      .then(({ data }) => setMessages(((data ?? []) as unknown as Msg[]).reverse()));
  }, [active]);

  useEffect(() => {
    const ch = supabase.channel(`team-chat-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (p) => {
        const m = p.new as Msg;
        if (m.channel_id === activeRef.current) setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        else if (m.user_id !== meId) onUnread?.(1);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_messages" }, (p) => setMessages((prev) => prev.filter((x) => x.id !== (p.old as Msg).id)))
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_channels" }, () => loadChannels())
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_channel_members" }, () => loadChannels())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [meId]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const nameOf = (c: Channel) => {
    if (c.kind !== "dm") return c.name;
    const other = team.find((m) => m.id !== meId && c.name === dmName(meId, m.id));
    return other?.name ?? (fr ? "Message privé" : "Direct message");
  };
  const current = channels.find((c) => c.id === active);
  const publics = channels.filter((c) => c.kind !== "dm");

  const openDm = async (u: Member) => {
    try {
    const owner = await connectedCreator();
    const name = dmName(owner, u.id);
    let ch = channels.find((c) => c.name === name);
    if (!ch) {
      const { data, error } = await supabase.from("chat_channels").insert({ name, kind: "dm", created_by: owner }).select("id, name, kind, created_by").single();
      if (error || !data) { toast.error(error?.message ?? "Erreur"); return; }
      const { error: membersError } = await supabase.from("chat_channel_members").insert([{ channel_id: data.id, user_id: owner }, { channel_id: data.id, user_id: u.id }]);
      if (membersError) { await supabase.from("chat_channels").delete().eq("id", data.id); throw membersError; }
      ch = data as Channel;
      const created = ch; setChannels((p) => p.some((x) => x.id === created.id) ? p : [...p, created]);
    }
    setActive(ch.id); if (compact) setShowList(false);
    } catch (e) { toast.error((e as Error).message); }
  };

  const createChannel = async () => {
    if (!creating) return;
    const name = creating.name.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-").slice(0, 60);
    if (!name) return;
    try {
    const owner = await connectedCreator();
    const { data, error } = await supabase.from("chat_channels").insert({ name, kind: creating.priv ? "private" : "channel", created_by: owner }).select("id, name, kind, created_by").single();
    if (error || !data) { toast.error(error?.message ?? "Erreur"); return; }
    if (creating.priv) {
      const { error: membersError } = await supabase.from("chat_channel_members").insert([...new Set([owner, ...creating.members])].map((u) => ({ channel_id: data.id, user_id: u })));
      if (membersError) { await supabase.from("chat_channels").delete().eq("id", data.id); throw membersError; }
    }
    setChannels((p) => p.some((c) => c.id === data.id) ? p : [...p, data as Channel]); setActive(data.id); setCreating(null); if (compact) setShowList(false);
    } catch (e) { toast.error((e as Error).message); }
  };

  const removeChannel = async (c: Channel) => {
    if (!confirm(fr ? `Supprimer #${c.name} et ses messages ?` : `Delete #${c.name}?`)) return;
    const { error } = await supabase.from("chat_channels").delete().eq("id", c.id);
    if (error) { toast.error(error.message); return; }
    setChannels((p) => p.filter((x) => x.id !== c.id)); if (active === c.id) setActive("");
  };

  const onText = (v: string) => {
    setText(v);
    const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(v);
    setMentionQ(m ? (m[1] ?? "").toLowerCase() : null);
  };
  const pickMention = (u: Member) => { setText((t) => t.replace(/@([^\s@]{0,30})$/, `@${u.name} `)); setMentionQ(null); };
  const suggestions = mentionQ === null ? [] : team.filter((m) => m.id !== meId && m.name.toLowerCase().includes(mentionQ)).slice(0, 6);

  const send = async () => {
    const body = text.trim();
    if ((!body && !files.length) || !meId || !active || sending) return;
    setSending(true);
    try {
      const attachments: Att[] = [];
      for (const f of files) {
        if (f.size > 20 * 1024 * 1024) { toast.error(`${f.name} > 20 Mo`); continue; }
        const path = `${meId}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
        const { error } = await supabase.storage.from("chat-files").upload(path, f, f.type ? { contentType: f.type } : {});
        if (error) throw error;
        attachments.push({ path, name: f.name, size: f.size, type: f.type || "application/octet-stream" });
      }
      const mentions = team.filter((m) => body.includes(`@${m.name}`)).map((m) => m.id);
      const { data, error } = await supabase.from("chat_messages")
        .insert({ channel_id: active, user_id: meId, author_name: meM?.name ?? "?", body, attachments, mentions }).select().single();
      if (error) throw error;
      setText(""); setFiles([]);
      if (data) setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data as unknown as Msg]));
    } catch (e) { toast.error((e as Error).message); } finally { setSending(false); }
  };

  const del = async (m: Msg) => {
    const { error } = await supabase.from("chat_messages").delete().eq("id", m.id);
    if (error) toast.error(error.message); else setMessages((p) => p.filter((x) => x.id !== m.id));
  };

  const sidebar = (
    <aside className={cn("flex min-h-0 flex-col overflow-y-auto border-r border-border bg-muted/40 p-2 text-sm", compact ? "w-full" : "w-60 shrink-0")}>
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase text-muted-foreground">{fr ? "Canaux" : "Channels"}</span>
        <button aria-label={fr ? "Nouveau canal" : "New channel"} onClick={() => setCreating({ name: "", priv: false, members: [] })} className="rounded p-0.5 hover:bg-muted"><Plus className="h-4 w-4" /></button>
      </div>
      {creating && (
        <div className="mb-2 space-y-2 rounded-md border border-border bg-card p-2">
          <Input autoFocus value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} placeholder="#feed" className="h-8" />
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={creating.priv} onChange={(e) => setCreating({ ...creating, priv: e.target.checked })} /> {fr ? "Privé (sur invitation)" : "Private (invite only)"}</label>
          {creating.priv && (
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {team.filter((m) => m.id !== meId).map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={creating.members.includes(m.id)} onChange={(e) => setCreating({ ...creating, members: e.target.checked ? [...creating.members, m.id] : creating.members.filter((x) => x !== m.id) })} />{m.name}</label>
              ))}
            </div>
          )}
          <div className="flex gap-1"><Button size="sm" className="h-7" onClick={createChannel}>{fr ? "Créer" : "Create"}</Button><Button size="sm" variant="ghost" className="h-7" onClick={() => setCreating(null)}>{fr ? "Annuler" : "Cancel"}</Button></div>
        </div>
      )}
      {publics.map((c) => (
        <div key={c.id} className={cn("group flex items-center rounded-md", active === c.id ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
          <button className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left" onClick={() => { setActive(c.id); if (compact) setShowList(false); }}>
            {c.kind === "private" ? <Lock className="h-3.5 w-3.5 shrink-0" /> : <Hash className="h-3.5 w-3.5 shrink-0" />}<span className="truncate">{c.name}</span>
          </button>
          {c.created_by === meId && <button aria-label={fr ? "Supprimer" : "Delete"} onClick={() => removeChannel(c)} className="hidden px-1 group-hover:block"><Trash2 className="h-3.5 w-3.5" /></button>}
        </div>
      ))}
      <span className="mb-1 mt-3 px-1 text-xs font-semibold uppercase text-muted-foreground">{fr ? "Messages privés" : "Direct messages"}</span>
      {team.filter((m) => m.id !== meId).map((u) => {
        const ch = channels.find((c) => c.name === dmName(meId, u.id));
        return (
          <button key={u.id} onClick={() => openDm(u)} className={cn("flex items-center gap-2 rounded-md px-2 py-1 text-left", ch && active === ch.id ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-[10px] font-semibold text-accent-foreground">{u.name.slice(0, 1).toUpperCase()}</span><span className="truncate">{u.name}</span>
          </button>
        );
      })}
    </aside>
  );

  const conversation = (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        {compact && <button aria-label={fr ? "Canaux" : "Channels"} onClick={() => setShowList(true)}><ChevronLeft className="h-4 w-4" /></button>}
        {current && (current.kind === "dm" ? <span className="font-semibold">{nameOf(current)}</span> : <span className="flex items-center gap-1 font-semibold">{current.kind === "private" ? <Lock className="h-4 w-4" /> : <Hash className="h-4 w-4" />}{current.name}</span>)}
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {!current && <p className="text-sm text-muted-foreground">{fr ? "Choisissez un canal ou une personne." : "Pick a channel or a person."}</p>}
        {current && messages.length === 0 && <p className="text-sm text-muted-foreground">{fr ? "Aucun message. Lancez la conversation !" : "No messages yet."}</p>}
        {messages.map((m) => (
          <div key={m.id} className={cn("group flex gap-2 rounded-md px-1", m.mentions?.includes(meId) && "bg-primary/5")}>
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md bg-accent text-sm font-semibold text-accent-foreground">{m.author_name.slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm"><span className="font-semibold">{m.author_name}</span> <span className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString(fr ? "fr" : "en", { dateStyle: "short", timeStyle: "short" })}</span></p>
              {m.body && <p className="whitespace-pre-wrap break-words text-sm"><RichText text={m.body} members={team} meId={meId} /></p>}
              {(m.attachments ?? []).map((a) => <Attachment key={a.path} a={a} />)}
            </div>
            {m.user_id === meId && <button aria-label={fr ? "Supprimer" : "Delete"} onClick={() => del(m)} className="hidden self-start p-1 text-muted-foreground group-hover:block"><Trash2 className="h-3.5 w-3.5" /></button>}
          </div>
        ))}
        <div ref={bottom} />
      </div>
      {current && (
        <div className="relative border-t border-border p-2">
          {suggestions.length > 0 && (
            <div className="absolute bottom-full left-2 mb-1 w-56 rounded-md border border-border bg-popover p-1 shadow-lg">
              {suggestions.map((u) => <button key={u.id} onMouseDown={(e) => { e.preventDefault(); pickMention(u); }} className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-muted">@{u.name}</button>)}
            </div>
          )}
          {files.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {files.map((f, i) => <span key={i} className="flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs">{f.name}<button aria-label="x" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="h-3 w-3" /></button></span>)}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10)); e.target.value = ""; }} />
            <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={fr ? "Joindre un fichier" : "Attach file"} onClick={() => fileRef.current?.click()}><Paperclip className="h-4 w-4" /></Button>
            <Textarea rows={1} value={text} maxLength={4000} onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (suggestions[0]) pickMention(suggestions[0]); else send(); } }}
              placeholder={current.kind === "dm" ? (fr ? `Message à ${nameOf(current)}` : `Message ${nameOf(current)}`) : (fr ? `Message dans #${current.name} — @ pour mentionner` : `Message #${current.name}`)}
              className="min-h-9 resize-none" />
            <Button type="button" size="icon" className="h-9 w-9 shrink-0" disabled={sending || (!text.trim() && !files.length)} onClick={send} aria-label={fr ? "Envoyer" : "Send"}><Send className="h-4 w-4" /></Button>
          </div>
        </div>
      )}
    </section>
  );

  return <div className="flex h-full min-h-0">{compact ? (showList ? sidebar : conversation) : (<>{sidebar}{conversation}</>)}</div>;
}
