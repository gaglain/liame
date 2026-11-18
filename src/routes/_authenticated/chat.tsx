import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { TeamChat } from "@/components/TeamChat";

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

function Chat() {
  const { locale } = useI18n();
  return (
    <AppShell>
      <Card className="h-[calc(100vh-9rem)] min-h-[28rem] overflow-hidden p-0">
        <TeamChat fr={locale === "fr"} />
      </Card>
    </AppShell>
  );
}
