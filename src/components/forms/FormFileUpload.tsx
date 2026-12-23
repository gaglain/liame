import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { prepareFormFile } from "@/lib/form-files.functions";
import { FORM_FILE_MAX, type FormFile } from "@/lib/form-files";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function FormFileUpload({ slug, fieldKey, label, files, onChange, onBusy }: {
  slug: string; fieldKey: string; label: string; files: FormFile[]; onChange: (files: FormFile[]) => void; onBusy: (busy: boolean) => void;
}) {
  const prepare = useServerFn(prepareFormFile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div className="space-y-2">
    <Input type="file" multiple aria-label={label} disabled={busy} onChange={async (e) => {
      const input = e.currentTarget;
      const selected = Array.from(input.files ?? []);
      setBusy(true); onBusy(true); setError("");
      const next = [...files];
      try {
        for (const file of selected) {
          if (!file.size || file.size > FORM_FILE_MAX) throw new Error("Chaque fichier doit être non vide et ne pas dépasser 50 Mo.");
          const signed = await prepare({ data: { slug, key: fieldKey, name: file.name, size: file.size } });
          const { error: uploadError } = await supabase.storage.from("form-uploads").uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type || "application/octet-stream" });
          if (uploadError) throw new Error("Le dépôt a échoué. Réessayez.");
          next.push({ path: signed.path, name: file.name, size: file.size });
          onChange([...next]);
        }
      } catch (err) { setError(err instanceof Error ? err.message : "Dépôt impossible"); }
      finally { setBusy(false); onBusy(false); input.value = ""; }
    }} />
    <p className="text-xs text-muted-foreground">Plusieurs fichiers possibles · 50 Mo maximum par fichier · visibles uniquement par le propriétaire du formulaire.</p>
    {busy && <p role="status" className="text-sm">Dépôt en cours…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <ul>{files.map((f) => <li key={f.path} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 break-all">{f.name}</span><Button type="button" size="sm" variant="ghost" disabled={busy} aria-label={`Retirer ${f.name}`} onClick={() => onChange(files.filter((x) => x.path !== f.path))}>Retirer</Button></li>)}</ul>
  </div>;
}