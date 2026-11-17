import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import {
  checkMailboxAuth,
  deleteMailbox,
  getMailboxes,
  saveMailbox,
  setDefaultMailbox,
  testMailbox,
} from "@/lib/mailboxes.functions";

export const Route = createFileRoute("/_authenticated/mailboxes")({
  head: () => ({
    meta: [
      { title: "Boîtes d'envoi : SMTP, test et SPF/DKIM/DMARC — Inboxly" },
      {
        name: "description",
        content:
          "Configurez vos boîtes d'envoi en détail : serveur SMTP, port, compte, mot de passe, test de connexion et vérification SPF, DKIM et DMARC du domaine expéditeur.",
      },
      { property: "og:title", content: "Boîtes d'envoi détaillées — Inboxly" },
      {
        property: "og:description",
        content: "Serveur SMTP, port, identifiants, test de connexion et contrôle SPF/DKIM/DMARC en un clic.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MailboxesPage,
});

const PROVIDERS = [
  { value: "gmail", fr: "Gmail (connecté — sans clé)", en: "Gmail (connected — no key)" },
  { value: "smtp", fr: "SMTP (boîte mail classique)", en: "SMTP (classic mailbox)" },
  { value: "brevo", fr: "Brevo", en: "Brevo" },
  { value: "resend", fr: "Resend", en: "Resend" },
  { value: "sendgrid", fr: "SendGrid", en: "SendGrid" },
  { value: "mailgun", fr: "Mailgun", en: "Mailgun" },
] as const;

type Provider = (typeof PROVIDERS)[number]["value"];

const PORT_HINTS = [
  { port: "587", fr: "587 — STARTTLS (recommandé)", en: "587 — STARTTLS (recommended)" },
  { port: "465", fr: "465 — SSL/TLS", en: "465 — SSL/TLS" },
  { port: "25", fr: "25 — non chiffré", en: "25 — unencrypted" },
  { port: "2525", fr: "2525 — alternatif", en: "2525 — alternative" },
];

type AuthResult = Awaited<ReturnType<typeof checkMailboxAuth>>;

const emptyForm = {
  id: "" as string,
  label: "",
  provider: "smtp" as Provider,
  fromEmail: "",
  fromName: "",
  smtpHost: "",
  smtpPort: "587",
  smtpSecure: true,
  smtpUser: "",
  secret: "",
  isDefault: false,
};

function MailboxesPage() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();

  const fetchMailboxes = useServerFn(getMailboxes);
  const save = useServerFn(saveMailbox);
  const test = useServerFn(testMailbox);
  const remove = useServerFn(deleteMailbox);
  const makeDefault = useServerFn(setDefaultMailbox);
  const checkAuth = useServerFn(checkMailboxAuth);

  const { data, isLoading } = useQuery({ queryKey: ["mailboxes"], queryFn: () => fetchMailboxes() });
  const mailboxes = data?.mailboxes ?? [];
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["mailboxes"] });
  const onError = (e: unknown) => toast.error(e instanceof Error ? e.message : "Error");

  const [form, setForm] = useState(emptyForm);
  const [selector, setSelector] = useState("");
  const [auth, setAuth] = useState<Record<string, AuthResult>>({});

  const isSmtp = form.provider === "smtp";
  const isGmail = form.provider === "gmail";
  const editing = Boolean(form.id);

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          ...(form.id ? { id: form.id } : {}),
          label: form.label.trim(),
          provider: form.provider,
          fromEmail: form.fromEmail.trim(),
          fromName: form.fromName.trim(),
          smtpSecure: form.smtpSecure,
          secret: form.secret,
          isDefault: form.isDefault,
          ...(isSmtp
            ? {
                smtpHost: form.smtpHost.trim(),
                smtpPort: Number(form.smtpPort) || 587,
                smtpUser: form.smtpUser.trim() || form.fromEmail.trim(),
              }
            : {}),
        },
      }),
    onSuccess: () => {
      setForm(emptyForm);
      toast.success(fr ? "Boîte d'envoi enregistrée" : "Sending mailbox saved");
      invalidate();
    },
    onError,
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (result) => {
      if (result.ok) toast.success(fr ? "Connexion réussie" : "Connection successful");
      else toast.error((fr ? "Échec : " : "Failed: ") + (result.detail || "—"));
      invalidate();
    },
    onError,
  });

  const authMutation = useMutation({
    mutationFn: (id: string) => checkAuth({ data: { id, ...(selector.trim() ? { selector: selector.trim() } : {}) } }),
    onSuccess: (result, id) => {
      setAuth((prev) => ({ ...prev, [id]: result }));
      toast.success(fr ? `Domaine vérifié : ${result.score}/100` : `Domain checked: ${result.score}/100`);
    },
    onError,
  });

  const canSave =
    form.fromEmail.includes("@") &&
    (isGmail || editing || form.secret.trim().length > 0) &&
    (!isSmtp || form.smtpHost.trim().length > 0);

  return (
    <AppShell>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{fr ? "Boîtes d'envoi" : "Sending mailboxes"}</h1>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Serveur SMTP, port, compte et mot de passe, test de connexion et contrôle SPF / DKIM / DMARC du domaine expéditeur."
            : "SMTP server, port, account and password, connection test and SPF / DKIM / DMARC check of the sending domain."}
        </p>
      </header>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>
            {editing
              ? fr
                ? "Modifier la boîte d'envoi"
                : "Edit sending mailbox"
              : fr
                ? "Nouvelle boîte d'envoi"
                : "New sending mailbox"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">{fr ? "Type de connexion" : "Connection type"}</span>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value as Provider })}
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {fr ? p.fr : p.en}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">{fr ? "Nom de la boîte" : "Mailbox name"}</span>
              <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">{fr ? "Adresse d'expédition" : "From address"}</span>
              <Input
                placeholder="contact@exemple.com"
                value={form.fromEmail}
                onChange={(e) => setForm({ ...form, fromEmail: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">{fr ? "Nom affiché" : "Display name"}</span>
              <Input value={form.fromName} onChange={(e) => setForm({ ...form, fromName: e.target.value })} />
            </label>

            {isSmtp && (
              <>
                <label className="space-y-1 text-sm">
                  <span className="text-muted-foreground">{fr ? "Serveur SMTP" : "SMTP server"}</span>
                  <Input
                    placeholder="smtp.exemple.com"
                    value={form.smtpHost}
                    onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span className="text-muted-foreground">{fr ? "Port" : "Port"}</span>
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={form.smtpPort}
                    onChange={(e) => setForm({ ...form, smtpPort: e.target.value, smtpSecure: e.target.value !== "25" })}
                  >
                    {PORT_HINTS.map((p) => (
                      <option key={p.port} value={p.port}>
                        {fr ? p.fr : p.en}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-sm">
                  <span className="text-muted-foreground">{fr ? "Compte / identifiant" : "Account / username"}</span>
                  <Input
                    placeholder="contact@exemple.com"
                    value={form.smtpUser}
                    onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
                  />
                </label>
              </>
            )}

            {!isGmail && (
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">
                  {isSmtp ? (fr ? "Mot de passe" : "Password") : fr ? "Clé API" : "API key"}
                  {editing ? (fr ? " (laisser vide pour conserver)" : " (leave empty to keep)") : ""}
                </span>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={form.secret}
                  onChange={(e) => setForm({ ...form, secret: e.target.value })}
                />
              </label>
            )}
            {isGmail && (
              <p className="self-end text-xs text-muted-foreground sm:col-span-2">
                {fr
                  ? "Aucune clé à coller : l'app utilise votre compte Google connecté. L'adresse d'expédition doit être celle du compte connecté. Les emails reçus et envoyés sont relevés automatiquement."
                  : "No key to paste: the app uses your connected Google account. The from address must be the connected account's address. Received and sent emails are pulled automatically."}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {isSmtp && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-border"
                  checked={form.smtpSecure}
                  onChange={(e) => setForm({ ...form, smtpSecure: e.target.checked })}
                />
                {fr ? "Connexion chiffrée (TLS)" : "Encrypted connection (TLS)"}
              </label>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-border"
                checked={form.isDefault}
                onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
              />
              {fr ? "Boîte par défaut" : "Default mailbox"}
            </label>
            <Button disabled={!canSave || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {editing ? (fr ? "Enregistrer" : "Save") : fr ? "Connecter" : "Connect"}
            </Button>
            {editing && (
              <Button variant="ghost" onClick={() => setForm(emptyForm)}>
                {fr ? "Annuler" : "Cancel"}
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {fr
              ? "Le mot de passe est chiffré côté serveur et n'est jamais renvoyé au navigateur."
              : "The password is encrypted server-side and never returned to the browser."}
          </p>
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{fr ? "Mes boîtes d'envoi" : "My sending mailboxes"}</CardTitle>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            {fr ? "Sélecteur DKIM" : "DKIM selector"}
            <Input
              className="h-8 w-40"
              placeholder={fr ? "auto" : "auto"}
              value={selector}
              onChange={(e) => setSelector(e.target.value)}
            />
          </label>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading && <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>}
          {!isLoading && mailboxes.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {fr ? "Aucune boîte d'envoi pour le moment." : "No sending mailbox yet."}
            </p>
          )}
          {mailboxes.map((box) => {
            const result = auth[box.id];
            return (
              <div key={box.id} className="space-y-3 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <p className="font-medium">
                      {box.label || box.from_email}{" "}
                      {box.is_default && (
                        <Badge variant="secondary">{fr ? "par défaut" : "default"}</Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {box.from_email}
                      {" · "}
                      {box.provider === "smtp"
                        ? `SMTP ${box.smtp_host ?? "—"}:${box.smtp_port ?? "—"} · ${box.smtp_user ?? "—"} · ${
                            box.smtp_secure ? "TLS" : fr ? "sans TLS" : "no TLS"
                          }`
                        : box.provider}
                    </p>
                    {box.last_error && <p className="text-xs text-destructive">{box.last_error.slice(0, 200)}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        box.status === "connected" ? "default" : box.status === "error" ? "destructive" : "outline"
                      }
                    >
                      {box.status === "connected"
                        ? fr
                          ? "Connectée"
                          : "Connected"
                        : box.status === "error"
                          ? fr
                            ? "Erreur"
                            : "Error"
                          : fr
                            ? "À tester"
                            : "Untested"}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={testMutation.isPending}
                      onClick={() => testMutation.mutate(box.id)}
                    >
                      {fr ? "Tester la connexion" : "Test connection"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={authMutation.isPending}
                      onClick={() => authMutation.mutate(box.id)}
                    >
                      {fr ? "Vérifier SPF/DKIM/DMARC" : "Check SPF/DKIM/DMARC"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setForm({
                          id: box.id,
                          label: box.label ?? "",
                          provider: (box.provider as Provider) ?? "smtp",
                          fromEmail: box.from_email ?? "",
                          fromName: box.from_name ?? "",
                          smtpHost: box.smtp_host ?? "",
                          smtpPort: String(box.smtp_port ?? 587),
                          smtpSecure: box.smtp_secure ?? true,
                          smtpUser: box.smtp_user ?? "",
                          secret: "",
                          isDefault: box.is_default ?? false,
                        })
                      }
                    >
                      {fr ? "Modifier" : "Edit"}
                    </Button>
                    {!box.is_default && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await makeDefault({ data: { id: box.id } });
                          invalidate();
                        }}
                      >
                        {fr ? "Par défaut" : "Set default"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={async () => {
                        await remove({ data: { id: box.id } });
                        invalidate();
                      }}
                    >
                      {fr ? "Supprimer" : "Delete"}
                    </Button>
                  </div>
                </div>

                {result && (
                  <div className="space-y-2 rounded-md bg-surface p-3 text-xs">
                    <p className="text-sm font-medium">
                      {result.domain} — {fr ? "note d'authentification" : "authentication score"} {result.score}/100
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant={result.mx.length > 0 ? "default" : "destructive"}>MX</Badge>
                      <Badge variant={result.spf ? "default" : "destructive"}>SPF</Badge>
                      <Badge variant={result.dkim ? "default" : "destructive"}>DKIM</Badge>
                      <Badge variant={result.dmarc ? "default" : "destructive"}>
                        DMARC{result.dmarcPolicy ? ` (${result.dmarcPolicy})` : ""}
                      </Badge>
                    </div>
                    <p className="break-all text-muted-foreground">
                      SPF : {result.spf ?? (fr ? "absent" : "missing")}
                      {result.spf ? ` · ${result.spfLookups} lookups` : ""}
                    </p>
                    <p className="break-all text-muted-foreground">
                      DKIM :{" "}
                      {result.dkim
                        ? `${result.dkimSelector} · ${result.dkimKeyBits} bits`
                        : fr
                          ? "aucun sélecteur trouvé"
                          : "no selector found"}
                    </p>
                    <p className="break-all text-muted-foreground">
                      DMARC : {result.dmarc ?? (fr ? "absent" : "missing")}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            {fr
              ? "Le test SMTP contrôle que le serveur indiqué est bien résolu ; les clés fournisseur sont testées directement auprès du service."
              : "The SMTP test verifies the given server resolves; provider keys are tested directly against the service."}
          </p>
        </CardContent>
      </Card>
    </AppShell>
  );
}
