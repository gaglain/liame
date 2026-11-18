import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Megaphone, PenSquare, Search, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listMailMessages, sendContactEmail } from "@/lib/mail.functions";
import { searchCrmContacts } from "@/lib/crm.functions";
import { ClassicEditor } from "@/components/email/ClassicEditor";
import { Attachments, type Attachment } from "@/components/email/Attachments";

type Mb = { id: string; label: string; from_email: string; provider: string; inbound_token: string | null };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RecipientField({ fr, label, value, onChange }: { fr: boolean; label: string; value: string[]; onChange: (v: string[]) => void }) {
  const search = useServerFn(searchCrmContacts);
  const [raw, setRaw] = useState("");
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(raw.trim()), 250); return () => clearTimeout(t); }, [raw]);
  const { data } = useQuery({
    queryKey: ["recipient-search", q],
    queryFn: () => search({ data: { q, page: 0, pageSize: 8 } }),
    enabled: q.length >= 2,
  });
  const add = (e: string) => {
    const v = e.trim().toLowerCase().replace(/[,;]$/, "");
    if (!EMAIL_RE.test(v)) { if (v) toast.error(fr ? `Adresse invalide : ${v}` : `Invalid address: ${v}`); return; }
    if (!value.includes(v)) onChange([...value, v]);
    setRaw("");
  };
  const results = (data?.rows ?? []).filter((c) => !value.includes(c.email));
  return (
    <div className="relative">
      <div className="flex min-h-10 flex-wrap items-center gap-1 rounded-md border border-input bg-background px-2 py-1">
        <span className="w-10 shrink-0 text-xs text-muted-foreground">{label}</span>
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs">
            {v}<button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label="remove"><X className="h-3 w-3" /></button>
          </span>
        ))}
        <input className="min-w-40 flex-1 bg-transparent py-1 text-sm outline-none" value={raw}
          onChange={(e) => setRaw(e.target.value)}
          onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => { setFocus(false); if (raw.trim()) add(raw); }, 150)}
          onKeyDown={(e) => {
            if (["Enter", ",", ";", "Tab"].includes(e.key) && raw.trim()) { e.preventDefault(); add(raw); }
            else if (e.key === "Backspace" && !raw && value.length) onChange(value.slice(0, -1));
          }}
          placeholder={value.length ? "" : fr ? "Rechercher un contact ou saisir une adresse…" : "Search a contact or type an address…"} />
      </div>
      {focus && q.length >= 2 && results.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-md border border-border bg-popover shadow-md">
          {results.map((c) => (
            <li key={c.id}>
              <button type="button" className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-muted"
                onMouseDown={(e) => { e.preventDefault(); add(c.email); }}>
                <span className="font-medium">{[c.first_name, c.last_name].filter(Boolean).join(" ") || c.email}</span>
                <span className="text-xs text-muted-foreground">{c.email}{c.tags?.length ? ` · ${c.tags.slice(0, 2).join(", ")}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ComposeEmail({ fr, open, onOpenChange, to: initialTo = "", contactId, mailboxes }: {
  fr: boolean; open: boolean; onOpenChange: (o: boolean) => void; to?: string; contactId?: string; mailboxes: Mb[];
}) {
  const qc = useQueryClient();
  const send = useServerFn(sendContactEmail);
  const [to, setTo] = useState<string[]>(initialTo ? [initialTo] : []);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [mailboxId, setMailboxId] = useState("");
  const [editorKey, setEditorKey] = useState(0);
  useEffect(() => { if (open) setTo(initialTo ? [initialTo.toLowerCase()] : []); }, [open, initialTo]);
  const plain = body.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  const m = useMutation({
    mutationFn: () => send({ data: {
      to: to[0]!, extraTo: to.slice(1), cc, bcc, subject, body,
      attachments: files.map((f) => ({ name: f.name, path: f.path, ...(f.type ? { type: f.type } : {}) })),
      ...(mailboxId ? { mailboxId } : {}), ...(contactId && to.length === 1 ? { contactId } : {}),
    } }),
    onSuccess: () => {
      toast.success(fr ? "Email envoyé" : "Email sent");
      setSubject(""); setBody(""); setFiles([]); setCc([]); setBcc([]); setEditorKey((k) => k + 1); onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["mail"] });
    },
    onError: (e) => { toast.error((e as Error).message); qc.invalidateQueries({ queryKey: ["mail"] }); },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{fr ? "Nouvel email" : "New email"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-muted-foreground">{fr ? "Depuis" : "From"}</span>
            <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}>
              <option value="">{fr ? "Boîte par défaut" : "Default mailbox"}</option>
              {mailboxes.map((b) => <option key={b.id} value={b.id}>{b.label} — {b.from_email}</option>)}
            </select>
          </label>
          <div className="flex items-start gap-2">
            <div className="flex-1"><RecipientField fr={fr} label={fr ? "À" : "To"} value={to} onChange={setTo} /></div>
            {!showCc && <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setShowCc(true)}>{fr ? "Cc / Cci" : "Cc / Bcc"}</Button>}
          </div>
          {showCc && <>
            <RecipientField fr={fr} label="Cc" value={cc} onChange={setCc} />
            <RecipientField fr={fr} label={fr ? "Cci" : "Bcc"} value={bcc} onChange={setBcc} />
          </>}
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={fr ? "Objet" : "Subject"} />
          <ClassicEditor key={editorKey} html={body} onChange={setBody} locale={fr ? "fr" : "en"} />
          <Attachments items={files} onChange={setFiles} locale={fr ? "fr" : "en"} />
          <Button disabled={!to.length || !subject.trim() || !plain || m.isPending} onClick={() => m.mutate()}>
            {m.isPending ? "…" : fr ? "Envoyer" : "Send"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const STATUS_LABEL: Record<string, [string, string]> = {
  sent: ["Envoyé", "Sent"], delivered: ["Délivré", "Delivered"], opened: ["Ouvert", "Opened"], clicked: ["Cliqué", "Clicked"],
  failed: ["Échec", "Failed"], bounced: ["Rejeté", "Bounced"], complained: ["Signalé spam", "Spam report"], received: ["Reçu", "Received"],
};
function StatusBadges({ fr, item }: { fr: boolean; item: { status: string; track?: { delivered: string | null; opened: string | null; clicked: string | null; bounced: string | null } | undefined } }) {
  const lbl = (k: string) => (STATUS_LABEL[k] ? STATUS_LABEL[k][fr ? 0 : 1] : k);
  const t = item.track;
  if (!t) return <Badge variant={item.status === "failed" ? "destructive" : "outline"}>{lbl(item.status)}</Badge>;
  if (item.status === "failed" || t.bounced) return <Badge variant="destructive">{lbl(item.status)}</Badge>;
  return (
    <span className="flex shrink-0 gap-1">
      <Badge variant={t.delivered ? "secondary" : "outline"}>{lbl(t.delivered ? "delivered" : "sent")}</Badge>
      {t.opened && <Badge variant="secondary">{lbl("opened")}</Badge>}
      {t.clicked && <Badge>{lbl("clicked")}</Badge>}
    </span>
  );
}

export function MailCenter({ fr, contactId, email, title }: { fr: boolean; contactId?: string; email?: string; title?: string }) {
  const list = useServerFn(listMailMessages);
  const [raw, setRaw] = useState("");
  const [q, setQ] = useState("");
  const [direction, setDirection] = useState<"all" | "in" | "out">("all");
  const [mailboxId, setMailboxId] = useState("");
  const [page, setPage] = useState(0);
  const [compose, setCompose] = useState(false);
  const [openMsg, setOpenMsg] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(raw); setPage(0); }, 300); return () => clearTimeout(t); }, [raw]);

  const { data } = useQuery({
    queryKey: ["mail", contactId, email, q, direction, mailboxId, page],
    queryFn: () => list({ data: { q, direction, mailboxId, page, ...(contactId ? { contactId } : {}), ...(email ? { email } : {}) } }),
    placeholderData: keepPreviousData,
  });

  type Item = { key: string; dir: "in" | "out"; kind: "mail" | "campaign"; who: string; from: string; subject: string; date: string; status: string; html?: string | null; text?: string | null; error?: string | null; extra?: string; track?: { delivered: string | null; opened: string | null; clicked: string | null; bounced: string | null; opens: number; clicks: number } };
  const items: Item[] = [
    ...(data?.rows ?? []).map((r) => ({
      key: r.id, dir: r.direction as "in" | "out", kind: "mail" as const, who: r.direction === "in" ? r.from_email : r.to_email,
      from: r.from_email, subject: r.subject, date: r.created_at, status: r.status, html: r.body_html, text: r.body_text, error: r.error,
      extra: r.source === "inbound" || r.source === "imap" ? (r.direction === "out" ? (fr ? "envoyé hors de l'app (Orfeo, webmail…)" : "sent outside the app") : fr ? "reçu" : "received") : r.source === "form" ? (fr ? "email automatique du formulaire" : "form auto-reply") : fr ? "envoyé depuis l'app" : "sent from app",
      ...((r.source === "app" || r.source === "form") ? { track: { delivered: r.delivered_at, opened: r.opened_at, clicked: r.clicked_at, bounced: r.bounced_at, opens: r.opens_count, clicks: r.clicks_count } } : {}),
    })),
    ...(data?.campaigns ?? []).map((c) => ({
      key: `c-${c.id}`, dir: "out" as const, kind: "campaign" as const, who: c.email, from: "", subject: c.subject, date: c.sent_at ?? "",
      status: c.clicked_at ? "clicked" : c.opened_at ? "opened" : c.status, extra: `${fr ? "Campagne" : "Campaign"} : ${c.name}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const current = items.find((i) => i.key === openMsg);
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 50)));

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{title ?? (fr ? "Emails entrants et sortants" : "Incoming & outgoing email")}</CardTitle>
          <Button size="sm" onClick={() => setCompose(true)}><PenSquare className="mr-1 h-4 w-4" />{fr ? "Écrire un email" : "Write email"}</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={fr ? "Rechercher objet, adresse, texte…" : "Search subject, address, text…"} />
          </div>
          {(["all", "in", "out"] as const).map((d) => (
            <Button key={d} size="sm" variant={direction === d ? "default" : "outline"} onClick={() => { setDirection(d); setPage(0); }}>
              {d === "all" ? (fr ? "Tous" : "All") : d === "in" ? (fr ? "Reçus" : "Received") : fr ? "Envoyés" : "Sent"}
            </Button>
          ))}
          {!contactId && (
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={mailboxId} onChange={(e) => { setMailboxId(e.target.value); setPage(0); }}>
              <option value="">{fr ? "Toutes les boîtes" : "All mailboxes"}</option>
              {(data?.mailboxes ?? []).map((b) => <option key={b.id} value={b.id}>{b.from_email}</option>)}
            </select>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{fr ? "Aucun email pour l'instant." : "No email yet."}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {items.map((i) => (
              <li key={i.key}>
                <button className="flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-muted/50" onClick={() => setOpenMsg(i.key)}>
                  {i.kind === "campaign" ? <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    : i.dir === "in" ? <ArrowDownLeft className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    : <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm"><span className="font-medium">{i.who}</span> · {i.subject || (fr ? "(sans objet)" : "(no subject)")}</p>
                    <p className="truncate text-xs text-muted-foreground">{i.extra}{i.from && i.dir === "out" ? ` · ${fr ? "depuis" : "from"} ${i.from}` : ""}{i.error ? ` · ${i.error}` : ""}</p>
                  </div>
                  <StatusBadges fr={fr} item={i} />
                  <span className="shrink-0 text-xs text-muted-foreground">{i.date ? new Date(i.date).toLocaleString(fr ? "fr" : "en") : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{fr ? "Précédent" : "Previous"}</Button>
            <span className="text-sm text-muted-foreground">{page + 1} / {pages}</span>
            <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{fr ? "Suivant" : "Next"}</Button>
          </div>
        )}
      </CardContent>

      <Dialog open={!!current} onOpenChange={(o) => !o && setOpenMsg(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>{current?.subject || (fr ? "(sans objet)" : "(no subject)")}</DialogTitle></DialogHeader>
          {current && (
            <div className="space-y-2 text-sm">
              <p className="text-muted-foreground">{current.dir === "in" ? `${fr ? "De" : "From"} ${current.who}` : `${fr ? "À" : "To"} ${current.who}${current.from ? ` · ${fr ? "depuis" : "from"} ${current.from}` : ""}`} · {new Date(current.date).toLocaleString(fr ? "fr" : "en")}</p>
              {current.track && <p className="text-xs text-muted-foreground">
                {fr ? "Délivré" : "Delivered"} : {current.track.delivered ? new Date(current.track.delivered).toLocaleString(fr ? "fr" : "en") : "—"} ·{" "}
                {fr ? "Ouvert" : "Opened"} : {current.track.opened ? `${new Date(current.track.opened).toLocaleString(fr ? "fr" : "en")} (${current.track.opens}×)` : (fr ? "non" : "no")} ·{" "}
                {fr ? "Cliqué" : "Clicked"} : {current.track.clicked ? `${new Date(current.track.clicked).toLocaleString(fr ? "fr" : "en")} (${current.track.clicks}×)` : (fr ? "non" : "no")}
              </p>}
              {current.html ? (
                <iframe title="email" sandbox="" srcDoc={current.html} className="h-[60vh] w-full rounded-md border border-border bg-background" />
              ) : current.text ? (
                <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md border border-border p-3">{current.text}</pre>
              ) : (
                <p className="text-muted-foreground">{current.extra}</p>
              )}
              {current.dir === "in" && (
                <Button size="sm" onClick={() => { setOpenMsg(null); setCompose(true); }}>{fr ? "Répondre" : "Reply"}</Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ComposeEmail fr={fr} open={compose} onOpenChange={setCompose} to={current?.dir === "in" ? current.who : email ?? ""} {...(contactId ? { contactId } : {})} mailboxes={data?.mailboxes ?? []} />
    </Card>
  );
}
