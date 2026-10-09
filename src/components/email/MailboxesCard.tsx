import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  deleteMailbox,
  getMailboxes,
  saveMailbox,
  setDefaultMailbox,
  testMailbox,
} from "@/lib/mailboxes.functions";

const PROVIDERS = [
  { value: "resend_linked", fr: "Resend (connecté — sans clé)", en: "Resend (connected — no key)" },
  { value: "smtp", fr: "SMTP (boîte mail classique)", en: "SMTP (classic mailbox)" },
  { value: "brevo", fr: "Brevo", en: "Brevo" },
  { value: "resend", fr: "Resend (clé API)", en: "Resend (API key)" },
  { value: "sendgrid", fr: "SendGrid", en: "SendGrid" },
  { value: "mailgun", fr: "Mailgun", en: "Mailgun" },
] as const;

type Provider = (typeof PROVIDERS)[number]["value"];

export function MailboxesCard({ locale }: { locale: "fr" | "en" }) {
  const fr = locale === "fr";
  const queryClient = useQueryClient();

  const fetchMailboxes = useServerFn(getMailboxes);
  const save = useServerFn(saveMailbox);
  const test = useServerFn(testMailbox);
  const remove = useServerFn(deleteMailbox);
  const makeDefault = useServerFn(setDefaultMailbox);

  const { data } = useQuery({ queryKey: ["mailboxes"], queryFn: () => fetchMailboxes() });
  const mailboxes = data?.mailboxes ?? [];
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["mailboxes"] });
  const onError = (e: unknown) => toast.error(e instanceof Error ? e.message : "Error");

  const [form, setForm] = useState({
    label: "",
    provider: "resend_linked" as Provider,
    fromEmail: "",
    fromName: "",
    smtpHost: "",
    smtpPort: "587",
    smtpSecure: true,
    smtpUser: "",
    secret: "",
    isDefault: false,
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          label: form.label.trim(),
          provider: form.provider,
          fromEmail: form.fromEmail.trim(),
          fromName: form.fromName.trim(),
          smtpSecure: form.smtpSecure,
          secret: form.secret,
          isDefault: form.isDefault,
          ...(form.provider === "smtp"
            ? {
                smtpHost: form.smtpHost.trim(),
                smtpPort: Number(form.smtpPort) || 587,
                smtpUser: form.smtpUser.trim() || form.fromEmail.trim(),
              }
            : {}),
        },
      }),
    onSuccess: () => {
      setForm({ ...form, label: "", fromEmail: "", fromName: "", smtpHost: "", smtpUser: "", secret: "" });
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

  const isSmtp = form.provider === "smtp";
  const isLinked = form.provider === "resend_linked";
  const canSave =
    form.fromEmail.includes("@") &&
    (isLinked || form.secret.trim().length > 0) &&
    (!isSmtp || form.smtpHost.trim().length > 0);

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader>
        <CardTitle>{fr ? "Boîtes d'envoi" : "Sending mailboxes"}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Connectez la boîte mail ou le service qui enverra vos campagnes, puis testez la connexion."
            : "Connect the mailbox or service that will send your campaigns, then test the connection."}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={form.provider}
            onChange={(e) => setForm({ ...form, provider: e.target.value as Provider })}
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {fr ? p.fr : p.en}
              </option>
            ))}
          </select>
          <Input
            placeholder={fr ? "Nom de la boîte (optionnel)" : "Mailbox name (optional)"}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
          <Input
            placeholder="contact@exemple.com"
            value={form.fromEmail}
            onChange={(e) => setForm({ ...form, fromEmail: e.target.value })}
          />
          <Input
            placeholder={fr ? "Nom affiché" : "Display name"}
            value={form.fromName}
            onChange={(e) => setForm({ ...form, fromName: e.target.value })}
          />
          {isSmtp && (
            <>
              <Input
                placeholder="smtp.exemple.com"
                value={form.smtpHost}
                onChange={(e) => setForm({ ...form, smtpHost: e.target.value })}
              />
              <Input
                placeholder="587"
                value={form.smtpPort}
                onChange={(e) => setForm({ ...form, smtpPort: e.target.value.replace(/\D/g, "") })}
              />
              <Input
                placeholder={fr ? "Identifiant SMTP" : "SMTP username"}
                value={form.smtpUser}
                onChange={(e) => setForm({ ...form, smtpUser: e.target.value })}
              />
            </>
          )}
          {!isLinked && (
            <Input
              type="password"
              placeholder={isSmtp ? (fr ? "Mot de passe SMTP" : "SMTP password") : fr ? "Clé API" : "API key"}
              value={form.secret}
              onChange={(e) => setForm({ ...form, secret: e.target.value })}
            />
          )}
          {isLinked && (
            <p className="self-center text-xs text-muted-foreground sm:col-span-2">
              {fr
                ? "Utilise votre connexion Resend déjà reliée à l'app — aucune clé à renseigner. L'adresse d'envoi doit utiliser un domaine vérifié dans Resend."
                : "Uses the Resend connection already linked to the app — no key needed. The sender address must use a domain verified in Resend."}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isSmtp && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-border"
                checked={form.smtpSecure}
                onChange={(e) => setForm({ ...form, smtpSecure: e.target.checked })}
              />
              {fr ? "Connexion sécurisée (TLS)" : "Secure connection (TLS)"}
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
            {fr ? "Connecter" : "Connect"}
          </Button>
        </div>

        {mailboxes.length > 0 && (
          <ul className="space-y-2">
            {mailboxes.map((box) => (
              <li
                key={box.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{box.label || box.from_email}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {box.provider === "smtp"
                      ? `SMTP · ${box.smtp_host ?? "—"}:${box.smtp_port ?? "—"}`
                      : box.provider === "resend_linked"
                        ? "Resend (connecté)"
                        : box.provider}
                  </span>{" "}
                  <span
                    className={`ml-1 rounded px-2 py-0.5 text-xs ${
                      box.status === "connected"
                        ? "bg-primary/10 text-primary"
                        : box.status === "error"
                          ? "bg-destructive/10 text-destructive"
                          : "bg-surface text-muted-foreground"
                    }`}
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
                  </span>
                  {box.is_default && (
                    <span className="ml-1 text-xs text-muted-foreground">{fr ? "· par défaut" : "· default"}</span>
                  )}
                  {box.last_error && (
                    <span className="block text-xs text-destructive">{box.last_error.slice(0, 160)}</span>
                  )}
                </span>
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={testMutation.isPending}
                    onClick={() => testMutation.mutate(box.id)}
                  >
                    {fr ? "Tester" : "Test"}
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
                    ✕
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          {fr
            ? "Les identifiants sont chiffrés côté serveur et ne sont jamais renvoyés au navigateur."
            : "Credentials are encrypted server-side and never returned to the browser."}
        </p>
      </CardContent>
    </Card>
  );
}
