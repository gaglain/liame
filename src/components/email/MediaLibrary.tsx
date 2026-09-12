import { useRef, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { deleteMedia, registerMedia } from "@/lib/library.functions";

export type MediaAsset = {
  id: string;
  name: string;
  path: string;
  kind: string;
  mime_type: string | null;
  size_bytes: number;
  public_url: string | null;
  project_id: string | null;
};

export function MediaLibrary({
  items,
  locale,
  projectId,
}: {
  items: MediaAsset[];
  locale: "fr" | "en";
  projectId?: string;
}) {
  const fr = locale === "fr";
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const register = useServerFn(registerMedia);
  const removeAsset = useServerFn(deleteMedia);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["library"] });

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeAsset({ data: { id } }),
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error"),
  });

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) throw new Error(fr ? "Session expirée" : "Session expired");

      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) {
          toast.error(`${file.name} — ${fr ? "20 Mo maximum" : "20 MB max"}`);
          continue;
        }
        const path = `${userId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
        const { error } = await supabase.storage.from("email-media").upload(path, file);
        if (error) throw new Error(error.message);
        await register({
          data: {
            name: file.name,
            path,
            sizeBytes: file.size,
            mimeType: file.type,
            kind: file.type.startsWith("image/") ? "image" : file.type === "application/pdf" ? "document" : "file",
            ...(projectId ? { projectId } : {}),
          },
        });
      }
      refresh();
      toast.success(fr ? "Fichier(s) ajouté(s) à la bibliothèque." : "File(s) added to the library.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Error");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,application/pdf"
        hidden
        onChange={(e) => upload(e.target.files)}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy
          ? fr
            ? "Envoi…"
            : "Uploading…"
          : fr
            ? "Ajouter une image ou un PDF"
            : "Add an image or a PDF"}
      </Button>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {fr
            ? "Aucun fichier. Vos images et PDF réutilisables apparaîtront ici."
            : "No file yet. Your reusable images and PDFs will show up here."}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <div key={item.id} className="space-y-2 rounded-lg border border-border p-2">
              {item.kind === "image" && item.public_url ? (
                <img src={item.public_url} alt={item.name} className="h-24 w-full rounded object-cover" />
              ) : (
                <div className="flex h-24 items-center justify-center rounded bg-surface text-xs text-muted-foreground">
                  PDF
                </div>
              )}
              <p className="truncate text-xs font-medium">{item.name}</p>
              <p className="text-xs text-muted-foreground">{(item.size_bytes / 1024).toFixed(0)} Ko</p>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={async () => {
                    if (!item.public_url) return;
                    await navigator.clipboard.writeText(item.public_url);
                    toast.success(fr ? "Lien copié" : "Link copied");
                  }}
                >
                  {fr ? "Copier le lien" : "Copy link"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-destructive"
                  onClick={() => removeMutation.mutate(item.id)}
                >
                  ✕
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
