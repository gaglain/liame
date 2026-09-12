import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import {
  addSendingDomain,
  deleteSendingDomain,
  getSendingDomains,
  verifySendingDomain,
} from "@/lib/domains.functions";

function Record({ type, host, value }: { type: string; host: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">
          {type} · {host}
        </span>
        <button
          className="rounded border border-border bg-card px-2 py-0.5"
          onClick={() => {
            void navigator.clipboard.writeText(value);
            toast.success("Copié");
          }}
        >
          Copier
        </button>
      </div>
      <p className="mt-1 break-all text-muted-foreground">{value}</p>
    </div>
  );
}

export function SendingDomains() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const fetchDomains = useServerFn(getSendingDomains);
  const add = useServerFn(addSendingDomain);
  const verify = useServerFn(verifySendingDomain);
  const remove = useServerFn(deleteSendingDomain);
  const [domain, setDomain] = useState("");

  const { data } = useQuery({ queryKey: ["sending-domains"], queryFn: () => fetchDomains() });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["sending-domains"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");

  const addMutation = useMutation({
    mutationFn: () => add({ data: { domain: domain.trim() } }),
    onSuccess: () => {
      setDomain("");
      toast.success(fr ? "Domaine ajouté, clé DKIM générée." : "Domain added, DKIM key generated.");
      invalidate();
    },
    onError,
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => verify({ data: { id } }),
    onSuccess: (result) => {
      toast.success(`${result.domain} — ${result.score}/100`);
      invalidate();
    },
    onError,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: invalidate,
    onError,
  });

  const domains = data?.domains ?? [];

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader>
        <CardTitle>{fr ? "Authentification du domaine d'envoi" : "Sender domain authentication"}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Ajoutez votre domaine : nous générons votre clé DKIM et les enregistrements SPF, DKIM, DMARC et de suivi à copier chez votre hébergeur DNS."
            : "Add your domain: we generate your DKIM key and the SPF, DKIM, DMARC and tracking records to copy at your DNS host."}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input placeholder="exemple.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
          <Button disabled={addMutation.isPending || domain.trim().length < 3} onClick={() => addMutation.mutate()}>
            {fr ? "Ajouter le domaine" : "Add domain"}
          </Button>
        </div>

        {domains.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {fr ? "Aucun domaine d'envoi configuré." : "No sending domain configured yet."}
          </p>
        )}

        {domains.map((d) => (
          <div key={d.id} className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">{d.domain}</p>
                <p className="text-xs text-muted-foreground">{d.from_email}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{d.score}/100</span>
                <Button size="sm" variant="outline" onClick={() => verifyMutation.mutate(d.id)}>
                  {fr ? "Vérifier le DNS" : "Check DNS"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(d.id)}>
                  ✕
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {(
                [
                  ["MX", d.mx],
                  ["SPF", d.spf],
                  ["DKIM", d.dkim],
                  ["DMARC", d.dmarc],
                ] as const
              ).map(([lbl, ok]) => (
                <span
                  key={lbl}
                  className={`rounded-full border px-2 py-0.5 ${
                    ok
                      ? "border-success/30 bg-success/10 text-success"
                      : "border-destructive/30 bg-destructive/10 text-destructive"
                  }`}
                >
                  {lbl} {ok ? "✓" : "✕"}
                </span>
              ))}
            </div>
            <div className="grid gap-2">
              <Record type="TXT" host={d.domain} value={d.spf_value} />
              <Record
                type="TXT"
                host={`${d.dkim_selector}._domainkey.${d.domain}`}
                value={`v=DKIM1; k=rsa; p=${d.dkim_public_key ?? ""}`}
              />
              <Record type="TXT" host={`_dmarc.${d.domain}`} value={d.dmarc_value} />
              {d.tracking_cname && (
                <Record type="CNAME" host={`track.${d.domain}`} value={d.tracking_cname} />
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
