import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { getPublicForm, submitPublicForm } from "@/lib/forms.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { DatePollTable } from "@/components/forms/DatePollTable";
import { TimedMedia } from "@/components/forms/TimedMedia";
import { FormFileUpload } from "@/components/forms/FormFileUpload";
import { parseFormFiles } from "@/lib/form-files";
import { encodeDatePoll, encodeTimedComment, type TimedComment, type Vote } from "@/lib/forms-shared";

export const Route = createFileRoute("/f/$slug")({
  loader: ({ params }) => getPublicForm({ data: { slug: params.slug } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData?.title ?? "Formulaire" },
      { name: "description", content: loaderData?.description?.slice(0, 150) || "Répondez à ce formulaire." },
      { property: "og:title", content: loaderData?.title ?? "Formulaire" },
      { property: "og:description", content: loaderData?.description?.slice(0, 150) || "Répondez à ce formulaire." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicForm,
});

function PublicForm() {
  const form = Route.useLoaderData();
  const { slug } = Route.useParams();
  const submit = useServerFn(submitPublicForm);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [source, setSource] = useState("");
  const [votes, setVotes] = useState<Record<string, Record<string, Vote | undefined>>>({});
  const [notes, setNotes] = useState<Record<string, TimedComment[]>>({});
  const router = useRouter();
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState<Record<string, boolean>>({});

  // Smartlink: prefill fields from URL params (?email=..&prenom=..&src=..)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const pre: Record<string, string> = {};
    p.forEach((v, k) => { if (k !== "src" && !form?.fields.some((f) => f.key === k && f.type === "file")) pre[k] = v; });
    setAnswers((a) => ({ ...pre, ...a }));
    setSource(p.get("src") ?? document.referrer.slice(0, 200));
  }, []);

  if (!form) {
    return <main className="grid min-h-screen place-items-center bg-muted p-6 text-muted-foreground">Ce formulaire n'existe pas ou n'est plus en ligne.</main>;
  }
  const set = (k: string, v: string | string[]) => setAnswers((a) => ({ ...a, [k]: v }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Object.values(uploading).some(Boolean)) return;
    setState("sending"); setError("");
    try {
      const full: Record<string, string | string[]> = { ...answers };
      for (const f of form.fields) {
        if (f.type === "datepoll") full[f.key] = encodeDatePoll(votes[f.key] ?? {});
        if (f.type === "media") full[f.key] = (notes[f.key] ?? []).map(encodeTimedComment);
        if ((f.type === "datepoll" || f.type === "media") && f.required && !(full[f.key] as string[]).length) throw new Error(`Champ obligatoire : ${f.label}`);
      }
      await submit({ data: { slug, answers: full, source } });
      if (form.settings.redirectUrl && /^https?:\/\//.test(form.settings.redirectUrl)) { window.location.href = form.settings.redirectUrl; return; }
      setState("done");
      void router.invalidate(); // refresh the shared votes and comments with this answer
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur"); setState("idle");
    }
  };

  const dateFormat = form.settings.dateFormat;
  const collective = form.fields.some((f) => f.type === "datepoll" || f.type === "media");
  const results = form.settings.shareResults !== "none" && form.fields.filter((f) => f.type === "datepoll" || f.type === "media").map((f) => {
    const sh = form.shared[f.key];
    return (
      <div key={f.id} className="space-y-2 text-left">
        <h2 className="font-semibold">{f.label}</h2>
        {f.type === "datepoll"
          ? <DatePollTable slots={f.options} dateFormat={dateFormat} tallies={sh?.slots} best={sh?.best} rows={sh?.rows} />
          : <TimedMedia src={form.media[f.id] ?? ""} kind={f.mediaKind ?? "video"} comments={sh?.comments ?? []} />}
      </div>
    );
  });

  return (
    <main className="min-h-screen bg-muted px-4 py-10">
      <div className={`mx-auto ${collective ? "max-w-3xl" : "max-w-xl"} rounded-lg border bg-card p-8 shadow-sm`}>
        {state === "done" ? (
          <div className="py-10 text-center">
            <h1 className="text-2xl font-semibold text-foreground">Merci !</h1>
            <p className="mt-2 whitespace-pre-line text-muted-foreground">{form.settings.thankYou || "Votre réponse a bien été envoyée."}</p>
            {results && results.length > 0 && <div className="mt-8 space-y-8">{results}</div>}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">{form.title}</h1>
              {form.description && <p className="mt-2 whitespace-pre-line text-muted-foreground">{form.description}</p>}
            </div>
            {form.fields.map((f) => {
              const v = answers[f.key];
              const str = typeof v === "string" ? v : "";
              if (f.type === "heading") return <h2 key={f.id} className="border-t pt-4 text-lg font-semibold">{f.label}</h2>;
              return (
                <div key={f.id} className="space-y-2">
                  <Label>{f.label}{f.required && <span className="text-destructive"> *</span>}</Label>
                  {f.type === "file" ? (
                    <FormFileUpload slug={slug} fieldKey={f.key} label={f.label} files={parseFormFiles(str)} onChange={(files) => set(f.key, files.length ? JSON.stringify(files) : "")}
                      onBusy={(busy) => setUploading((old) => ({ ...old, [f.key]: busy }))} />
                  ) : f.type === "datepoll" ? (
                    <DatePollTable slots={f.options} dateFormat={dateFormat} tallies={form.shared[f.key]?.slots} best={form.shared[f.key]?.best} rows={form.shared[f.key]?.rows}
                      mine={votes[f.key] ?? {}} onVote={(slot, vote) => setVotes((v) => ({ ...v, [f.key]: { ...(v[f.key] ?? {}), [slot]: vote } }))} />
                  ) : f.type === "media" ? (
                    <TimedMedia src={form.media[f.id] ?? ""} kind={f.mediaKind ?? "video"}
                      comments={[...(form.shared[f.key]?.comments ?? []), ...(notes[f.key] ?? []).map((c, mineIndex) => ({ ...c, mineIndex }))]}
                      onAdd={(c) => setNotes((n) => ({ ...n, [f.key]: [...(n[f.key] ?? []), c].slice(0, 100) }))}
                      onRemove={(i) => setNotes((n) => ({ ...n, [f.key]: (n[f.key] ?? []).filter((_, j) => j !== i) }))} />
                  ) : f.type === "textarea" ? (
                    <Textarea required={f.required} placeholder={f.placeholder} value={str} onChange={(e) => set(f.key, e.target.value)} />
                  ) : f.type === "select" ? (
                    <select required={f.required} value={str} onChange={(e) => set(f.key, e.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
                      <option value="">—</option>
                      {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : f.type === "radio" ? (
                    <div className="space-y-1">{f.options.map((o) => (
                      <label key={o} className="flex items-center gap-2 text-sm"><input type="radio" name={f.key} required={f.required} checked={str === o} onChange={() => set(f.key, o)} />{o}</label>
                    ))}</div>
                  ) : f.type === "checkbox" ? (
                    <div className="space-y-1">{f.options.map((o) => {
                      const arr = Array.isArray(v) ? v : [];
                      return <label key={o} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={arr.includes(o)} onChange={(e) => set(f.key, e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} />{o}</label>;
                    })}</div>
                  ) : (
                    <Input required={f.required} placeholder={f.placeholder} value={str} onChange={(e) => set(f.key, e.target.value)}
                      type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} />
                  )}
                </div>
              );
            })}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={state === "sending" || Object.values(uploading).some(Boolean)}>{state === "sending" ? "Envoi…" : form.settings.buttonLabel || "Envoyer"}</Button>
          </form>
        )}
      </div>
    </main>
  );
}
