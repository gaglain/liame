import { useRef, useState } from "react";
import { Check, FileText, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getLibrary, registerMedia } from "@/lib/library.functions";
import { ALL_MEDIA, UNFILED_MEDIA, filterMediaByFolder } from "@/lib/media-library";

export type PickedMedia = {
  id: string;
  name: string;
  path: string;
  mime_type: string | null;
  size_bytes: number;
  public_url: string | null;
};

/**
 * Lets the user reuse a file already in the media library (or add one to it)
 * from anywhere in the app: attachments, tracked PDF links, images.
 */
export function MediaPickerDialog({
  open,
  onOpenChange,
  locale,
  only = "all",
  multiple = false,
  maxBytes,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: "fr" | "en";
  only?: "all" | "pdf";
  multiple?: boolean;
  maxBytes?: number;
  onPick: (files: PickedMedia[]) => void;
}) {
  const fr = locale === "fr";
  const inputRef = useRef<HTMLInputElement>(null);
  const [folder, setFolder] = useState(ALL_MEDIA);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const queryClient = useQueryClient();
  const fetchLibrary = useServerFn(getLibrary);
  const register = useServerFn(registerMedia);
  const { data, isLoading } = useQuery({ queryKey: ["library"], queryFn: () => fetchLibrary(), enabled: open });

  const folders = data?.folders ?? [];
  const all = (data?.media ?? []).filter((item) => only === "all" || item.mime_type === "application/pdf");
  const items = filterMediaByFolder(all, folder).filter((item) => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const tooBig = (size: number) => maxBytes !== undefined && size > maxBytes;
  const limitLabel = maxBytes ? `${Math.round(maxBytes / 1024 / 1024)} ${fr ? "Mo" : "MB"}` : "";

  const close = () => {
    setSelected(new Set());
    onOpenChange(false);
  };

  const choose = (item: PickedMedia) => {
    if (tooBig(item.size_bytes)) return;
    if (!multiple) {
      onPick([item]);
      close();
      return;
    }
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) throw new Error(fr ? "Session expirée" : "Session expired");
      const added: string[] = [];
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) {
          toast.error(`${file.name} — ${fr ? "20 Mo maximum" : "20 MB max"}`);
          continue;
        }
        const path = `${userId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
        const { error } = await supabase.storage.from("email-media").upload(path, file);
        if (error) throw new Error(error.message);
        const saved = await register({
          data: {
            name: file.name,
            path,
            sizeBytes: file.size,
            mimeType: file.type,
            kind: file.type.startsWith("image/") ? "image" : file.type === "application/pdf" ? "document" : "file",
            ...(folder !== ALL_MEDIA && folder !== UNFILED_MEDIA ? { folderId: folder } : {}),
          },
        });
        if (!tooBig(file.size)) added.push(saved.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["library"] });
      if (multiple && added.length) setSelected((previous) => new Set([...previous, ...added]));
      toast.success(fr ? "Fichier(s) ajouté(s) à la bibliothèque." : "File(s) added to the library.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Error");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{fr ? "Bibliothèque de médias" : "Media library"}</DialogTitle>
          <DialogDescription>
            {only === "pdf"
              ? fr
                ? "Choisissez un PDF : un lien suivi sera inséré, et vous verrez qui l'a lu et quelles pages."
                : "Pick a PDF: a tracked link is inserted and you will see who read it and which pages."
              : fr
                ? "Réutilisez un fichier déjà chargé, sans le renvoyer depuis votre ordinateur."
                : "Reuse a file you already uploaded instead of sending it again."}
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          {...(only === "pdf" ? { accept: "application/pdf" } : {})}
          onChange={(event) => upload(event.target.files)}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={fr ? "Rechercher un fichier…" : "Search files…"}
              aria-label={fr ? "Rechercher dans la bibliothèque" : "Search the library"}
              className="pl-9"
            />
          </div>
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={folder}
            aria-label={fr ? "Dossier" : "Folder"}
            onChange={(event) => setFolder(event.target.value)}
          >
            <option value={ALL_MEDIA}>{fr ? "Tous les dossiers" : "All folders"}</option>
            <option value={UNFILED_MEDIA}>{fr ? "Sans dossier" : "No folder"}</option>
            {folders.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.name}</option>
            ))}
          </select>
          <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            {busy ? (fr ? "Envoi…" : "Uploading…") : fr ? "Ajouter un fichier" : "Add a file"}
          </Button>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>
        ) : items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            {fr ? "Aucun fichier ici. Ajoutez-en un pour le réutiliser partout." : "No file here. Add one to reuse it everywhere."}
          </p>
        ) : (
          <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-auto sm:grid-cols-4">
            {items.map((item) => {
              const disabled = tooBig(item.size_bytes);
              const active = selected.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={multiple ? active : undefined}
                  onClick={() => choose(item)}
                  className={`relative min-w-0 space-y-1 rounded-lg border p-2 text-left ${active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary"} ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
                >
                  {item.kind === "image" && item.public_url ? (
                    <img src={item.public_url} alt="" loading="lazy" width={200} height={96} className="h-20 w-full rounded object-cover" />
                  ) : (
                    <div className="flex h-20 items-center justify-center rounded bg-surface text-muted-foreground">
                      <FileText className="h-7 w-7" />
                    </div>
                  )}
                  <p className="truncate text-xs font-medium" title={item.name}>{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(item.size_bytes / 1024).toFixed(0)} Ko{disabled ? ` · ${fr ? "plus de" : "over"} ${limitLabel}` : ""}
                  </p>
                  {active && (
                    <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {multiple && (
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>{fr ? "Annuler" : "Cancel"}</Button>
            <Button
              type="button"
              disabled={selected.size === 0}
              onClick={() => {
                onPick(all.filter((item) => selected.has(item.id)));
                close();
              }}
            >
              {fr ? `Joindre (${selected.size})` : `Attach (${selected.size})`}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
