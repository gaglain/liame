import { Check, CircleHelp, X } from "lucide-react";
import { formatSlot, VOTES, VOTE_LABEL, type DateFormat, type Vote } from "@/lib/forms-shared";
import type { SlotTally } from "@/lib/forms-summary";

const ICON: Record<Vote, typeof Check> = { yes: Check, maybe: CircleHelp, no: X };
const TONE: Record<Vote, string> = { yes: "bg-primary/15 text-primary", maybe: "bg-muted text-foreground", no: "bg-destructive/10 text-destructive" };

/** Framadate-style grid: one column per proposed date, one line per participant, totals at the bottom. */
export function DatePollTable({ slots, dateFormat, tallies, best, rows, mine, onVote }: {
  slots: string[]; dateFormat: DateFormat; tallies?: SlotTally[] | undefined; best?: string[] | undefined;
  rows?: { name: string; votes: Record<string, Vote> }[] | undefined;
  mine?: Record<string, Vote | undefined>; onVote?: (slot: string, vote: Vote | undefined) => void;
}) {
  const list = slots.filter(Boolean);
  if (!list.length) return <p className="text-sm text-muted-foreground">Aucune date proposée.</p>;
  const tally = (slot: string) => tallies?.find((t) => t.slot === slot);
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-muted/60">
            <th className="p-2 text-left font-medium text-muted-foreground">{rows || mine ? "Participant" : ""}</th>
            {list.map((s) => { const [d, t] = formatSlot(s, dateFormat).split(" "); return (
              <th key={s} className={`min-w-24 p-2 text-center font-medium ${best?.includes(s) ? "bg-primary/15 text-primary" : ""}`}>
                <div>{d}</div>{t && <div className="text-xs font-normal">{t}</div>}
              </th>); })}
          </tr>
        </thead>
        <tbody>
          {(rows ?? []).map((r, i) => (
            <tr key={i} className="border-t">
              <td className="max-w-40 truncate p-2">{r.name}</td>
              {list.map((s) => { const v = r.votes[s]; const I = v ? ICON[v] : null; return (
                <td key={s} className="p-1 text-center">{v && I ? <span title={VOTE_LABEL[v]} className={`inline-flex h-7 w-full items-center justify-center rounded ${TONE[v]}`}><I className="h-4 w-4" /></span> : <span className="text-muted-foreground">—</span>}</td>); })}
            </tr>
          ))}
          {mine && onVote && (
            <tr className="border-t bg-background">
              <td className="p-2 font-medium">Votre choix</td>
              {list.map((s) => (
                <td key={s} className="p-1">
                  <div className="flex justify-center gap-1" role="group" aria-label={formatSlot(s, dateFormat)}>
                    {VOTES.map((v) => { const I = ICON[v]; const on = mine[s] === v; return (
                      <button key={v} type="button" title={VOTE_LABEL[v]} aria-label={`${VOTE_LABEL[v]} — ${formatSlot(s, dateFormat)}`} aria-pressed={on}
                        onClick={() => onVote(s, on ? undefined : v)}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded border transition ${on ? `${TONE[v]} border-current` : "text-muted-foreground hover:bg-muted"}`}><I className="h-4 w-4" /></button>); })}
                  </div>
                </td>
              ))}
            </tr>
          )}
          {tallies && (
            <tr className="border-t bg-muted/40 text-center text-xs">
              <td className="p-2 text-left font-medium">Total</td>
              {list.map((s) => { const t = tally(s); return (
                <td key={s} className={`p-2 ${best?.includes(s) ? "font-semibold text-primary" : ""}`}>
                  <div className="text-sm">{t?.yes ?? 0} oui</div>
                  <div className="text-muted-foreground">{t?.maybe ?? 0} si besoin · {t?.no ?? 0} non</div>
                </td>); })}
            </tr>
          )}
        </tbody>
      </table>
      {mine && <p className="border-t px-2 py-1.5 text-xs text-muted-foreground">✓ Oui · ? Si besoin · ✕ Non</p>}
    </div>
  );
}
