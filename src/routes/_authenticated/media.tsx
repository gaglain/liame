import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MediaLibrary } from "@/components/email/MediaLibrary";
import { DocumentViews } from "@/components/media/DocumentViews";
import { useI18n } from "@/lib/i18n";
import { getLibrary } from "@/lib/library.functions";

export const Route = createFileRoute("/_authenticated/media")({
  head: () => ({
    meta: [
      { title: "Bibliothèque de médias — Liame" },
      { name: "description", content: "Images, PDF et fichiers classés par dossiers, réutilisables dans tous vos emails, avec suivi de lecture des PDF." },
      { property: "og:title", content: "Bibliothèque de médias — Liame" },
      { property: "og:description", content: "Vos fichiers réutilisables partout et le suivi de lecture de vos PDF, page par page." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MediaPage,
});

function MediaPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const fetchLibrary = useServerFn(getLibrary);
  const { data, isLoading, error } = useQuery({ queryKey: ["library"], queryFn: () => fetchLibrary() });

  return (
    <AppShell>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{fr ? "Bibliothèque de médias" : "Media library"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {fr
            ? "Chargez vos images, PDF et fichiers une seule fois : ils sont disponibles dans les campagnes, les emails individuels, les modèles et les pièces jointes."
            : "Upload images, PDFs and files once: they are available in campaigns, single emails, templates and attachments."}
        </p>
      </div>

      <Card>
        <CardContent className="pt-6">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>
          ) : error ? (
            <p className="text-sm text-destructive">{fr ? "La bibliothèque n'a pas pu être chargée." : "The library could not be loaded."}</p>
          ) : (
            <MediaLibrary items={data?.media ?? []} folders={data?.folders ?? []} locale={locale} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{fr ? "Lectures de vos PDF" : "Readings of your PDFs"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Pour suivre un PDF, envoyez-le sous forme de lien : bouton « PDF suivi » dans l'éditeur d'email, ou « Lien suivi » sur le fichier. Un PDF envoyé en pièce jointe ne peut pas être suivi."
              : "To track a PDF, send it as a link: “Tracked PDF” in the email editor, or “Tracked link” on the file. A PDF sent as an attachment cannot be tracked."}
          </p>
        </CardHeader>
        <CardContent>
          <DocumentViews fr={fr} />
        </CardContent>
      </Card>
    </AppShell>
  );
}
