import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { getPublicForm, submitPublicForm } from "@/lib/forms.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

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
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  // Smartlink: prefill fields from URL params (?email=..&prenom=..&src=..)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const pre: Record<string, string> = {};
    p.forEach((v, k) => { if (k !== "src") pre[k] = v; });
    setAnswers((a) => ({ ...pre, ...a }));
    setSource(p.get("src") ?? document.referrer.slice(0, 200));
  }, []);

  if (!form) {
    return <main className="grid min-h-screen place-items-center bg-muted p-6 text-muted-foreground">Ce formulaire n'existe pas ou n'est plus en ligne.</main>;
  }
  const set = (k: string, v: string | string[]) => setAnswers((a) => ({ ...a, [k]: v }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending"); setError("");
    try {
      await submit({ data: { slug, answers, source } });
      if (form.settings.redirectUrl && /^https?:\/\//.test(form.settings.redirectUrl)) { window.location.href = form.settings.redirectUrl; return; }
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur"); setState("idle");
    }
  };

  return (
    <main className="min-h-screen bg-muted px-4 py-10">
      <div className="mx-auto max-w-xl rounded-lg border bg-card p-8 shadow-sm">
        {state === "done" ? (
          <div className="py-10 text-center">
            <h1 className="text-2xl font-semibold text-foreground">Merci !</h1>
            <p className="mt-2 whitespace-pre-line text-muted-foreground">{form.settings.thankYou || "Votre réponse a bien été envoyée."}</p>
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
                  {f.type === "textarea" ? (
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
            <Button type="submit" className="w-full" disabled={state === "sending"}>{state === "sending" ? "Envoi…" : form.settings.buttonLabel || "Envoyer"}</Button>
          </form>
        )}
      </div>
    </main>
  );
}
