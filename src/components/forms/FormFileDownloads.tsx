import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { downloadFormFile } from "@/lib/form-files.functions";
import { parseFormFiles } from "@/lib/form-files";
import { Button } from "@/components/ui/button";
export function FormFileDownloads({ submissionId, fieldKey, value }: { submissionId: string; fieldKey: string; value: string }) {
  const download = useServerFn(downloadFormFile);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const files = parseFormFiles(value);
  return <div className="space-y-1">{files.map((f) => <Button key={f.path} variant="outline" size="sm" disabled={!!busy} onClick={async () => {
    setBusy(f.path); setError("");
    try { const result = await download({ data: { submissionId, key: fieldKey, path: f.path } }); window.location.assign(result.url); }
    catch (err) { setError(err instanceof Error ? err.message : "Téléchargement impossible"); }
    finally { setBusy(""); }
  }}>{busy === f.path ? "Préparation…" : `Télécharger ${f.name}`}</Button>)}{error && <p role="alert" className="text-destructive">{error}</p>}</div>;
}