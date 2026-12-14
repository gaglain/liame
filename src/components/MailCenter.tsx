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
import { listMailMessages, resolveMailTarget, sendContactEmail } from "@/lib/mail.functions";
import { useNavigate } from "@tanstack/react-router";
import { searchCrmContacts } from "@/lib/crm.functions";
import { listQuickTemplates, saveQuickTemplate } from "@/lib/quick-templates.functions";
import { ClassicEditor } from "@/components/email/ClassicEditor";
import { useMySignature } from "@/components/email/SignatureCard";
import { buildSignature } from "@/lib/signature";
import { Attachments, type Attachment } from "@/components/email/Attachments";
import { MailThreadDialog, type ThreadMessage } from "@/components/email/MailThreadDialog";
import { groupMessagesIntoThreads, snippetFromBody } from "@/lib/mail-threads";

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

export type Suggestion = { email: string; name: string };

export function ComposeEmail({ fr, open, onOpenChange, to: initialTo = "", initialSubject = "", initialCc, contactId, mailboxes, suggestions = [] }: {
  fr: boolean; open: boolean; onOpenChange: (o: boolean) => void; to?: string; initialSubject?: string; initialCc?: string[]; contactId?: string; mailboxes: Mb[]; suggestions?: Suggestion[];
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
  useEffect(() => {
    if (!open) return;
    setTo(initialTo ? [initialTo.toLowerCase()] : []);
    if (initialSubject) setSubject(initialSubject);
    if (initialCc && initialCc.length) { setCc(initialCc); setShowCc(true); }
  }, [open, initialTo, initialSubject, initialCc]);
  const sigQ = useMySignature();
  const sig = sigQ.data ? buildSignature(sigQ.data.html, sigQ.data.photo) : "";
  useEffect(() => {
    if (open && sig && !body.includes('data-signature="1"')) { setBody((b) => b + sig); setEditorKey((k) => k + 1); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);
  const fetchTpl = useServerFn(listQuickTemplates);
  const saveTpl = useServerFn(saveQuickTemplate);
  const tplQ = useQuery({ queryKey: ["quick-templates"], queryFn: () => fetchTpl(), enabled: open });
  const [tplFilter, setTplFilter] = useState("");
  const [tplId, setTplId] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplLink, setTplLink] = useState("");
  const tplData = tplQ.data;
  const visibleTpls = (tplData?.templates ?? []).filter((t) => !tplFilter || t.list_id === tplFilter || t.orfeo_record_id === tplFilter);
  const linkLabel = (t: { list_id: string | null; orfeo_record_id: string | null }) =>
    tplData?.lists.find((l) => l.id === t.list_id)?.name ?? tplData?.targets.find((r) => r.id === t.orfeo_record_id)?.label ?? "";
  const applyTpl = (id: string) => {
    setTplId(id);
    const t = tplData?.templates.find((x) => x.id === id);
    if (!t) return;
    setSubject(t.subject); setBody(t.html_body + (t.html_body.includes('data-signature="1"') ? "" : sig)); setFiles(t.attachments); setEditorKey((k) => k + 1);
  };
  const saveM = useMutation({
    mutationFn: () => {
      const isList = tplData?.lists.some((l) => l.id === tplLink);
      return saveTpl({ data: { name: tplName, subject, html: body, attachments: files, listId: isList ? tplLink : null, orfeoRecordId: tplLink && !isList ? tplLink : null } });
    },
    onSuccess: (r) => { toast.success(fr ? "Modèle enregistré" : "Template saved"); setSaveOpen(false); setTplId(r.id); qc.invalidateQueries({ queryKey: ["quick-templates"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const linkOptions = (
    <>
      {(tplData?.lists.length ?? 0) > 0 && <optgroup label={fr ? "Listes de diffusion" : "Mailing lists"}>{tplData!.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}
      {[["spectacle", fr ? "Spectacles" : "Shows"], ["ensemble", fr ? "Artistes / ensembles" : "Artists"]].map(([k, lbl]) => {
        const items = (tplData?.targets ?? []).filter((r) => r.kind === k);
        return items.length ? <optgroup key={k} label={lbl}>{items.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</optgroup> : null;
      })}
    </>
  );
  const freeSuggestions = suggestions.filter((x) => !to.includes(x.email) && !cc.includes(x.email) && !bcc.includes(x.email));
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
          {freeSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <span className="text-muted-foreground">{fr ? "Même structure :" : "Same organisation:"}</span>
              {freeSuggestions.map((x) => (
                <span key={x.email} className="inline-flex items-center overflow-hidden rounded border border-border">
                  <button type="button" className="px-2 py-0.5 hover:bg-muted" title={x.email} onClick={() => setTo([...to, x.email])}>+ {x.name !== x.email ? `${x.name} · ` : ""}{x.email}</button>
                  <button type="button" className="border-l border-border px-1.5 py-0.5 text-muted-foreground hover:bg-muted" onClick={() => { setShowCc(true); setCc([...cc, x.email]); }}>Cc</button>
                </span>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <select aria-label={fr ? "Filtrer les modèles" : "Filter templates"} className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={tplFilter} onChange={(e) => setTplFilter(e.target.value)}>
              <option value="">{fr ? "Tous les modèles" : "All templates"}</option>
              {linkOptions}
            </select>
            <select aria-label={fr ? "Modèle" : "Template"} className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={tplId} onChange={(e) => applyTpl(e.target.value)}>
              <option value="">{fr ? `Choisir un modèle (${visibleTpls.length})` : `Pick a template (${visibleTpls.length})`}</option>
              {visibleTpls.map((t) => <option key={t.id} value={t.id}>{t.name}{linkLabel(t) ? ` — ${linkLabel(t)}` : ""}{t.attachments.length ? ` · 📎${t.attachments.length}` : ""}</option>)}
            </select>
          </div>
          {showCc && <>
            <RecipientField fr={fr} label="Cc" value={cc} onChange={setCc} />
            <RecipientField fr={fr} label={fr ? "Cci" : "Bcc"} value={bcc} onChange={setBcc} />
          </>}
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={fr ? "Objet" : "Subject"} />
          <ClassicEditor key={editorKey} html={body} onChange={setBody} locale={fr ? "fr" : "en"} />
          <Attachments items={files} onChange={setFiles} locale={fr ? "fr" : "en"} />
          {saveOpen && (
            <div className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_1fr_auto]">
              <Input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder={fr ? "Nom du modèle" : "Template name"} />
              <select aria-label={fr ? "Rattacher à" : "Link to"} className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={tplLink} onChange={(e) => setTplLink(e.target.value)}>
                <option value="">{fr ? "Sans rattachement" : "Not linked"}</option>
                {linkOptions}
              </select>
              <Button type="button" disabled={!tplName.trim() || saveM.isPending} onClick={() => saveM.mutate()}>{fr ? "Enregistrer" : "Save"}</Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button disabled={!to.length || !subject.trim() || !plain || m.isPending} onClick={() => m.mutate()}>
              {m.isPending ? "…" : fr ? "Envoyer" : "Send"}
            </Button>
            <Button type="button" variant="outline" disabled={!plain} onClick={() => { setTplName(subject); setTplLink(tplFilter); setSaveOpen((v) => !v); }}>
              {fr ? "Enregistrer comme modèle" : "Save as template"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const STATUS_LABEL: Record<string, [string, string]> = {
  sent: ["Envoyé", "Sent"], delivered: ["Délivré", "Delivered"], opened: ["Ouvert", "Opened"], clicked: ["Cliqué", "Clicked"],
  failed: ["Échec", "Failed"], bounced: ["Rejeté", "Bounced"], complained: ["Signalé spam", "Spam report"], received: ["Reçu", "Received"],
};
type Track = { opened: string | null; clicked: string | null; opens: number; clicks: number; links: [string, number][] };
/** Prospect interest from one email: clicks weigh more than opens, repeated activity raises the score. */
export function interestScore(t: { opens: number; clicks: number; links: [string, number][] }) {
  return Math.min(100, (t.opens > 0 ? 20 : 0) + Math.min(t.opens - 1, 5) * 4 * Number(t.opens > 0) + (t.clicks > 0 ? 40 : 0) + Math.min(t.clicks - 1, 5) * 4 * Number(t.clicks > 0) + Math.min(t.links.length, 4) * 5);
}
function interestLabel(score: number, fr: boolean): [string, "default" | "secondary" | "outline"] {
  if (score >= 60) return [fr ? "🔥 Chaud" : "🔥 Hot", "default"];
  if (score >= 20) return [fr ? "Tiède" : "Warm", "secondary"];
  return [fr ? "Froid" : "Cold", "outline"];
}
function InterestBadge({ fr, t }: { fr: boolean; t: Track }) {
  const [l, v] = interestLabel(interestScore(t), fr);
  return <Badge variant={v} className="shrink-0">{l}</Badge>;
}
function TrackReport({ fr, t }: { fr: boolean; t: Track }) {
  const score = interestScore(t);
  const [l, v] = interestLabel(score, fr);
  const d = (x: string | null) => x ? new Date(x).toLocaleString(fr ? "fr" : "en") : "—";
  return (
    <div className="rounded-md border border-border bg-muted/30 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <span className="font-medium">{fr ? "Rapport" : "Report"}</span>
        <span>{fr ? "Ouvertures" : "Opens"} : <b>{t.opens}</b></span>
        <span>{fr ? "Clics" : "Clicks"} : <b>{t.clicks}</b></span>
        <span className="text-xs text-muted-foreground">{fr ? "1re ouverture" : "First open"} {d(t.opened)} · {fr ? "1er clic" : "First click"} {d(t.clicked)}</span>
        <Badge variant={v}>{l} · {score}/100</Badge>
      </div>
      {t.links.length ? (
        <table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="py-1">{fr ? "Lien cliqué" : "Link"}</th><th className="w-16 text-right">{fr ? "Clics" : "Clicks"}</th></tr></thead>
          <tbody>{t.links.map(([u, n]) => <tr key={u} className="border-t border-border"><td className="max-w-0 truncate py-1"><a href={u} target="_blank" rel="noreferrer" className="text-primary underline">{u}</a></td><td className="text-right font-medium">{n}</td></tr>)}</tbody></table>
      ) : <p className="text-xs text-muted-foreground">{t.clicks ? (fr ? "Clics enregistrés avant le détail par lien." : "Clicks recorded before per-link detail.") : (fr ? "Aucun lien cliqué pour l'instant." : "No link clicked yet.")}</p>}
    </div>
  );
}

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

export function MailCenter({ fr, contactId, email, title, suggestions, openMessageId }: { fr: boolean; contactId?: string; email?: string; title?: string; suggestions?: Suggestion[]; openMessageId?: string }) {
  const navigate = useNavigate();
  const resolveTarget = useServerFn(resolveMailTarget);
  const [autoOpened, setAutoOpened] = useState<string | null>(null);
  const list = useServerFn(listMailMessages);
  const [raw, setRaw] = useState("");
  const [q, setQ] = useState("");
  const [direction, setDirection] = useState<"all" | "in" | "out">("all");
  const [mailboxId, setMailboxId] = useState("");
  const [page, setPage] = useState(0);
  const [compose, setCompose] = useState(false);
  const [replyDraft, setReplyDraft] = useState<{ to: string; subject: string; cc?: string[] } | null>(null);
  const [openThreadKey, setOpenThreadKey] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setQ(raw); setPage(0); }, 300); return () => clearTimeout(t); }, [raw]);

  const { data } = useQuery({
    queryKey: ["mail", contactId, email, q, direction, mailboxId, page],
    queryFn: () => list({ data: { q, direction, mailboxId, page, ...(contactId ? { contactId } : {}), ...(email ? { email } : {}) } }),
    placeholderData: keepPreviousData,
  });

  const items: ThreadMessage[] = [
    ...(data?.rows ?? []).map((r) => ({
      key: r.id, dir: r.direction as "in" | "out", kind: "mail" as const, who: r.direction === "in" ? r.from_email : r.to_email,
      from: r.from_email, fromName: r.from_name, to: r.to_email, cc: r.cc, subject: r.subject, date: r.created_at, status: r.status, html: r.body_html, text: r.body_text, error: r.error,
      extra: r.source === "inbound" || r.source === "imap" ? (r.direction === "out" ? (fr ? "envoyé hors de l'app (Orfeo, webmail…)" : "sent outside the app") : fr ? "reçu" : "received") : r.source === "form" ? (fr ? "email automatique du formulaire" : "form auto-reply") : fr ? "envoyé depuis l'app" : "sent from app",
      ...((r.source === "app" || r.source === "form") ? { track: { delivered: r.delivered_at, opened: r.opened_at, clicked: r.clicked_at, bounced: r.bounced_at, opens: r.opens_count, clicks: r.clicks_count, links: Object.entries((r.link_clicks ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]) } } : {}),
    })),
    ...(data?.campaigns ?? []).map((c) => ({
      key: `c-${c.id}`, dir: "out" as const, kind: "campaign" as const, who: c.email, from: "", subject: c.subject, date: c.sent_at ?? "",
      status: c.clicked_at ? "clicked" : c.opened_at ? "opened" : c.status, extra: `${fr ? "Campagne" : "Campaign"} : ${c.name}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const threads = groupMessagesIntoThreads(items);
  const activeThread = threads.find((t) => t.threadKey === openThreadKey);
  useEffect(() => {
    if (!openMessageId || autoOpened === openMessageId) return;
    const t = threads.find((th) => th.items.some((m) => m.key === openMessageId));
    if (t) { setAutoOpened(openMessageId); setOpenThreadKey(t.threadKey); }
  }, [openMessageId, autoOpened, threads]);
  const openThread = async (t: (typeof threads)[number]) => {
    if (contactId) { setOpenThreadKey(t.threadKey); return; }
    const mail = t.items.find((m) => m.kind === "mail" && m.dir === "in") ?? t.items.find((m) => m.kind === "mail");
    try {
      const r = mail ? await resolveTarget({ data: { messageId: mail.key } }) : await resolveTarget({ data: { email: t.latest.who } });
      if (r.contactId) {
        const target = r.messageId ?? mail?.key;
        navigate({ to: "/contact/$id", params: { id: r.contactId }, search: target ? { mail: target } : {} });
        return;
      }
    } catch { /* fall back to the dialog */ }
    setOpenThreadKey(t.threadKey);
  };
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 50)));

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{title ?? (fr ? "Emails entrants et sortants" : "Incoming & outgoing email")}</CardTitle>
          <Button size="sm" onClick={() => { setReplyDraft(null); setCompose(true); }}><PenSquare className="mr-1 h-4 w-4" />{fr ? "Écrire un email" : "Write email"}</Button>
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
        {threads.length === 0 ? (
          <p className="text-sm text-muted-foreground">{fr ? "Aucun email pour l'instant." : "No email yet."}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {threads.map((t) => {
              const i = t.latest;
              const snippet = snippetFromBody(i.text, i.html, 95);
              const participantText = t.participants.slice(0, 2).join(", ") + (t.participants.length > 2 ? ` +${t.participants.length - 2}` : "");
              return (
                <li key={t.threadKey}>
                  <button className="flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50" onClick={() => void openThread(t)}>
                    {i.kind === "campaign" ? <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      : i.dir === "in" ? <ArrowDownLeft className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      : <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">{participantText || i.who}</span>
                        {t.items.length > 1 && (
                          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">
                            {t.items.length}
                          </span>
                        )}
                        <span className="truncate text-sm text-foreground/90">— {t.baseSubject || (fr ? "(sans objet)" : "(no subject)")}</span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {snippet || i.extra}
                        {i.error ? ` · ${i.error}` : ""}
                      </p>
                    </div>
                    <StatusBadges fr={fr} item={i} />
                    {i.track && <InterestBadge fr={fr} t={i.track} />}
                    <span className="shrink-0 text-xs text-muted-foreground">{i.date ? new Date(i.date).toLocaleString(fr ? "fr" : "en") : ""}</span>
                  </button>
                </li>
              );
            })}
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

      <MailThreadDialog
        fr={fr}
        open={!!activeThread}
        onOpenChange={(o) => !o && setOpenThreadKey(null)}
        initialMessages={activeThread?.items ?? []}
        subject={activeThread?.baseSubject ?? ""}
        {...(contactId ? { contactId } : {})}
        {...(email ? { email } : {})}
        onReply={(target) => {
          setOpenThreadKey(null);
          const own = new Set((data?.mailboxes ?? []).map((b) => b.from_email.toLowerCase()));
          setReplyDraft({ ...target, ...(target.cc ? { cc: target.cc.filter((x) => !own.has(x)) } : {}) });
          setCompose(true);
        }}
        renderStatus={(m) => <StatusBadges fr={fr} item={m} />}
        renderTrackReport={(t) => <TrackReport fr={fr} t={t} />}
      />
      <ComposeEmail
        fr={fr}
        open={compose}
        onOpenChange={(o) => {
          setCompose(o);
          if (!o) setReplyDraft(null);
        }}
        to={replyDraft?.to ?? email ?? ""}
        initialSubject={replyDraft?.subject ?? ""}
        {...(replyDraft?.cc ? { initialCc: replyDraft.cc } : {})}
        {...(contactId ? { contactId } : {})}
        mailboxes={data?.mailboxes ?? []}
        suggestions={suggestions ?? []}
      />
    </Card>
  );
}
