import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Link2, ListTodo, Mail, MousePointerClick, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n";
import { getLinkClickTracking } from "@/lib/link-clicks.functions";
import { LinkClickBatchEmailDialog } from "@/components/LinkClickBatchEmailDialog";
import { LinkClickBatchTaskDialog } from "@/components/LinkClickBatchTaskDialog";

export const Route = createFileRoute("/_authenticated/link-clicks")({
  validateSearch: (search: Record<string, unknown>): { url?: string } => typeof search["url"] === "string" && search["url"] ? { url: search["url"] } : {},
  head: () => ({ meta: [
    { title: "Clics par lien — Liame" },
    { name: "description", content: "Contacts ayant cliqué chaque lien, avec relances individuelles et création groupée de tâches Orfeo." },
    { property: "og:title", content: "Clics par lien — Liame" },
    { property: "og:description", content: "Suivez chaque lien cliqué et agissez sur les contacts concernés." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: LinkClicksPage,
});

function LinkClicksPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const initialSearch = Route.useSearch();
  const fetchTracking = useServerFn(getLinkClickTracking);
  const { data, isLoading, error } = useQuery({ queryKey: ["link-click-tracking"], queryFn: () => fetchTracking() });
  const [selectedUrl, setSelectedUrl] = useState(initialSearch.url ?? "");
  const [linkSearch, setLinkSearch] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [emailOpen, setEmailOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);

  const links = useMemo(() => data?.links ?? [], [data]);
  useEffect(() => {
    if (!selectedUrl && links[0]) setSelectedUrl(links[0].url);
  }, [links, selectedUrl]);
  const visibleLinks = links.filter((link) => !linkSearch.trim() || link.url.toLowerCase().includes(linkSearch.trim().toLowerCase()));
  const selectedLink = links.find((link) => link.url === selectedUrl) ?? visibleLinks[0] ?? null;
  const visibleContacts = (selectedLink?.contacts ?? []).filter((contact) => {
    const haystack = `${contact.name} ${contact.email} ${contact.structure} ${contact.sources.join(" ")}`.toLowerCase();
    return !contactSearch.trim() || haystack.includes(contactSearch.trim().toLowerCase());
  });
  const selectedContacts = (selectedLink?.contacts ?? []).filter((contact) => selectedEmails.has(contact.email));
  const allVisibleSelected = visibleContacts.length > 0 && visibleContacts.every((contact) => selectedEmails.has(contact.email));

  const chooseLink = (url: string) => {
    setSelectedUrl(url);
    setSelectedEmails(new Set());
    setContactSearch("");
  };
  const toggleAll = () => {
    setSelectedEmails((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleContacts.forEach((contact) => next.delete(contact.email));
      else visibleContacts.forEach((contact) => next.add(contact.email));
      return next;
    });
  };
  const toggleContact = (email: string) => setSelectedEmails((current) => {
    const next = new Set(current);
    if (next.has(email)) next.delete(email); else next.add(email);
    return next;
  });
  const date = (value: string | null) => value ? new Date(value).toLocaleString(fr ? "fr-FR" : "en-GB", { dateStyle: "short", timeStyle: "short" }) : "—";

  return <AppShell>
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{fr ? "Suivi par lien cliqué" : "Tracking by clicked link"}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{fr ? "Retrouvez tous les contacts ayant cliqué chaque URL, ouvrez leur fiche et agissez en lot." : "See every contact who clicked each URL, open their record and act in batch."}</p>
    </div>

    <div className="grid gap-4 sm:grid-cols-3">
      {[
        { label: fr ? "Liens cliqués" : "Clicked links", value: data?.totals.links ?? 0, icon: Link2 },
        { label: fr ? "Contacts uniques" : "Unique contacts", value: data?.totals.contacts ?? 0, icon: Users },
        { label: fr ? "Clics enregistrés" : "Recorded clicks", value: data?.totals.clicks ?? 0, icon: MousePointerClick },
      ].map((stat) => <Card key={stat.label} style={{ boxShadow: "var(--shadow-card)" }}><CardContent className="flex items-center justify-between pt-6"><div><p className="text-sm text-muted-foreground">{stat.label}</p><p className="mt-1 text-3xl font-semibold">{stat.value}</p></div><stat.icon className="h-6 w-6 text-primary" /></CardContent></Card>)}
    </div>

    {error && <p className="text-sm text-destructive">{error.message}</p>}
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader className="gap-3 sm:flex sm:items-center sm:justify-between"><CardTitle>{fr ? "Liens" : "Links"}</CardTitle><Input value={linkSearch} onChange={(event) => setLinkSearch(event.target.value)} placeholder={fr ? "Rechercher une URL…" : "Search a URL…"} aria-label={fr ? "Rechercher une URL" : "Search a URL"} className="sm:max-w-md" /></CardHeader>
      <CardContent><div className="max-h-80 overflow-auto"><Table><TableHeader><TableRow><TableHead>URL</TableHead><TableHead className="text-right">{fr ? "Contacts" : "Contacts"}</TableHead><TableHead className="text-right">{fr ? "Clics" : "Clicks"}</TableHead><TableHead className="text-right">{fr ? "Action" : "Action"}</TableHead></TableRow></TableHeader><TableBody>
        {visibleLinks.map((link) => <TableRow key={link.url} className={selectedLink?.url === link.url ? "bg-accent/60" : ""}><TableCell className="max-w-xl"><a href={link.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 truncate font-medium text-primary hover:underline"><span className="truncate">{link.url}</span><ExternalLink className="h-3.5 w-3.5 shrink-0" /></a></TableCell><TableCell className="text-right">{link.contacts.length}</TableCell><TableCell className="text-right">{link.clicks}</TableCell><TableCell className="text-right"><Button type="button" size="sm" variant={selectedLink?.url === link.url ? "default" : "outline"} onClick={() => chooseLink(link.url)}>{fr ? "Voir les contacts" : "View contacts"}</Button></TableCell></TableRow>)}
        {!visibleLinks.length && <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">{isLoading ? (fr ? "Chargement…" : "Loading…") : (fr ? "Aucun clic détaillé par lien pour le moment." : "No per-link click details yet.")}</TableCell></TableRow>}
      </TableBody></Table></div></CardContent>
    </Card>

    {selectedLink && <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader className="gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><CardTitle>{fr ? "Contacts ayant cliqué" : "Contacts who clicked"}</CardTitle><a href={selectedLink.url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-sm text-primary hover:underline">{selectedLink.url}</a></div><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!selectedContacts.length} onClick={() => setTasksOpen(true)}><ListTodo className="mr-2 h-4 w-4" />{fr ? "Créer des tâches Orfeo" : "Create Orfeo tasks"}</Button><Button type="button" disabled={!selectedContacts.length} onClick={() => setEmailOpen(true)}><Mail className="mr-2 h-4 w-4" />{fr ? "Relancer en emails séparés" : "Send separate follow-ups"}</Button></div></div>
        <div className="flex flex-wrap items-center gap-3"><Input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder={fr ? "Contact, structure ou campagne…" : "Contact, organisation or campaign…"} aria-label={fr ? "Rechercher un contact" : "Search a contact"} className="sm:max-w-sm" />{selectedContacts.length > 0 && <Badge variant="secondary">{fr ? `${selectedContacts.length} sélectionné(s)` : `${selectedContacts.length} selected`}</Badge>}</div>
      </CardHeader>
      <CardContent><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead className="w-12"><Checkbox checked={allVisibleSelected} onCheckedChange={toggleAll} aria-label={fr ? "Sélectionner tous les contacts visibles" : "Select all visible contacts"} /></TableHead><TableHead>{fr ? "Contact" : "Contact"}</TableHead><TableHead>{fr ? "Structure" : "Organisation"}</TableHead><TableHead>{fr ? "Email / campagne" : "Email / campaign"}</TableHead><TableHead className="text-right">{fr ? "Clics" : "Clicks"}</TableHead><TableHead>{fr ? "Premier clic enregistré" : "First recorded click"}</TableHead><TableHead className="text-right">{fr ? "Fiches" : "Records"}</TableHead></TableRow></TableHeader><TableBody>
        {visibleContacts.map((contact) => <TableRow key={contact.email}><TableCell><Checkbox checked={selectedEmails.has(contact.email)} onCheckedChange={() => toggleContact(contact.email)} aria-label={`${fr ? "Sélectionner" : "Select"} ${contact.email}`} /></TableCell><TableCell>{contact.contactId ? <Link to="/contact/$id" params={{ id: contact.contactId }} className="font-medium text-primary hover:underline">{contact.name || contact.email}</Link> : <span className="font-medium">{contact.name || contact.email}</span>}<p className="text-xs text-muted-foreground">{contact.email}</p></TableCell><TableCell>{contact.structure || "—"}</TableCell><TableCell className="max-w-64"><div className="flex flex-wrap gap-1">{contact.sources.map((source) => <Badge key={source} variant="outline" className="font-normal">{source}</Badge>)}</div></TableCell><TableCell className="text-right"><Badge>{contact.clicks}</Badge></TableCell><TableCell className="whitespace-nowrap text-muted-foreground">{date(contact.firstClickedAt)}</TableCell><TableCell className="space-x-2 text-right whitespace-nowrap">{contact.contactId ? <><Button asChild size="sm" variant="outline"><Link to="/contact/$id" params={{ id: contact.contactId }}>{fr ? "Contact" : "Contact"}</Link></Button>{contact.structure && <Button asChild size="sm" variant="secondary"><Link to="/contact/$id" params={{ id: contact.contactId }}>{fr ? "Structure" : "Organisation"}</Link></Button>}</> : <span className="text-xs text-muted-foreground">{fr ? "Hors CRM" : "Not in CRM"}</span>}</TableCell></TableRow>)}
        {!visibleContacts.length && <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">{fr ? "Aucun contact pour cette recherche." : "No contact matches this search."}</TableCell></TableRow>}
      </TableBody></Table></div></CardContent>
    </Card>}

    <LinkClickBatchEmailDialog fr={fr} open={emailOpen} onOpenChange={setEmailOpen} contacts={selectedContacts} />
    <LinkClickBatchTaskDialog fr={fr} open={tasksOpen} onOpenChange={setTasksOpen} contacts={selectedContacts} />
  </AppShell>;
}
