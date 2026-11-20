import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";
import {
  deleteEnrollment,
  enrollListInSequence,
  updateSequenceSettings,
} from "@/lib/sequences.functions";

type SequenceRow = {
  id: string;
  stop_on_reply: boolean;
  stop_on_click: boolean;
  mailbox_ids: string[];
  min_delay_sec: number;
  max_delay_sec: number;
  daily_limit: number;
  ramp_up_enabled: boolean;
  ramp_up_start: number;
  ramp_up_increment: number;
};

type Props = {
  seq: SequenceRow;
  mailboxes: { id: string; label: string; from_email: string; provider: string }[];
  lists: { id: string; name: string }[];
  enrollments: {
    id: string;
    email: string;
    status: string;
    current_step: number;
    stopped_reason: string | null;
  }[];
};

const STATUS_LABEL: Record<string, [string, string]> = {
  active: ["Actif", "Active"],
  replied: ["A répondu (arrêté)", "Replied (stopped)"],
  completed: ["Terminé", "Completed"],
  bounced: ["Rejeté", "Bounced"],
  paused: ["En pause", "Paused"],
  unsubscribed: ["Désinscrit", "Unsubscribed"],
};

export function SequenceSettingsPanel({ seq, mailboxes, lists, enrollments }: Props) {
  const { locale } = useI18n();
  const fr = locale === "fr";
  const qc = useQueryClient();
  const saveSettings = useServerFn(updateSequenceSettings);
  const enrollList = useServerFn(enrollListInSequence);
  const removeEnr = useServerFn(deleteEnrollment);

  const [stopOnReply, setStopOnReply] = useState(seq.stop_on_reply);
  const [stopOnClick, setStopOnClick] = useState(seq.stop_on_click);
  const [mailboxIds, setMailboxIds] = useState<string[]>(seq.mailbox_ids ?? []);
  const [minDelay, setMinDelay] = useState(seq.min_delay_sec);
  const [maxDelay, setMaxDelay] = useState(seq.max_delay_sec);
  const [dailyLimit, setDailyLimit] = useState(seq.daily_limit);
  const [rampUp, setRampUp] = useState(seq.ramp_up_enabled);
  const [rampStart, setRampStart] = useState(seq.ramp_up_start);
  const [rampInc, setRampInc] = useState(seq.ramp_up_increment);
  const [listId, setListId] = useState("");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["sequences"] });

  const saveMut = useMutation({
    mutationFn: () =>
      saveSettings({
        data: {
          id: seq.id,
          stopOnReply,
          stopOnClick,
          mailboxIds,
          minDelaySec: minDelay,
          maxDelaySec: maxDelay,
          dailyLimit,
          rampUpEnabled: rampUp,
          rampUpStart: rampStart,
          rampUpIncrement: rampInc,
        },
      }),
    onSuccess: () => {
      toast.success(fr ? "Réglages de séquence enregistrés" : "Sequence settings saved");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const enrollMut = useMutation({
    mutationFn: () => enrollList({ data: { sequenceId: seq.id, listId } }),
    onSuccess: (res) => {
      setListId("");
      toast.success(fr ? `${res.enrolled} contact(s) inscrit(s)` : `${res.enrolled} contact(s) enrolled`);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const toggleBox = (id: string) =>
    setMailboxIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="space-y-4 rounded-lg border border-border bg-muted/20 p-3 text-xs">
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={stopOnReply} onChange={(e) => setStopOnReply(e.target.checked)} />
          {fr ? "Arrêter automatiquement si le contact répond" : "Auto-stop when contact replies"}
        </label>
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={stopOnClick} onChange={(e) => setStopOnClick(e.target.checked)} />
          {fr ? "Arrêter si le contact clique un lien" : "Auto-stop when contact clicks a link"}
        </label>
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={rampUp} onChange={(e) => setRampUp(e.target.checked)} />
          {fr ? "Montée en cadence progressive" : "Progressive daily ramp-up"}
        </label>
      </div>

      {mailboxes.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-medium text-muted-foreground">
            {fr ? "Rotation entre boîtes d'envoi (laisser vide = boîte par défaut)" : "Mailbox rotation (empty = default)"}
          </p>
          <div className="flex flex-wrap gap-2">
            {mailboxes.map((mb) => (
              <label key={mb.id} className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1">
                <input type="checkbox" checked={mailboxIds.includes(mb.id)} onChange={() => toggleBox(mb.id)} />
                <span>{mb.label || mb.from_email}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-5">
        <label className="space-y-1">
          <span className="text-muted-foreground">{fr ? "Délai min (sec)" : "Min delay (s)"}</span>
          <Input className="h-8 text-xs" type="number" min={10} max={3600} value={minDelay} onChange={(e) => setMinDelay(Number(e.target.value))} />
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground">{fr ? "Délai max (sec)" : "Max delay (s)"}</span>
          <Input className="h-8 text-xs" type="number" min={10} max={7200} value={maxDelay} onChange={(e) => setMaxDelay(Number(e.target.value))} />
        </label>
        <label className="space-y-1">
          <span className="text-muted-foreground">{fr ? "Plafond / jour" : "Daily cap"}</span>
          <Input className="h-8 text-xs" type="number" min={1} max={500} value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} />
        </label>
        {rampUp && (
          <>
            <label className="space-y-1">
              <span className="text-muted-foreground">{fr ? "Départ / jour" : "Start / day"}</span>
              <Input className="h-8 text-xs" type="number" min={1} max={200} value={rampStart} onChange={(e) => setRampStart(Number(e.target.value))} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">{fr ? "+ par jour" : "+ per day"}</span>
              <Input className="h-8 text-xs" type="number" min={0} max={100} value={rampInc} onChange={(e) => setRampInc(Number(e.target.value))} />
            </label>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
          {fr ? "Enregistrer ces réglages" : "Save settings"}
        </Button>
        {lists.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              value={listId}
              onChange={(e) => setListId(e.target.value)}
            >
              <option value="">{fr ? "Inscrire une liste…" : "Enroll a list…"}</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <Button size="sm" variant="outline" disabled={!listId || enrollMut.isPending} onClick={() => enrollMut.mutate()}>
              {fr ? "Inscrire" : "Enroll"}
            </Button>
          </div>
        )}
      </div>

      {enrollments.length > 0 && (
        <div className="space-y-1">
          <p className="font-medium text-muted-foreground">
            {fr ? `Contacts inscrits (${enrollments.length})` : `Enrolled contacts (${enrollments.length})`}
          </p>
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-border bg-background p-2">
            {enrollments.slice(0, 25).map((e) => {
              const lbl = STATUS_LABEL[e.status];
              return (
                <div key={e.id} className="flex items-center justify-between gap-2 border-b border-border/40 pb-1 last:border-0">
                  <span className="truncate">{e.email}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">
                      {fr ? `Étape ${e.current_step}` : `Step ${e.current_step}`} · {lbl ? (fr ? lbl[0] : lbl[1]) : e.status}
                    </span>
                    <button
                      type="button"
                      className="text-destructive hover:underline"
                      onClick={() => removeEnr({ data: { id: e.id } }).then(invalidate)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}