import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, MoreHorizontal, Reply, ReplyAll } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { listMailThread } from "@/lib/mail.functions";
import {
  estimateIframeHeight,
  normalizeSubject,
  replySubject,
  snippetFromBody,
  splitQuotedHtml,
  splitQuotedText,
  wrapEmailHtml,
} from "@/lib/mail-threads";

export type ThreadTrack = {
  delivered: string | null;
  opened: string | null;
  clicked: string | null;
  bounced: string | null;
  opens: number;
  clicks: number;
  links: [string, number][];
};

export type ThreadMessage = {
  key: string;
  dir: "in" | "out";
  kind: "mail" | "campaign";
  who: string;
  from: string;
  fromName?: string | null;
  to?: string;
  cc?: string | null;
  subject: string;
  date: string;
  status: string;
  html?: string | null;
  text?: string | null;
  error?: string | null;
  extra?: string;
  track?: ThreadTrack;
};

function initials(nameOrEmail: string): string {
  const clean = nameOrEmail.replace(/<.*>/g, "").trim();
  const parts = clean.split(/[\s.@_-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return (clean.slice(0, 2) || "?").toUpperCase();
}

function formatFullDate(iso: string, fr: boolean): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(fr ? "fr-FR" : "en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortDate(iso: string, fr: boolean): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString(fr ? "fr-FR" : "en-US", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString(fr ? "fr-FR" : "en-US", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "2-digit" } : {}) });
}

function MessageBody({ fr, msg }: { fr: boolean; msg: ThreadMessage }) {
  const [showQuoted, setShowQuoted] = useState(false);

  if (msg.html) {
    const { main, quoted } = splitQuotedHtml(msg.html);
    const rendered = showQuoted ? msg.html : main;
    const height = estimateIframeHeight(rendered);
    return (
      <div className="space-y-2">
        <iframe
          aria-label={msg.subject || (fr ? "Contenu de l'email" : "Email body")}
          sandbox=""
          srcDoc={wrapEmailHtml(rendered)}
          style={{ height: `${height}px` }}
          className="w-full rounded-md border border-border/60 bg-background"
        />
        {quoted && (
          <button
            type="button"
            onClick={() => setShowQuoted((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title={showQuoted ? (fr ? "Masquer le texte cité" : "Hide quoted text") : (fr ? "Afficher le texte cité" : "Show quoted text")}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
            <span>{showQuoted ? (fr ? "Masquer la citation" : "Hide quoted") : (fr ? "Afficher la citation" : "Show quoted")}</span>
          </button>
        )}
      </div>
    );
  }

  if (msg.text) {
    const { main, quoted } = splitQuotedText(msg.text);
    return (
      <div className="space-y-2 rounded-md border border-border/60 bg-background p-4 text-sm leading-relaxed text-foreground">
        <div className="whitespace-pre-wrap break-words">{main}</div>
        {quoted && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowQuoted((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
              <span>{showQuoted ? (fr ? "Masquer la citation" : "Hide quoted") : (fr ? "Afficher la citation" : "Show quoted")}</span>
            </button>
            {showQuoted && (
              <div className="mt-2 whitespace-pre-wrap break-words border-l-2 border-border pl-3 text-xs text-muted-foreground">
                {quoted}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return <p className="rounded-md bg-muted/30 px-4 py-3 text-sm text-muted-foreground">{msg.extra}</p>;
}

export function MailThreadDialog({
  fr,
  open,
  onOpenChange,
  initialMessages,
  subject,
  contactId,
  email,
  onReply,
  renderStatus,
  renderTrackReport,
}: {
  fr: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialMessages: ThreadMessage[];
  subject: string;
  contactId?: string;
  email?: string;
  onReply: (target: { to: string; subject: string; cc?: string[] }) => void;
  renderStatus: (m: ThreadMessage) => React.ReactNode;
  renderTrackReport: (t: ThreadTrack) => React.ReactNode;
}) {
  const fetchThread = useServerFn(listMailThread);
  const seed = initialMessages[0];
  const canFetchFull = open && seed?.kind === "mail";

  const { data } = useQuery({
    queryKey: ["mail-thread", subject, seed?.key, contactId ?? "", email ?? ""],
    queryFn: () => fetchThread({
      data: {
        subject,
        ...(seed && !seed.key.startsWith("c-") ? { messageId: seed.key } : {}),
        ...(contactId ? { contactId } : {}),
        ...(email ? { email } : {}),
      },
    }),
    enabled: canFetchFull,
  });

  const messages = useMemo<ThreadMessage[]>(() => {
    if (!data?.rows?.length) return initialMessages;
    const byId = new Map<string, ThreadMessage>();
    for (const m of initialMessages) byId.set(m.key, m);
    for (const r of data.rows) {
      byId.set(r.id, {
        key: r.id,
        dir: r.direction as "in" | "out",
        kind: "mail",
        who: r.direction === "in" ? r.from_email : r.to_email,
        from: r.from_email,
        fromName: r.from_name,
        to: r.to_email,
        cc: r.cc,
        subject: r.subject,
        date: r.created_at,
        status: r.status,
        html: r.body_html,
        text: r.body_text,
        error: r.error,
        extra:
          r.source === "inbound" || r.source === "imap"
            ? r.direction === "out"
              ? fr ? "envoyé hors de l'app (Orfeo, webmail…)" : "sent outside the app"
              : fr ? "reçu" : "received"
            : r.source === "form"
              ? fr ? "email automatique du formulaire" : "form auto-reply"
              : fr ? "envoyé depuis l'app" : "sent from app",
        ...(r.source === "app" || r.source === "form"
          ? {
              track: {
                delivered: r.delivered_at,
                opened: r.opened_at,
                clicked: r.clicked_at,
                bounced: r.bounced_at,
                opens: r.opens_count,
                clicks: r.clicks_count,
                links: Object.entries((r.link_clicks ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]),
              },
            }
          : {}),
      });
    }
    return Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [data?.rows, initialMessages, fr]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const latestKey = messages[messages.length - 1]?.key;

  useEffect(() => {
    if (!open || !latestKey) return;
    setExpanded({ [latestKey]: true });
  }, [open, latestKey]);

  const allOpen = messages.length > 0 && messages.every((m) => expanded[m.key]);
  const toggleAll = () => {
    const next: Record<string, boolean> = {};
    for (const m of messages) next[m.key] = !allOpen;
    if (allOpen && latestKey) next[latestKey] = true;
    setExpanded(next);
  };

  const replyToMsg = (m: ThreadMessage) => {
    const toAddr = (m.dir === "in" ? m.from : m.to || m.who).split(",")[0]?.trim() ?? "";
    onReply({ to: toAddr, subject: replySubject(m.subject || subject) });
  };
  const splitAddrs = (v?: string | null) =>
    (v ?? "").split(/[,;]/).map((x) => (x.match(/<([^>]+)>/)?.[1] ?? x).trim().toLowerCase()).filter((x) => x.includes("@"));
  const replyAllToMsg = (m: ThreadMessage) => {
    const toAddr = (m.dir === "in" ? splitAddrs(m.from)[0] : splitAddrs(m.to || m.who)[0]) ?? "";
    const others = [...splitAddrs(m.from), ...splitAddrs(m.to), ...splitAddrs(m.cc)];
    const cc = Array.from(new Set(others)).filter((x) => x !== toAddr);
    onReply({ to: toAddr, subject: replySubject(m.subject || subject), cc });
  };

  const latest = messages[messages.length - 1];
  const displaySubject = normalizeSubject(subject) || subject || (fr ? "(sans objet)" : "(no subject)");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border bg-muted/30 px-6 py-4 pr-12">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <DialogTitle className="truncate text-lg font-semibold leading-snug">{displaySubject}</DialogTitle>
              {messages.length > 1 && (
                <Badge variant="secondary" className="shrink-0 font-normal">
                  {messages.length} {fr ? "messages" : "messages"}
                </Badge>
              )}
            </div>
            {messages.length > 1 && (
              <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs text-muted-foreground" onClick={toggleAll}>
                {allOpen ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
                {allOpen ? (fr ? "Tout replier" : "Collapse all") : (fr ? "Tout déplier" : "Expand all")}
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-4 sm:p-6">
          {messages.map((m) => {
            const isOpen = !!expanded[m.key];
            const senderLabel = m.fromName?.trim() || m.from || m.who;
            const senderSub = m.fromName?.trim() && m.from && m.fromName.trim().toLowerCase() !== m.from.toLowerCase() ? m.from : "";
            const snippet = snippetFromBody(m.text, m.html, 110);

            if (!isOpen) {
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [m.key]: true }))}
                  className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-muted/40"
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${m.dir === "in" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                    {initials(senderLabel)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-foreground">{senderLabel}</span>
                      {m.dir === "in" ? (
                        <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-primary" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{snippet || m.extra}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatShortDate(m.date, fr)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              );
            }

            return (
              <article key={m.key} className="overflow-hidden rounded-lg border border-border bg-card shadow-xs">
                <div
                  className={`flex flex-wrap items-start gap-3 border-b border-border/60 px-4 py-3 ${messages.length > 1 ? "cursor-pointer hover:bg-muted/20" : ""}`}
                  onClick={() => messages.length > 1 && setExpanded((prev) => ({ ...prev, [m.key]: false }))}
                >
                  <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${m.dir === "in" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>
                    {initials(senderLabel)}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-foreground">{senderLabel}</span>
                      {senderSub && <span className="text-xs text-muted-foreground">&lt;{senderSub}&gt;</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span>{fr ? "À" : "To"} : {m.to || (m.dir === "out" ? m.who : fr ? "moi" : "me")}</span>
                      {m.cc && <span>· Cc : {m.cc}</span>}
                      {m.extra && m.extra !== "reçu" && m.extra !== "received" && <span>· {m.extra}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {renderStatus(m)}
                    <span className="text-xs text-muted-foreground">{formatFullDate(m.date, fr)}</span>
                    {messages.length > 1 && <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                  </div>
                </div>

                <div className="space-y-3 p-4">
                  {m.error && (
                    <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                      {m.error}
                    </div>
                  )}
                  {m.track && renderTrackReport(m.track)}
                  <MessageBody fr={fr} msg={m} />
                </div>

                {m.kind === "mail" && (
                  <div className="flex items-center justify-end gap-2 border-t border-border/50 bg-muted/20 px-4 py-2">
                    <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => replyToMsg(m)}>
                      <Reply className="h-3.5 w-3.5" />
                      {fr ? "Répondre" : "Reply"}
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => replyAllToMsg(m)}>
                      <ReplyAll className="h-3.5 w-3.5" />
                      {fr ? "Répondre à tous" : "Reply all"}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {latest && latest.kind === "mail" && (
          <div className="flex items-center justify-between border-t border-border bg-card px-6 py-3">
            <span className="truncate text-xs text-muted-foreground">
              {fr ? "Répondre dans ce fil à" : "Reply in this thread to"}{" "}
              <strong className="font-medium text-foreground">
                {(latest.dir === "in" ? latest.from : latest.to || latest.who).split(",")[0]?.trim()}
              </strong>
            </span>
            <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => replyAllToMsg(latest)}>
              <ReplyAll className="h-4 w-4" />
              {fr ? "Répondre à tous" : "Reply all"}
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => replyToMsg(latest)}>
              <Reply className="h-4 w-4" />
              {fr ? "Répondre" : "Reply"}
            </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}