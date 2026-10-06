import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { getPublicBranding, DEFAULT_BRANDING, type Branding } from "@/lib/branding.functions";

export const Route = createFileRoute("/")({
  loader: async (): Promise<Branding> => {
    try {
      return await getPublicBranding();
    } catch {
      // Network hiccup (e.g. reload during a request): keep the page visible.
      return DEFAULT_BRANDING;
    }
  },
  head: ({ loaderData }) => {
    const branding = loaderData ?? DEFAULT_BRANDING;
    const name = branding.appName;
    return {
      meta: [
        { title: `${name} — Vérification d'emails, délivrabilité et CRM` },
        {
          name: "description",
          content:
            "Vérifiez vos listes email, obtenez un score de qualité 0-100 par contact et gardez vos bases propres. Gratuit et illimité.",
        },
        { name: "robots", content: "noindex, nofollow" },
        { property: "og:title", content: `${name} — Vérification d'emails et CRM` },
        {
          property: "og:description",
          content:
            "Plateforme emailing tout-en-un : vérification d'adresses, score de qualité par contact, CRM. Gratuit et illimité.",
        },
        { property: "og:type", content: "website" },
        { property: "og:url", content: "https://liame.gaglain.fr/" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: "https://liame.gaglain.fr/" }],
    };
  },
  component: Landing,
});

function Landing() {
  const { t, locale, setLocale } = useI18n();
  const branding = Route.useLoaderData();

  const features = [
    { title: t("f1_t"), desc: t("f1_d") },
    { title: t("f2_t"), desc: t("f2_d") },
    { title: t("f3_t"), desc: t("f3_d") },
    { title: t("f4_t"), desc: t("f4_d") },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/70">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <span className="text-lg font-semibold tracking-tight">{branding.appName}</span>
          <nav className="flex items-center gap-3">
            <a href="#features" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">
              {t("nav_features")}
            </a>
            <button
              onClick={() => setLocale(locale === "fr" ? "en" : "fr")}
              className="rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground"
            >
              {locale === "fr" ? "EN" : "FR"}
            </button>
            <Link to="/auth">
              <Button size="sm">{t("nav_start")}</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="px-4 py-20" style={{ background: "var(--gradient-hero)" }}>
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-primary">{t("hero_kicker")}</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
              {t("hero_title")}
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">{t("hero_sub")}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link to="/auth">
                <Button size="lg">{t("hero_cta")}</Button>
              </Link>
              <a href="#features">
                <Button size="lg" variant="outline">
                  {t("hero_cta2")}
                </Button>
              </a>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl px-4 py-20">
          <div className="grid gap-5 sm:grid-cols-2">
            {features.map((f) => (
              <Card key={f.title} style={{ boxShadow: "var(--shadow-card)" }}>
                <CardContent className="pt-6">
                  <h2 className="text-lg font-semibold tracking-tight">{f.title}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 py-8">
        <div className="mx-auto max-w-6xl px-4 text-sm text-muted-foreground">
          © {new Date().getFullYear()} {branding.appName}
        </div>
      </footer>
    </div>
  );
}
