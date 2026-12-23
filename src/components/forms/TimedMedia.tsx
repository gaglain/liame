import { useRef, useState } from "react";
import { MessageSquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatTimecode, type TimedComment } from "@/lib/forms-shared";
import { youtubeVideoId } from "@/lib/youtube-media";
import { YouTubeMedia, type YouTubeHandle } from "./YouTubeMedia";

export type ShownComment = TimedComment & { name?: string; mineIndex?: number };

/** Video or audio player with comments pinned to the second; click a comment to jump to its moment. */
export function TimedMedia({ src, kind, comments, onAdd, onRemove }: {
  src: string; kind: "video" | "audio"; comments: ShownComment[];
  onAdd?: (c: TimedComment) => void; onRemove?: (mineIndex: number) => void;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const youtubeRef = useRef<YouTubeHandle | null>(null);
  const youtubeId = youtubeVideoId(src);
  const [youtubeReady, setYoutubeReady] = useState(false);
  const [now, setNow] = useState(0);
  const [duration, setDuration] = useState(0);
  const [text, setText] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const sorted = [...comments].sort((a, b) => a.seconds - b.seconds);
  const seek = (s: number) => { if (youtubeId) { youtubeRef.current?.seek(s); return; } const el = ref.current; if (!el) return; el.currentTime = s; void el.play().catch(() => undefined); };
  const add = () => {
    const t = text.trim(); if (!t || !onAdd) return;
    onAdd({ seconds: Math.floor(at ?? now), text: t.slice(0, 450) }); setText(""); setAt(null);
  };
  const common = {
    src, controls: true, preload: "none" as const,
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => setNow(e.currentTarget.currentTime),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
  };
  return (
    <div className="space-y-3">
      {!src ? <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Aucun média disponible.</p>
        : youtubeId ? <YouTubeMedia videoId={youtubeId} controlsRef={youtubeRef} onReady={setYoutubeReady} onTime={(seconds, length) => { setNow(seconds); setDuration(length); }} />
        : kind === "audio"
          ? <audio {...common} ref={(el) => { ref.current = el; }} className="w-full" />
          : <video {...common} ref={(el) => { ref.current = el; }} playsInline className="aspect-video w-full rounded-md bg-foreground/90" />}
      {duration > 0 && sorted.length > 0 && (
        <div className="relative h-3 rounded-full bg-muted" aria-hidden>
          <div className="absolute inset-y-0 left-0 rounded-full bg-primary/25" style={{ width: `${Math.min(100, (now / duration) * 100)}%` }} />
          {sorted.map((c, i) => (
            <button key={i} type="button" tabIndex={-1} title={`${formatTimecode(c.seconds)} — ${c.text}`} onClick={() => seek(c.seconds)}
              className="absolute top-0 h-3 w-1.5 -translate-x-1/2 rounded-full bg-primary" style={{ left: `${Math.min(100, (c.seconds / duration) * 100)}%` }} />
          ))}
        </div>
      )}
      {onAdd && src && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Input value={text} placeholder={`Votre commentaire à ${formatTimecode(at ?? now)}`} aria-label="Commentaire au minutage"
            disabled={!!youtubeId && !youtubeReady}
            onFocus={() => { setAt(youtubeId ? youtubeRef.current?.currentTime() ?? now : ref.current?.currentTime ?? now); if (youtubeId) youtubeRef.current?.pause(); else ref.current?.pause(); }}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          <Button type="button" variant="outline" onClick={add} disabled={!text.trim() || (!!youtubeId && !youtubeReady)}><MessageSquarePlus className="mr-1 h-4 w-4" />Commenter à {formatTimecode(at ?? now)}</Button>
        </div>
      )}
      {sorted.length > 0 ? (
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {sorted.map((c, i) => (
            <li key={i} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 rounded-md px-2 py-1.5 text-sm ${c.mineIndex !== undefined ? "bg-primary/10" : "bg-muted/60"}`}>
              <button type="button" onClick={() => seek(c.seconds)} className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-primary underline-offset-2 hover:underline">{formatTimecode(c.seconds)}</button>
              <span className="min-w-0 break-words">{c.name ? <strong className="mr-1">{c.name} :</strong> : c.mineIndex !== undefined ? <strong className="mr-1">Vous :</strong> : null}{c.text}</span>
              {c.mineIndex !== undefined && onRemove
                ? <button type="button" aria-label="Supprimer ce commentaire" onClick={() => onRemove(c.mineIndex!)} className="text-muted-foreground hover:text-destructive"><X className="h-4 w-4" /></button>
                : <span />}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{onAdd ? "Lancez la lecture, puis écrivez un commentaire à l'instant voulu." : "Aucun commentaire pour l'instant."}</p>}
    </div>
  );
}
