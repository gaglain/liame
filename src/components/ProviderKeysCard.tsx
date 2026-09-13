import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  deleteProviderKey,
  getProviderKeys,
  saveProviderKey,
  testProviderKey,
} from "@/lib/keys.functions";

const PROVIDERS = [
  { value: "hunter", label: "Hunter.io" },
  { value: "dropcontact", label: "Dropcontact" },
  { value: "apollo", label: "Apollo.io" },
  { value: "clearbit", label: "Clearbit" },
  { value: "custom", label: "Autre / Other" },
] as const;

type ProviderValue = (typeof PROVIDERS)[number]["value"];

export function ProviderKeysCard({ locale }: { locale: "fr" | "en" }) {
  const fr = locale === "fr";
  const queryClient = useQueryClient();

  const fetchKeys = useServerFn(getProviderKeys);
  const save = useServerFn(saveProviderKey);
  const test = useServerFn(testProviderKey);
  const remove = useServerFn(deleteProviderKey);

  const { data } = useQuery({ queryKey: ["provider-keys"], queryFn: () => fetchKeys() });
  const keys = data?.keys ?? [];
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["provider-keys"] });
  const onError = (e: unknown) => toast.error(e instanceof Error ? e.message : "Error");

  const [form, setForm] = useState({
    label: "",
    provider: "hunter" as ProviderValue,
    baseUrl: "",
    secret: "",
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          label: form.label.trim(),
          provider: form.provider,
          baseUrl: form.baseUrl.trim(),
          secret: form.secret,
        },
      }),
    onSuccess: () => {
      setForm({ ...form, label: "", secret: "" });
      toast.success(fr ? "Clé enregistrée" : "Key saved");
      invalidate();
    },
    onError,
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: (r) => {
      if (r.ok) toast.success(fr ? "Clé valide" : "Key is valid");
      else toast.error((fr ? "Échec : " : "Failed: ") + r.detail);
      invalidate();
    },
    onError,
  });

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader>
        <CardTitle>{fr ? "Clés d'enrichissement" : "Enrichment keys"}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Ajoutez la clé d'un service d'enrichissement pour obtenir le profil et le poste exacts de vos contacts. Le bouton Tester vérifie la clé auprès du service."
            : "Add an enrichment service key to get exact profiles and job titles for your contacts. The Test button checks the key against the service."}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={form.provider}
            onChange={(e) => setForm({ ...form, provider: e.target.value as ProviderValue })}
          >
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <Input
            placeholder={fr ? "Nom de la clé (optionnel)" : "Key name (optional)"}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
          {form.provider === "custom" && (
            <Input
              placeholder={fr ? "URL de test du service" : "Service test URL"}
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
            />
          )}
          <Input
            type="password"
            placeholder={fr ? "Clé / jeton" : "Key / token"}
            value={form.secret}
            onChange={(e) => setForm({ ...form, secret: e.target.value })}
          />
        </div>
        <Button disabled={!form.secret.trim() || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          {fr ? "Enregistrer la clé" : "Save key"}
        </Button>

        {keys.length > 0 && (
          <ul className="space-y-2">
            {keys.map((k) => (
              <li
                key={k.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{k.label}</span>{" "}
                  <span className="text-xs text-muted-foreground">{k.provider}</span>
                  <span
                    className={`ml-2 rounded px-2 py-0.5 text-xs ${
                      k.status === "connected"
                        ? "bg-primary/10 text-primary"
                        : k.status === "error"
                          ? "bg-destructive/10 text-destructive"
                          : "bg-surface text-muted-foreground"
                    }`}
                  >
                    {k.status === "connected"
                      ? fr
                        ? "Valide"
                        : "Valid"
                      : k.status === "error"
                        ? fr
                          ? "Erreur"
                          : "Error"
                        : fr
                          ? "À tester"
                          : "Untested"}
                  </span>
                  {k.last_checked_at && (
                    <span className="block text-xs text-muted-foreground">
                      {fr ? "Dernier test : " : "Last test: "}
                      {new Date(k.last_checked_at).toLocaleString(fr ? "fr-FR" : "en-GB")}
                    </span>
                  )}
                  {k.last_error && <span className="block text-xs text-destructive">{k.last_error.slice(0, 160)}</span>}
                </span>
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={testMutation.isPending}
                    onClick={() => testMutation.mutate(k.id)}
                  >
                    {fr ? "Tester" : "Test"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={async () => {
                      await remove({ data: { id: k.id } });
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
      </CardContent>
    </Card>
  );
}
