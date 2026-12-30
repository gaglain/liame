import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getDocumentViews } from "@/lib/documents.functions";
import { formatDuration, pagesRead } from "@/lib/document-views";

/** Who opened a tracked PDF, for how long, and the time spent on each page. */
export function DocumentViews({ fr, assetId, contactId }: { fr: boolean; assetId?: string; contactId?: string }) {
  const fetchViews = useServerFn(getDocumentViews);
  const { data, isLoading, error } = useQuery({
    queryKey: ["document-views", assetId ?? null, contactId ?? null],
    queryFn: () => fetchViews({ data: { ...(assetId ? { assetId } : {}), ...(contactId ? { contactId } : {}) } }),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">{fr ? "Chargement…" : "Loading…"}</p>;
  if (error) return <p className="text-sm text-destructive">{fr ? "Lectures indisponibles pour le moment." : "Readings unavailable right now."}</p>;
  const views = data ?? [];
  if (views.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {fr
          ? "Aucune lecture pour l'instant. Envoyez le lien suivi d'un PDF dans un email : chaque ouverture apparaîtra ici, page par page."
          : "No reading yet. Send a PDF's tracked link in an email: every opening will show here, page by page."}
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {views.map((view) => {
        const read = pagesRead(view.pages);
        const longest = Math.max(1, ...Object.values(view.pages));
        const who = view.contactName || view.email || (fr ? "Visiteur non identifié" : "Unidentified visitor");
        return (
          <li key={view.id} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                {view.contactId ? (
                  <Link to="/contact/$id" params={{ id: view.contactId }} search={{}} className="text-sm font-semibold text-primary hover:underline">
                    {who}
                  </Link>
                ) : (
                  <span className="text-sm font-semibold">{who}</span>
                )}
                {view.company && <span className="text-sm text-muted-foreground"> · {view.company}</span>}
                {view.contactName && view.email && <span className="block truncate text-xs text-muted-foreground">{view.email}</span>}
              </div>
              <span className="text-xs text-muted-foreground">{new Date(view.startedAt).toLocaleString(fr ? "fr" : "en")}</span>
            </div>
            {!assetId && <p className="truncate text-sm" title={view.assetName}>{view.assetName}</p>}
            <p className="text-xs text-muted-foreground">
              {fr ? "Temps de lecture" : "Reading time"} : <span className="font-medium text-foreground">{formatDuration(view.totalSeconds)}</span>
              {" · "}
              <span className="font-medium text-foreground">{read.length}/{view.pageCount}</span> {fr ? "page(s) lue(s)" : "page(s) read"}
            </p>
            {view.pageCount > 0 && (
              <div className="flex flex-wrap items-end gap-1" role="list" aria-label={fr ? "Temps par page" : "Time per page"}>
                {Array.from({ length: view.pageCount }, (_, index) => {
                  const page = index + 1;
                  const seconds = view.pages[String(page)] ?? 0;
                  const label = `Page ${page} : ${seconds ? formatDuration(seconds) : fr ? "non lue" : "not read"}`;
                  return (
                    <div key={page} role="listitem" title={label} aria-label={label} className="flex w-6 flex-col items-center gap-0.5">
                      <div className="flex h-10 w-full items-end rounded-sm bg-muted">
                        <div className="w-full rounded-sm bg-primary" style={{ height: `${seconds ? Math.max(8, (seconds / longest) * 100) : 0}%` }} />
                      </div>
                      <span className="text-[10px] leading-none text-muted-foreground">{page}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
