import { useRef, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { getLibrary, registerMedia } from "@/lib/library.functions";
import { ALL_MEDIA, UNFILED_MEDIA, filterMediaByFolder } from "@/lib/media-library";

/**
 * Upload an image from the computer or pick one already stored in the library,
 * then hand its URL back to the editor.
 */
export function ImagePicker({
  locale,
  onSelect,
  label,
}: {
  locale: "fr" | "en";
  onSelect: (url: string) => void;
  label?: string;
}) {
  const fr = locale === "fr";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [folderFilter, setFolderFilter] = useState(ALL_MEDIA);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const fetchLibrary = useServerFn(getLibrary);
  const register = useServerFn(registerMedia);
  const { data } = useQuery({ queryKey: ["library"], queryFn: () => fetchLibrary(), enabled: open });
  const folders = data?.folders ?? [];
  const allImages = (data?.media ?? []).filter((m) => m.kind === "image" && m.public_url);
  const images = filterMediaByFolder(allImages, folderFilter);

  const upload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error(fr ? "20 Mo maximum" : "20 MB max");
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) throw new Error(fr ? "Session expirée" : "Session expired");

      const path = `${userId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const { error } = await supabase.storage.from("email-media").upload(path, file);
      if (error) throw new Error(error.message);
      const saved = await register({
        data: {
          name: file.name,
          path,
          sizeBytes: file.size,
          mimeType: file.type,
          kind: "image",
          ...(folderFilter !== ALL_MEDIA && folderFilter !== UNFILED_MEDIA ? { folderId: folderFilter } : {}),
        },
      });
      queryClient.invalidateQueries({ queryKey: ["library"] });
      if (saved.url) {
        onSelect(saved.url);
        setOpen(false);
        toast.success(fr ? "Image ajoutée" : "Image added");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files)} />
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(!open)}>
        {label ?? (fr ? "Image" : "Image")}
      </Button>

      {open && (
        <div className="space-y-2 rounded-md border border-border bg-card p-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? (fr ? "Envoi…" : "Uploading…") : fr ? "Charger une image" : "Upload an image"}
          </Button>
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            value={folderFilter}
            aria-label={fr ? "Filtrer les images par dossier" : "Filter images by folder"}
            onChange={(event) => setFolderFilter(event.target.value)}
          >
            <option value={ALL_MEDIA}>{fr ? "Tous les dossiers" : "All folders"}</option>
            <option value={UNFILED_MEDIA}>{fr ? "Sans dossier" : "No folder"}</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>{folder.name}</option>
            ))}
          </select>
          {images.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {fr ? "Aucune image stockée pour l'instant." : "No stored image yet."}
            </p>
          ) : (
            <div className="grid max-h-48 grid-cols-3 gap-2 overflow-auto">
              {images.map((image) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => {
                    onSelect(image.public_url!);
                    setOpen(false);
                  }}
                  className="overflow-hidden rounded border border-border hover:border-primary"
                >
                  <img src={image.public_url!} alt={image.name} loading="lazy" width={160} height={80} className="h-16 w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
