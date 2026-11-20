import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Flame, Play } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import { getWarmupState, runMyWarmupNow, saveWarmupPlan } from "@/lib/warmup.functions";
import { dailyAllowanceForDay } from "@/lib/sequence-rules";

type DraftPlan = {
  enabled: boolean;
  dailyStart: number;
  dailyIncrement: number;
  dailyMax: number;
  replyRate: number;
};

export function WarmupCard() {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const load = useServerFn(getWarmupState);
  const save = useServerFn(saveWarmupPlan);
  const runNow = useServerFn(runMyWarmupNow);
  const [drafts, setDrafts] = useState<Record<string, DraftPlan>>({});

  const { data } = useQuery({ queryKey: ["warmup-state"], queryFn: () => load() });
  const mailboxes = data?.mailboxes ?? [];
  const plans = data?.plans ?? [];
  const logs = data?.logs ?? [];
  const planByBox = new Map(plans.map((p) => [p.mailbox_id, p]));
  const boxById = new Map(mailboxes.map((m) => [m.id, m]));

  const getDraft = (boxId: string): DraftPlan => {
    if (drafts[boxId]) return drafts[boxId]!;
    const p = planByBox.get(boxId);
    return {
      enabled: p?.enabled ?? false,
      dailyStart: p?.daily_start ?? 5,
      dailyIncrement: p?.daily_increment ?? 3,
      dailyMax: p?.daily_max ?? 30,
      replyRate: p?.reply_rate ?? 40,
    };
  };

  const patchDraft = (boxId: string, patch: Partial<DraftPlan>) =>
    setDrafts((prev) => ({ ...prev, [boxId]: { ...getDraft(boxId), ...patch } }));

  const saveMut = useMutation({
    mutationFn: (boxId: string) => save({ data: { mailboxId: boxId, ...getDraft(boxId) } }),
    onSuccess: () => {
      toast.success(fr ? "Plan d'échauffement enregistré" : "Warm-up plan saved");
      qc.invalidateQueries({ queryKey: ["warmup-state"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const runMut = useMutation({
    mutationFn: () => runNow(),
    onSuccess: (res) => {
      toast.success(
        fr
          ? `Cycle terminé : ${res.sent} envoyé(s), ${res.replied} réponse(s)`
          : `Cycle done: ${res.sent} sent, ${res.replied} replies`,
      );
      qc.invalidateQueries({ queryKey: ["warmup-state"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const canExchange = new Set(mailboxes.map((m) => m.from_email.toLowerCase())).size >= 2;

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Flame className="h-5 w-5 text-primary" />
            {fr ? "Échauffement des boîtes (façon Lemwarm)" : "Mailbox warm-up (Lemwarm-style)"}
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {fr
              ? "Échanges automatiques progressifs entre vos boîtes connectées avec réponses naturelles pour bâtir leur réputation."
              : "Progressive automatic exchanges between your connected mailboxes with natural replies to build sender reputation."}
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={!canExchange || runMut.isPending} onClick={() => runMut.mutate()}>
          <Play className="mr-1.5 h-3.5 w-3.5" />
          {runMut.isPending ? (fr ? "En cours…" : "Running…") : fr ? "Lancer un cycle" : "Run cycle now"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {!canExchange && (
          <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
            {fr
              ? "Connectez au moins 2 boîtes d'envoi différentes (ex. Gmail + Resend) dans Boîtes d'envoi pour activer les échanges d'échauffement entre vos adresses."
              : "Connect at least 2 different sending mailboxes (e.g. Gmail + Resend) to run peer-to-peer warm-up exchanges."}
          </p>
        )}

        {mailboxes.map((mb) => {
          const d = getDraft(mb.id);
          const saved = planByBox.get(mb.id);
          const targetToday = dailyAllowanceForDay({
            dailyLimit: d.dailyMax,
            rampUpEnabled: true,
            rampUpStart: d.dailyStart,
            rampUpIncrement: d.dailyIncrement,
            startedAt: saved?.started_at ?? null,
          });
          return (
            <div key={mb.id} className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{mb.label || mb.from_email}</p>
                  <p className="text-xs text-muted-foreground">
                    {mb.from_email} · {mb.provider}
                    {saved ? ` · ${fr ? "Aujourd'hui" : "Today"} : ${saved.sent_today}/${targetToday} (${saved.replied_today} ${fr ? "rép." : "rep."})` : ""}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={d.enabled}
                    disabled={!canExchange}
                    onChange={(e) => patchDraft(mb.id, { enabled: e.target.checked })}
                  />
                  {d.enabled ? (fr ? "Actif" : "Active") : fr ? "En pause" : "Paused"}
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{fr ? "Départ / jour" : "Start / day"}</span>
                  <Input type="number" min={1} max={50} value={d.dailyStart} onChange={(e) => patchDraft(mb.id, { dailyStart: Number(e.target.value) })} />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{fr ? "+ par jour" : "+ per day"}</span>
                  <Input type="number" min={0} max={20} value={d.dailyIncrement} onChange={(e) => patchDraft(mb.id, { dailyIncrement: Number(e.target.value) })} />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{fr ? "Plafond / jour" : "Max / day"}</span>
                  <Input type="number" min={1} max={100} value={d.dailyMax} onChange={(e) => patchDraft(mb.id, { dailyMax: Number(e.target.value) })} />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">{fr ? "Taux de réponse (%)" : "Reply rate (%)"}</span>
                  <Input type="number" min={0} max={100} value={d.replyRate} onChange={(e) => patchDraft(mb.id, { replyRate: Number(e.target.value) })} />
                </label>
              </div>
              <Button size="sm" disabled={saveMut.isPending} onClick={() => saveMut.mutate(mb.id)}>
                {fr ? "Enregistrer" : "Save"}
              </Button>
            </div>
          );
        })}

        {logs.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">
              {fr ? "Derniers échanges d'échauffement" : "Recent warm-up exchanges"}
            </p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border p-2 text-xs">
              {logs.slice(0, 12).map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-1 last:border-0">
                  <span className="truncate">
                    <strong>{l.kind === "reply" ? (fr ? "Réponse" : "Reply") : fr ? "Envoi" : "Send"}</strong> ·{" "}
                    {boxById.get(l.from_mailbox_id)?.from_email ?? "?"} → {boxById.get(l.to_mailbox_id)?.from_email ?? "?"} · {l.subject}
                  </span>
                  <span className={l.status === "sent" ? "text-success" : "text-destructive"}>
                    {l.status === "sent" ? "OK" : l.error || "Erreur"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}