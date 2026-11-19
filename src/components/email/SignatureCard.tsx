import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ClassicEditor } from "./ClassicEditor";
import { ImagePicker } from "./ImagePicker";
import { buildSignature } from "@/lib/signature";

export function useMySignature() {
  return useQuery({
    queryKey: ["my-signature"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return { html: "", photo: null as string | null };
      const { data } = await supabase.from("profiles").select("signature_html, avatar_url").eq("id", u.user.id).maybeSingle();
      return { html: data?.signature_html ?? "", photo: data?.avatar_url ?? null };
    },
  });
}

export function SignatureCard({ locale }: { locale: "fr" | "en" }) {
  const fr = locale === "fr";
  const qc = useQueryClient();
  const q = useMySignature();
  const [html, setHtml] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data && !ready) { setHtml(q.data.html); setPhoto(q.data.photo); setReady(true); } }, [q.data, ready]);

  async function save() {
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("profiles").update({ signature_html: html, avatar_url: photo }).eq("id", u.user!.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(fr ? "Signature enregistrée" : "Signature saved");
    qc.invalidateQueries({ queryKey: ["my-signature"] });
  }

  return (
    <Card style={{ boxShadow: "var(--shadow-card)" }}>
      <CardHeader><CardTitle>{fr ? "Ma signature d'email" : "My email signature"}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{fr ? "Ajoutée automatiquement en bas de chaque nouvel email que vous écrivez." : "Added automatically to every new email you write."}</p>
        <div className="flex items-center gap-3">
          {photo ? <img src={photo} alt="" className="h-16 w-16 rounded-full object-cover" /> : <div className="h-16 w-16 rounded-full bg-muted" />}
          <ImagePicker locale={locale} label={fr ? "Photo de profil" : "Profile photo"} onSelect={setPhoto} />
          {photo && <Button variant="ghost" size="sm" onClick={() => setPhoto(null)}>{fr ? "Retirer" : "Remove"}</Button>}
        </div>
        {ready && <ClassicEditor html={html} onChange={setHtml} locale={locale} />}
        <div>
          <div className="mb-1 text-sm font-medium">{fr ? "Aperçu" : "Preview"}</div>
          <div className="rounded-md border bg-card p-3 text-sm" dangerouslySetInnerHTML={{ __html: buildSignature(html, photo) }} />
        </div>
        <Button disabled={busy} onClick={save}>{fr ? "Enregistrer la signature" : "Save signature"}</Button>
      </CardContent>
    </Card>
  );
}
