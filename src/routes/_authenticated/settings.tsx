import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { MailboxesCard } from "@/components/email/MailboxesCard";
import { IntegrationsCard } from "@/components/email/IntegrationsCard";
import { BrandingCard } from "@/components/BrandingCard";
import { SignatureCard } from "@/components/email/SignatureCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import {
  deleteCustomField,
  deleteSenderIdentity,
  getSettings,
  saveCustomField,
  saveSenderIdentity,
  scoreEmail,
  setDefaultSender,
} from "@/lib/settings.functions";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Paramètres d'envoi et champs personnalisés — Inboxly" },
      {
        name: "description",
        content:
          "Configurez vos adresses d'expédition, vos champs personnalisés de contacts et testez la note de délivrabilité de vos emails.",
      },
      { property: "og:title", content: "Paramètres d'envoi — Inboxly" },
      {
        property: "og:description",
        content: "Adresses d'expédition, champs personnalisés et note de délivrabilité sur 10.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Settings,
});

function Settings() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();

  const fetchSettings = useServerFn(getSettings);
  const saveSender = useServerFn(saveSenderIdentity);
  const removeSender = useServerFn(deleteSenderIdentity);
  const makeDefault = useServerFn(setDefaultSender);
  const saveField = useServerFn(saveCustomField);
  const removeField = useServerFn(deleteCustomField);
  const runScore = useServerFn(scoreEmail);

  const { data } = useQuery({ queryKey: ["settings"], queryFn: () => fetchSettings() });
  const senders = data?.senders ?? [];
  const fields = data?.fields ?? [];
  const domains = data?.domains ?? [];

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["settings"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");

  const [sender, setSender] = useState({
    fromName: "",
    fromEmail: "",
    replyTo: "",
    sendingDomainId: "",
    isDefault: false,
  });
  const [field, setField] = useState({ key: "", label: "", fieldType: "text" as const });
  const [test, setTest] = useState({ subject: "", html: "", fromEmail: "" });

  const senderMutation = useMutation({
    mutationFn: () =>
      saveSender({
        data: {
          fromName: sender.fromName.trim(),
          fromEmail: sender.fromEmail.trim(),
          isDefault: sender.isDefault,
          ...(sender.replyTo.trim() ? { replyTo: sender.replyTo.trim() } : {}),
          ...(sender.sendingDomainId ? { sendingDomainId: sender.sendingDomainId } : {}),
        },
      }),
    onSuccess: () => {
      setSender({ fromName: "", fromEmail: "", replyTo: "", sendingDomainId: "", isDefault: false });
      toast.success(fr ? "Adresse d'envoi enregistrée" : "Sending address saved");
      invalidate();
    },
    onError,
  });

  const fieldMutation = useMutation({
    mutationFn: () =>
      saveField({
        data: {
          key: field.key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_"),
          label: field.label.trim(),
          fieldType: field.fieldType,
        },
      }),
    onSuccess: () => {
      setField({ key: "", label: "", fieldType: "text" });
      toast.success(fr ? "Champ personnalisé ajouté" : "Custom field added");
      invalidate();
    },
    onError,
  });

  const scoreMutation = useMutation({
    mutationFn: () =>
      runScore({
        data: {
          subject: test.subject,
          html: test.html,
          text: "",
          fromEmail: test.fromEmail || senders.find((s) => s.is_default)?.from_email || "",
        },
      }),
    onError,
  });

  const result = scoreMutation.data;
  const checkLabels: Record<string, { fr: string; en: string }> = {
    spf: { fr: "SPF publié", en: "SPF published" },
    dkim: { fr: "Signature DKIM", en: "DKIM signature" },
    dmarc: { fr: "Politique DMARC", en: "DMARC policy" },
    mx: { fr: "Enregistrements MX", en: "MX records" },
    sender: { fr: "Adresse d'expédition valide", en: "Valid sending address" },
    subject_len: { fr: "Longueur de l'objet", en: "Subject length" },
    subject_caps: { fr: "Objet sans majuscules criardes", en: "Subject without shouting caps" },
    spam_words: { fr: "Mots déclencheurs de spam", en: "Spam trigger words" },
    text_length: { fr: "Quantité de texte", en: "Amount of text" },
    image_ratio: { fr: "Équilibre texte / images", en: "Text to image balance" },
    links: { fr: "Nombre de liens", en: "Number of links" },
    unsubscribe: { fr: "Lien de désabonnement", en: "Unsubscribe link" },
  };

  return (
    <AppShell>
      <BrandingCard />
      <SignatureCard locale={locale} />
      <MailboxesCard locale={locale} />

      <IntegrationsCard locale={locale} />

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Adresses d'envoi" : "Sending addresses"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Définissez une ou plusieurs adresses d'expédition, avec nom affiché et adresse de réponse."
              : "Set up one or more sending addresses, with display name and reply-to address."}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              placeholder={fr ? "Nom affiché" : "Display name"}
              value={sender.fromName}
              onChange={(e) => setSender({ ...sender, fromName: e.target.value })}
            />
            <Input
              placeholder="contact@exemple.com"
              value={sender.fromEmail}
              onChange={(e) => setSender({ ...sender, fromEmail: e.target.value })}
            />
            <Input
              placeholder={fr ? "Répondre à (optionnel)" : "Reply-to (optional)"}
              value={sender.replyTo}
              onChange={(e) => setSender({ ...sender, replyTo: e.target.value })}
            />
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={sender.sendingDomainId}
              onChange={(e) => setSender({ ...sender, sendingDomainId: e.target.value })}
            >
              <option value="">{fr ? "Domaine (optionnel)" : "Domain (optional)"}</option>
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.domain} — {d.score}/100
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-border"
                checked={sender.isDefault}
                onChange={(e) => setSender({ ...sender, isDefault: e.target.checked })}
              />
              {fr ? "Adresse par défaut" : "Default address"}
            </label>
            <Button
              disabled={!sender.fromEmail.includes("@") || senderMutation.isPending}
              onClick={() => senderMutation.mutate()}
            >
              {fr ? "Ajouter" : "Add"}
            </Button>
          </div>

          {senders.length > 0 && (
            <ul className="space-y-2">
              {senders.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {s.from_name ? `${s.from_name} · ` : ""}
                      {s.from_email}
                      {s.is_default && (
                        <span className="ml-2 rounded-full border border-primary/30 bg-accent px-2 py-0.5 text-xs text-primary">
                          {fr ? "par défaut" : "default"}
                        </span>
                      )}
                    </p>
                    {s.reply_to && (
                      <p className="text-xs text-muted-foreground">
                        {fr ? "Réponse : " : "Reply-to: "}
                        {s.reply_to}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {!s.is_default && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          makeDefault({ data: { id: s.id } }).then(invalidate).catch(onError)
                        }
                      >
                        {fr ? "Par défaut" : "Make default"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        removeSender({ data: { id: s.id } }).then(invalidate).catch(onError)
                      }
                    >
                      {fr ? "Supprimer" : "Delete"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Champs personnalisés" : "Custom fields"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Créez vos propres champs de contact (poste, ville, budget…) et utilisez-les comme variables dans les emails."
              : "Create your own contact fields (job title, city, budget…) and use them as email variables."}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              placeholder={fr ? "Clé (ex : poste)" : "Key (e.g. job_title)"}
              value={field.key}
              onChange={(e) => setField({ ...field, key: e.target.value })}
            />
            <Input
              placeholder={fr ? "Libellé affiché" : "Display label"}
              value={field.label}
              onChange={(e) => setField({ ...field, label: e.target.value })}
            />
            <Button
              disabled={!field.key.trim() || !field.label.trim() || fieldMutation.isPending}
              onClick={() => fieldMutation.mutate()}
            >
              {fr ? "Ajouter le champ" : "Add field"}
            </Button>
          </div>
          {fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {fr ? "Aucun champ personnalisé pour l'instant." : "No custom field yet."}
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {fields.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
                >
                  <span className="font-medium">{f.label}</span>
                  <code className="text-xs text-muted-foreground">{`{{${f.key}}}`}</code>
                  <button
                    className="text-xs text-destructive"
                    onClick={() => removeField({ data: { id: f.id } }).then(invalidate).catch(onError)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card style={{ boxShadow: "var(--shadow-card)" }}>
        <CardHeader>
          <CardTitle>{fr ? "Note de délivrabilité" : "Deliverability score"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {fr
              ? "Collez votre objet et votre contenu : la note sur 10 combine authentification du domaine et qualité du message."
              : "Paste your subject and content: the score out of 10 combines domain authentication and message quality."}
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            placeholder={fr ? "Objet de l'email" : "Email subject"}
            value={test.subject}
            onChange={(e) => setTest({ ...test, subject: e.target.value })}
          />
          <select
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={test.fromEmail}
            onChange={(e) => setTest({ ...test, fromEmail: e.target.value })}
          >
            <option value="">{fr ? "Adresse d'envoi par défaut" : "Default sending address"}</option>
            {senders.map((s) => (
              <option key={s.id} value={s.from_email}>
                {s.from_email}
              </option>
            ))}
          </select>
          <Textarea
            rows={8}
            placeholder={fr ? "Contenu HTML ou texte de l'email" : "Email HTML or text content"}
            value={test.html}
            onChange={(e) => setTest({ ...test, html: e.target.value })}
          />
          <Button disabled={scoreMutation.isPending} onClick={() => scoreMutation.mutate()}>
            {scoreMutation.isPending ? (fr ? "Analyse…" : "Analysing…") : fr ? "Analyser" : "Analyse"}
          </Button>

          {result && (
            <div className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {fr ? "Note globale" : "Overall score"}
                  {result.domain ? ` · ${result.domain}` : ""}
                </p>
                <p className="text-3xl font-semibold tracking-tight">{result.score}/10</p>
              </div>
              <ul className="space-y-1 text-sm">
                {result.checks.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3">
                    <span className={c.ok ? "text-foreground" : "text-destructive"}>
                      {c.ok ? "✓" : "✕"} {checkLabels[c.id]?.[fr ? "fr" : "en"] ?? c.label}
                    </span>
                    {c.detail && <span className="text-xs text-muted-foreground">{c.detail}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
