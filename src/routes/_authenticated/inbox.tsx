import { publicOrigin } from "@/lib/public-url";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { MailCenter } from "@/components/MailCenter";
import { ImapCard } from "@/components/email/ImapCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { listMailMessages } from "@/lib/mail.functions";

export const Route = createFileRoute("/_authenticated/inbox")({
  head: () => ({
    meta: [
      { title: "Messagerie — Liame" },
      { name: "description", content: "Tous vos emails entrants et sortants, avec envoi individuel à chaque contact." },
      { property: "og:title", content: "Messagerie — Liame" },
      { property: "og:description", content: "Emails entrants et sortants réunis au même endroit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InboxPage,
});

function InboxPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const list = useServerFn(listMailMessages);
  const { data } = useQuery({ queryKey: ["mail", "boxes"], queryFn: () => list({ data: { includeCampaigns: false } }) });
  const origin = publicOrigin();

  return (
    <AppShell>
      <h1 className="text-2xl font-semibold">{fr ? "Messagerie" : "Mailbox"}</h1>
      <MailCenter fr={fr} />
      <ImapCard fr={fr} />
      <Card>
        <CardHeader><CardTitle className="text-base">{fr ? "Recevoir les emails dans l'app" : "Receive email in the app"}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            {fr
              ? "Pour voir ici les réponses de vos contacts et les emails envoyés depuis Orfeo, Gmail ou ailleurs, utilisez l'adresse de réception de chaque boîte : collez-la dans la réception d'emails de votre fournisseur (Brevo, Mailgun, SendGrid…), ou dans une règle de transfert. Les messages envoyés depuis votre propre adresse sont rangés dans « Envoyés », les autres dans « Reçus ». Ils sont reliés automatiquement à la fiche du contact."
              : "To see replies and emails sent from Orfeo, Gmail or elsewhere, paste each mailbox's receiving address into your provider's inbound settings or a forwarding rule. Messages from your own address go to Sent, others to Received, and are linked to the contact automatically."}
          </p>
          <p className="text-muted-foreground">
            {fr
              ? "Avec Resend : dans votre compte Resend, ouvrez « Webhooks », ajoutez l'adresse de réception de votre boîte (ci-dessous) et cochez les événements « email.received », « email.delivered », « email.bounced » (statut délivré/rejeté). La réception Resend exige aussi un domaine configuré pour la réception (enregistrements MX) dans Resend."
              : "With Resend: in your Resend account, open “Webhooks”, add your mailbox's receiving address (below) and tick “email.received”, “email.delivered” and “email.bounced”. Resend receiving also requires a domain configured for receiving (MX records) in Resend."}
          </p>
          {(data?.mailboxes ?? []).length === 0 && <p>{fr ? "Ajoutez d'abord une boîte d'envoi." : "Add a mailbox first."}</p>}
          {(data?.mailboxes ?? []).map((b) => {
            const url = `${origin}/api/public/inbound/${b.inbound_token ?? ""}`;
            return (
              <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2">
                <span className="font-medium">{b.from_email}</span>
                <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{url}</code>
                <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(url); toast.success(fr ? "Adresse copiée" : "Copied"); }}>{fr ? "Copier" : "Copy"}</Button>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </AppShell>
  );
}
