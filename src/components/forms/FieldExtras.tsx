import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormField } from "@/lib/forms-shared";
import { youtubeVideoId } from "@/lib/youtube-media";
import { YouTubeMedia } from "./YouTubeMedia";

/** Playable address of a media question for the signed-in owner. */
export function useOwnerMediaSrc(field: Pick<FormField, "mediaPath" | "mediaUrl">) {
  const [src, setSrc] = useState("");
  const path = field.mediaPath ?? ""; const url = field.mediaUrl ?? "";
  useEffect(() => {
    let live = true;
    if (!path) { setSrc(/^https:\/\//.test(url) ? url : ""); return; }
    supabase.storage.from("form-media").createSignedUrl(path, 60 * 60 * 6).then(({ data }) => { if (live) setSrc(data?.signedUrl ?? ""); });
    return () => { live = false; };
  }, [path, url]);
  return src;
}

/** Proposed dates of a date poll: a day, and optionally a time. */
export function DateSlotsEditor({ slots, onChange }: { slots: string[]; onChange: (s: string[]) => void }) {
  const set = (i: number, day: string, time: string) => onChange(slots.map((s, j) => (j === i ? (day ? (time ? `${day}T${time}` : day) : "") : s)));
  return (
    <div className="space-y-2">
      <Label className="text-xs">Dates proposées</Label>
      {slots.map((s, i) => { const [day = "", time = ""] = s.split("T"); return (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Input type="date" aria-label={`Date ${i + 1}`} className="w-44" value={day} onChange={(e) => set(i, e.target.value, time)} />
          <Input type="time" aria-label={`Heure ${i + 1} (optionnelle)`} className="w-32" value={time} disabled={!day} onChange={(e) => set(i, day, e.target.value)} />
          <Button type="button" size="icon" variant="ghost" aria-label="Retirer cette date" className="text-destructive" onClick={() => onChange(slots.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>); })}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...slots, ""])}><Plus className="mr-1 h-3 w-3" />Ajouter une date</Button>
      <p className="text-xs text-muted-foreground">L'heure est facultative. Chaque participant répond Oui, Si besoin ou Non pour chaque date.</p>
    </div>
  );
}

/** Video or audio of a media question: upload a file or paste a direct link. */
export function MediaFieldEditor({ field, onChange }: { field: FormField; onChange: (p: Partial<FormField>) => void }) {
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const src = useOwnerMediaSrc(field);
  const kind = field.mediaKind ?? "video";
  const youtubeId = youtubeVideoId(src);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 500 * 1024 * 1024) { toast.error("Fichier trop lourd : 500 Mo maximum."); return; }
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const uid = session.session?.user.id;
      if (!uid) throw new Error("Session expirée");
      const path = `${uid}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const { error } = await supabase.storage.from("form-media").upload(path, file, file.type ? { contentType: file.type } : {});
      if (error) throw new Error(error.message);
      if (field.mediaPath) void supabase.storage.from("form-media").remove([field.mediaPath]);
      onChange({ mediaPath: path, mediaUrl: "", mediaKind: file.type.startsWith("audio/") ? "audio" : "video" });
      toast.success("Média ajouté. Pensez à enregistrer le formulaire.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Envoi impossible"); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <input ref={input} type="file" accept="video/*,audio/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}><Upload className="mr-1 h-4 w-4" />{busy ? "Envoi en cours…" : field.mediaPath ? "Remplacer le fichier" : "Déposer une vidéo ou un audio"}</Button>
        <div className="min-w-56 flex-1"><Label className="text-xs">ou lien YouTube / fichier direct (https://…mp4, mp3)</Label>
          <Input placeholder="https://" value={field.mediaUrl ?? ""} disabled={!!field.mediaPath} onChange={(e) => onChange({ mediaUrl: e.target.value })} /></div>
        <div><Label className="text-xs">Type</Label>
          <select className="h-10 rounded-md border bg-background px-2 text-sm" value={kind} onChange={(e) => onChange({ mediaKind: e.target.value === "audio" ? "audio" : "video" })}>
            <option value="video">Vidéo</option><option value="audio">Audio</option>
          </select></div>
        {field.mediaPath && <Button type="button" variant="ghost" className="text-destructive" onClick={() => { void supabase.storage.from("form-media").remove([field.mediaPath]); onChange({ mediaPath: "" }); }}><Trash2 className="mr-1 h-4 w-4" />Retirer</Button>}
      </div>
      {src && (youtubeId ? <YouTubeMedia videoId={youtubeId} /> : kind === "audio" ? <audio src={src} controls preload="none" className="w-full" /> : <video src={src} controls preload="none" playsInline className="aspect-video w-full max-w-md rounded-md bg-foreground/90" />)}
      <p className="text-xs text-muted-foreground">Les participants regardent ou écoutent, puis laissent des commentaires attachés à la seconde exacte. 500 Mo maximum par fichier.</p>
    </div>
  );
}
