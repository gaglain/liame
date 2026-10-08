import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Megaphone, PenSquare, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listMailMessages, sendContactEmail } from "@/lib/mail.functions";

type Mb = { id: string; label: string; from_email: string; provider: string; inbound_token: string | null };

export function ComposeEmail({ fr, open, onOpenChange, to: initialTo = "", contactId, mailboxes }: {
  fr: boolean; open: boolean; onOpenChange: (o: boolean) => void; to?: string; contactId?: string; mailboxes: Mb[];
}) {
  const qc = useQueryClient();
  const send = useServerFn(sendContactEmail);
  const [to, setTo] = useState(initialTo);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [mailboxId, setMailboxId] = useState("");
  useEffect(() => { if (open) setTo(initialTo); }, [open, initialTo]);
  const m = useMutation({
    mutationFn: () => send({ data: { to, subject, body, ...(mailboxId ? { mailboxId } : {}), ...(contactId ? { contactId } : {}) } }),
    onSuccess: () => {
      toast.success(fr ? "Email envoyé" : "Email sent");
      setSubject(""); setBody(""); onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["mail"] });
    },
    onError: (e) => { toast.error((e as Error).message); qc.invalidateQueries({ queryKey: ["mail"] }); },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{fr ? "Nouvel email" : "New email"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-muted-foreground">{fr ? "Depuis" : "From"}</span>
            <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}>
              <option value="">{fr ? "Boîte par défaut" : "Default mailbox"}</option>
              {mailboxes.map((b) => <option key={b.id} value={b.id}>{b.label} — {b.from_email}</option>)}
            </select>
          </label>
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder={fr ? "Destinataire" : "To"} />
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={fr ? "Objet" : "Subject"} />
          <Textarea rows={10} value={body} onChange={(e) => setBody(e.target.value)} placeholder={fr ? "Votre message…" : "Your message…"} />
          <Button disabled={!to || !subject.trim() || !body.trim() || m.isPending} onClick={() => m.mutate()}>
            {m.isPending ? "…" : fr ? "Envoyer" : "Send"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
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

  type Item = { key: string; dir: "in" | "out"; kind: "mail" | "campaign"; who: string; from: string; subject: string; date: string; status: string; html?: string | null; text?: string | null; error?: string | null; extra?: string };
  const items: Item[] = [
    ...(data?.rows ?? []).map((r) => ({
      key: r.id, dir: r.direction as "in" | "out", kind: "mail" as const, who: r.direction === "in" ? r.from_email : r.to_email,
      from: r.from_email, subject: r.subject, date: r.created_at, status: r.status, html: r.body_html, text: r.body_text, error: r.error,
      extra: r.source === "inbound" ? (fr ? "copie reçue" : "received copy") : fr ? "envoyé depuis l'app" : "sent from app",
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
                  <Badge variant={i.status === "failed" ? "destructive" : "outline"}>{i.status}</Badge>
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
