import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { IntegrationsCard } from "@/components/email/IntegrationsCard";
import { ProviderKeysCard } from "@/components/ProviderKeysCard";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/keys")({
  head: () => ({
    meta: [
      { title: "Clés API : Orfeo, suivi et enrichissement — Inboxly" },
      {
        name: "description",
        content:
          "Gérez au même endroit votre clé Orfeo, vos clés d'API de suivi et vos clés de fournisseurs d'enrichissement, avec un bouton de test pour chacune.",
      },
      { property: "og:title", content: "Gestion des clés API — Inboxly" },
      {
        property: "og:description",
        content: "Orfeo, clés de suivi et fournisseurs d'enrichissement, testables en un clic.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Keys,
});

function Keys() {
  const { locale, t } = useI18n();

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{t("keys_title")}</h1>
        <p className="text-sm text-muted-foreground">{t("keys_sub")}</p>
      </header>
      <IntegrationsCard locale={locale} />
      <ProviderKeysCard locale={locale} />
    </AppShell>
  );
}
