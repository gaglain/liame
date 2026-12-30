import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";

/** `bucket` is set for files reused from the media library; those are never deleted here. */
export type Attachment = { name: string; path: string; size: number; type?: string; bucket?: "campaign-attachments" | "email-media" };
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export function Attachments({
  items,
  onChange,
  locale,
}: {
  items: Attachment[];
  onChange: (items: Attachment[]) => void;
  locale: "fr" | "en";
}) {
  const fr = locale === "fr";
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) throw new Error(fr ? "Session expirée" : "Session expired");

      const uploaded: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (file.size > 10 * 1024 * 1024) {
          toast.error(`${file.name} — ${fr ? "10 Mo maximum" : "10 MB max"}`);
          continue;
        }
        const path = `${userId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
        const { error } = await supabase.storage.from("campaign-attachments").upload(path, file);
        if (error) throw new Error(error.message);
        uploaded.push({ name: file.name, path, size: file.size, type: file.type });
      }
      if (uploaded.length > 0) {
        onChange([...items, ...uploaded].slice(0, 10));
        toast.success(fr ? "Pièce(s) jointe(s) ajoutée(s)." : "Attachment(s) added.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Error");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (item: Attachment) => {
    if (!item.bucket || item.bucket === "campaign-attachments") {
      await supabase.storage.from("campaign-attachments").remove([item.path]);
    }
    onChange(items.filter((i) => i.path !== item.path));
  };

  return (
    <div className="space-y-2">
      <input ref={inputRef} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? (fr ? "Envoi…" : "Uploading…") : fr ? "Ajouter une pièce jointe" : "Add attachment"}
      </Button>{" "}
      <Button type="button" variant="outline" size="sm" onClick={() => setLibraryOpen(true)}>
        {fr ? "Depuis la bibliothèque" : "From the library"}
      </Button>
      <MediaPickerDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        locale={locale}
        multiple
        maxBytes={MAX_ATTACHMENT_BYTES}
        onPick={(files) => {
          const known = new Set(items.map((item) => item.path));
          const added: Attachment[] = files
            .filter((file) => !known.has(file.path))
            .map((file) => ({
              name: file.name,
              path: file.path,
              size: file.size_bytes,
              bucket: "email-media",
              ...(file.mime_type ? { type: file.mime_type } : {}),
            }));
          if (added.length) onChange([...items, ...added].slice(0, 10));
        }}
      />
      {items.length > 0 && (
        <ul className="space-y-1 text-sm">
          {items.map((item) => (
            <li key={item.path} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
              <span className="truncate">
                {item.name}{" "}
                <span className="text-xs text-muted-foreground">
                  {(item.size / 1024).toFixed(0)} Ko{item.bucket === "email-media" ? ` · ${fr ? "bibliothèque" : "library"}` : ""}
                </span>
              </span>
              <button type="button" aria-label={fr ? `Retirer ${item.name}` : `Remove ${item.name}`} onClick={() => remove(item)} className="text-xs text-destructive">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {fr
          ? "10 Mo max par fichier. Les pièces jointes lourdes nuisent à la délivrabilité : privilégiez un lien."
          : "10 MB max per file. Heavy attachments hurt deliverability: prefer a link."}
      </p>
    </div>
  );
}
