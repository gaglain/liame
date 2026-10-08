import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  createApiKey,
  deleteApiKey,
  deleteIntegration,
  getIntegrations,
  importFromIntegration,
  enrichOrfeoContacts,
  saveIntegration,
  testIntegration,
} from "@/lib/integrations.functions";

const AUTH_SCHEMES = [
  { value: "bearer", fr: "Jeton Bearer", en: "Bearer token" },
  { value: "token", fr: "Jeton Token", en: "Token" },
  { value: "api_key_header", fr: "Clé dans un en-tête", en: "Key in a header" },
  { value: "query", fr: "Clé dans l'URL", en: "Key in the URL" },
] as const;

export function IntegrationsCard({ locale }: { locale: "fr" | "en" }) {
  const fr = locale === "fr";
  const queryClient = useQueryClient();

  const fetchIntegrations = useServerFn(getIntegrations);
  const save = useServerFn(saveIntegration);
  const test = useServerFn(testIntegration);
  const importNow = useServerFn(importFromIntegration);
  const enrichNow = useServerFn(enrichOrfeoContacts);
  const [enriching, setEnriching] = useState("");
  const remove = useServerFn(deleteIntegration);
  const newKey = useServerFn(createApiKey);
  const removeKey = useServerFn(deleteApiKey);

  const { data } = useQuery({ queryKey: ["integrations"], queryFn: () => fetchIntegrations() });
  const connections = data?.connections ?? [];
  const keys = data?.keys ?? [];
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["integrations"] });
  const onError = (e: unknown) => toast.error(e instanceof Error ? e.message : "Error");

  const [form, setForm] = useState({
    label: "",
    provider: "orfeo" as "orfeo" | "custom",
    baseUrl: "https://orfeoapp.com",
    contactsPath: "",
    authScheme: "bearer" as (typeof AUTH_SCHEMES)[number]["value"],
    authHeader: "Authorization",
    secret: "",
  });
  const [keyLabel, setKeyLabel] = useState("");
  const [freshKey, setFreshKey] = useState("");

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          label: form.label.trim(),
          provider: form.provider,
          baseUrl: form.baseUrl.trim(),
          contactsPath: form.contactsPath.trim(),
          authScheme: form.authScheme,
          authHeader: form.authHeader.trim() || "Authorization",
          secret: form.secret,
        },
      }),
    onSuccess: () => {
      setForm({ ...form, label: "", secret: "" });
      toast.success(fr ? "Connexion enregistrée" : "Connection saved");
      invalidate();
    },
    onError,
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r) => {
      if (r.ok) toast.success(fr ? "Connexion réussie" : "Connection successful");
      else toast.error((fr ? "Échec : " : "Failed: ") + r.detail);
      invalidate();
    },
    onError,
  });

  const importMutation = useMutation({
    mutationFn: (id: string) => importNow({ data: { id } }),
    onSuccess: (r) => {
      toast.success(
        fr
          ? `${r.imported} contact(s) importé(s), ${r.skipped} déjà présent(s).`
          : `${r.imported} contact(s) imported, ${r.skipped} already there.`,
      );
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError,
  });

  const keyMutation = useMutation({
    mutationFn: () => newKey({ data: { label: keyLabel.trim() } }),
    onSuccess: (r) => {
      setFreshKey(r.key);
      setKeyLabel("");
      invalidate();
    },
    onError,
  });

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader>
        <CardTitle>{fr ? "Connexions API" : "API connections"}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Reliez Orfeo ou un autre outil pour récupérer automatiquement vos contacts, et donnez une clé à vos outils pour qu'ils envoient leurs contacts ici."
            : "Connect Orfeo or another tool to pull contacts in, and hand a key to your tools so they can push contacts here."}
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Outgoing: this app calls the other tool */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">{fr ? "Récupérer des contacts d'un outil" : "Pull contacts from a tool"}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.provider}
              onChange={(e) =>
                setForm({
                  ...form,
                  provider: e.target.value as "orfeo" | "custom",
                  baseUrl: e.target.value === "orfeo" ? "https://orfeoapp.com" : "",
                  contactsPath: e.target.value === "orfeo" ? "/api/contact/" : "",
                })
              }
            >
              <option value="orfeo">Orfeo</option>
              <option value="custom">{fr ? "Autre outil (URL libre)" : "Other tool (custom URL)"}</option>
            </select>
            <Input
              placeholder={fr ? "Nom de la connexion (optionnel)" : "Connection name (optional)"}
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
            <Input
              placeholder="https://orfeoapp.com"
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
            />
            <Input
              placeholder={fr ? "Chemin des contacts, ex. /api/contacts/" : "Contacts path, e.g. /api/contacts/"}
              value={form.contactsPath}
              onChange={(e) => setForm({ ...form, contactsPath: e.target.value })}
            />
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.authScheme}
              onChange={(e) =>
                setForm({ ...form, authScheme: e.target.value as (typeof AUTH_SCHEMES)[number]["value"] })
              }
            >
              {AUTH_SCHEMES.map((s) => (
                <option key={s.value} value={s.value}>
                  {fr ? s.fr : s.en}
                </option>
              ))}
            </select>
            {form.authScheme === "api_key_header" && (
              <Input
                placeholder="X-Api-Key"
                value={form.authHeader}
                onChange={(e) => setForm({ ...form, authHeader: e.target.value })}
              />
            )}
            <Input
              type="password"
              placeholder={fr ? "Clé / jeton de l'outil" : "Tool key / token"}
              value={form.secret}
              onChange={(e) => setForm({ ...form, secret: e.target.value })}
            />
          </div>
          <Button
            disabled={!form.baseUrl.startsWith("http") || !form.secret.trim() || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            {fr ? "Enregistrer la connexion" : "Save connection"}
          </Button>

          {connections.length > 0 && (
            <ul className="space-y-2">
              {connections.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                >
                  <span>
                    <span className="font-medium">{c.label}</span>{" "}
                    <span className="text-xs text-muted-foreground">
                      {c.base_url}
                      {c.contacts_path}
                    </span>
                    <span
                      className={`ml-2 rounded px-2 py-0.5 text-xs ${
                        c.status === "connected"
                          ? "bg-primary/10 text-primary"
                          : c.status === "error"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-surface text-muted-foreground"
                      }`}
                    >
                      {c.status === "connected"
                        ? fr
                          ? "Connectée"
                          : "Connected"
                        : c.status === "error"
                          ? fr
                            ? "Erreur"
                            : "Error"
                          : fr
                            ? "À tester"
                            : "Untested"}
                    </span>
                    {c.last_sync_at && (
                      <span className="block text-xs text-muted-foreground">
                        {fr ? "Dernier import : " : "Last import: "}
                        {new Date(c.last_sync_at).toLocaleString(fr ? "fr-FR" : "en-GB")} · {c.imported_count}
                      </span>
                    )}
                    {c.last_error && <span className="block text-xs text-destructive">{c.last_error.slice(0, 160)}</span>}
                  </span>
                  <span className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={testMutation.isPending}
                      onClick={() => testMutation.mutate(c.id)}
                    >
                      {fr ? "Tester" : "Test"}
                    </Button>
                    <Button
                      size="sm"
                      disabled={importMutation.isPending}
                      onClick={() => importMutation.mutate(c.id)}
                    >
                      {fr ? "Importer les contacts" : "Import contacts"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!enriching}
                      onClick={async () => {
                        setEnriching(c.id);
                        try {
                          const r = await enrichNow({ data: { id: c.id } });
                          toast.success(fr ? `${r.updated} fiche(s) contact complétée(s) avec les données Orfeo.` : `${r.updated} contact(s) enriched from Orfeo.`);
                          queryClient.invalidateQueries();
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : "Error");
                        } finally {
                          setEnriching("");
                        }
                      }}
                    >
                      {enriching === c.id ? "…" : fr ? "Relier les données au CRM" : "Link data to CRM"}
                    </Button>
                    <Button size="sm" variant="secondary" asChild>
                      <Link to="/orfeo">{fr ? "Toutes les données" : "All data"}</Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={async () => {
                        await remove({ data: { id: c.id } });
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
        </div>

        {/* Incoming: other tools call this app */}
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">{fr ? "Laisser un outil envoyer ses contacts ici" : "Let a tool push contacts here"}</h3>
          <div className="flex flex-wrap gap-3">
            <Input
              className="max-w-xs"
              placeholder={fr ? "Nom de la clé (ex. Orfeo)" : "Key name (e.g. Orfeo)"}
              value={keyLabel}
              onChange={(e) => setKeyLabel(e.target.value)}
            />
            <Button variant="outline" disabled={keyMutation.isPending} onClick={() => keyMutation.mutate()}>
              {fr ? "Créer une clé" : "Create a key"}
            </Button>
          </div>

          {freshKey && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
              <p className="font-medium">{fr ? "Votre clé (visible une seule fois)" : "Your key (shown only once)"}</p>
              <code className="mt-1 block break-all text-xs">{freshKey}</code>
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={async () => {
                  await navigator.clipboard.writeText(freshKey);
                  toast.success(fr ? "Clé copiée" : "Key copied");
                }}
              >
                {fr ? "Copier" : "Copy"}
              </Button>
            </div>
          )}

          {keys.length > 0 && (
            <ul className="space-y-2">
              {keys.map((k) => (
                <li
                  key={k.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                >
                  <span>
                    <span className="font-medium">{k.label}</span>{" "}
                    <span className="text-xs text-muted-foreground">{k.key_prefix}…</span>
                    {k.last_used_at && (
                      <span className="block text-xs text-muted-foreground">
                        {fr ? "Dernière utilisation : " : "Last used: "}
                        {new Date(k.last_used_at).toLocaleString(fr ? "fr-FR" : "en-GB")}
                      </span>
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={async () => {
                      await removeKey({ data: { id: k.id } });
                      invalidate();
                    }}
                  >
                    ✕
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-md bg-surface p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">{fr ? "Adresse à donner à l'outil" : "Address to give to the tool"}</p>
            <code className="mt-1 block break-all">POST /api/public/v1/contacts</code>
            <p className="mt-1">
              {fr
                ? "En-tête : x-api-key. Corps : { \"listName\": \"Orfeo\", \"contacts\": [{ \"email\": \"nom@exemple.com\" }] }. Le même lien en GET renvoie vos contacts."
                : "Header: x-api-key. Body: { \"listName\": \"Orfeo\", \"contacts\": [{ \"email\": \"name@example.com\" }] }. The same link with GET returns your contacts."}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
