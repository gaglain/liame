import { createFileRoute, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { getSharedDocument, recordDocumentView, startDocumentView } from "@/lib/documents.functions";

/** Reading stops counting when the tab is hidden or nothing moved for this long. */
const IDLE_AFTER_MS = 3 * 60 * 1000;
const SAVE_EVERY_SECONDS = 10;

export const Route = createFileRoute("/d/$token")({
  validateSearch: (search: Record<string, unknown>): { r?: string } =>
    typeof search["r"] === "string" && search["r"] ? { r: search["r"] } : {},
  loader: async ({ params }) => {
    const document = await getSharedDocument({ data: { token: params.token } });
    if (!document) throw notFound();
    return document;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData?.name ?? "Document" },
      { name: "description", content: "Document partagé." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: loaderData?.name ?? "Document" },
      { property: "og:description", content: "Document partagé." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SharedDocument,
  notFoundComponent: () => (
    <main className="grid min-h-screen place-items-center bg-surface p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">Document introuvable</h1>
        <p className="mt-2 text-sm text-muted-foreground">Ce lien n'est plus valable ou le document a été retiré.</p>
      </div>
    </main>
  ),
  errorComponent: () => (
    <main className="grid min-h-screen place-items-center bg-surface p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">Document indisponible</h1>
        <p className="mt-2 text-sm text-muted-foreground">Réessayez dans un instant.</p>
      </div>
    </main>
  ),
});

function PdfPage({
  pdf,
  number,
  ratio,
  onVisible,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  ratio: number;
  onVisible: (page: number, share: number) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(number <= 2);

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const visibility = new IntersectionObserver(
      (entries) => entries.forEach((entry) => onVisible(number, entry.isIntersecting ? entry.intersectionRatio : 0)),
      { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
    );
    const proximity = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          proximity.disconnect();
        }
      },
      { rootMargin: "1200px 0px" },
    );
    visibility.observe(element);
    proximity.observe(element);
    return () => {
      visibility.disconnect();
      proximity.disconnect();
    };
  }, [number, onVisible]);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    void (async () => {
      const page = await pdf.getPage(number);
      const target = canvas.current;
      const element = holder.current;
      if (cancelled || !target || !element) return;
      const base = page.getViewport({ scale: 1 });
      const scale = (element.clientWidth / base.width) * Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      const context = target.getContext("2d");
      if (!context) return;
      const rendering = page.render({ canvasContext: context, viewport });
      task = rendering;
      await rendering.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, pdf, number]);

  return (
    <div
      ref={holder}
      data-page={number}
      className="mx-auto w-full max-w-4xl overflow-hidden rounded-md bg-card shadow-sm"
      style={{ aspectRatio: String(ratio) }}
    >
      <canvas ref={canvas} className="h-full w-full" aria-label={`Page ${number}`} />
    </div>
  );
}

function SharedDocument() {
  const document_ = Route.useLoaderData();
  const { token } = Route.useParams();
  const { r: reader } = Route.useSearch();
  const start = useServerFn(startDocumentView);
  const record = useServerFn(recordDocumentView);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(0.707);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(1);
  const shares = useRef(new Map<number, number>());
  const seconds = useRef<Record<string, number>>({});

  const onVisible = useCallback((page: number, share: number) => {
    shares.current.set(page, share);
    let best = 0;
    let bestShare = 0;
    shares.current.forEach((value, key) => {
      if (value > bestShare) {
        best = key;
        bestShare = value;
      }
    });
    if (best) setCurrent(best);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const worker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const loaded = await pdfjs.getDocument({ url: document_.url }).promise;
        const first = await loaded.getPage(1);
        const viewport = first.getViewport({ scale: 1 });
        if (cancelled) return;
        setRatio(viewport.width / viewport.height);
        setPdf(loaded);
      } catch (error) {
        console.error("pdf load failed", error);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [document_.url]);

  // Count one second on the page that fills most of the screen, while someone is really there.
  useEffect(() => {
    if (!pdf) return;
    let viewId: string | null = null;
    let stopped = false;
    let dirty = false;
    let ticks = 0;
    let lastActivity = Date.now();
    const storageKey = `doc-view:${token}`;

    const save = () => {
      if (!viewId || !dirty) return;
      dirty = false;
      void record({ data: { viewId, pages: { ...seconds.current } } }).catch(() => {
        dirty = true;
      });
    };
    const active = () => {
      lastActivity = Date.now();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };

    void (async () => {
      try {
        const known = window.sessionStorage.getItem(storageKey);
        if (known) {
          viewId = known;
          return;
        }
        const started = await start({ data: { token, pageCount: pdf.numPages, ...(reader ? { reader } : {}) } });
        if (started && !stopped) {
          viewId = started.viewId;
          window.sessionStorage.setItem(storageKey, started.viewId);
        }
      } catch {
        /* reading still works without tracking */
      }
    })();

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastActivity > IDLE_AFTER_MS) return;
      let page = 0;
      let share = 0;
      shares.current.forEach((value, key) => {
        if (value > share) {
          page = key;
          share = value;
        }
      });
      if (!page) return;
      seconds.current[String(page)] = (seconds.current[String(page)] ?? 0) + 1;
      dirty = true;
      ticks += 1;
      if (ticks % SAVE_EVERY_SECONDS === 0) save();
    }, 1000);

    const events = ["scroll", "pointermove", "pointerdown", "keydown", "touchstart"] as const;
    events.forEach((name) => window.addEventListener(name, active, { passive: true }));
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, active));
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [pdf, token, reader, start, record]);

  const downloadUrl = `${document_.url}${document_.url.includes("?") ? "&" : "?"}download=${encodeURIComponent(document_.name)}`;

  return (
    <main className="min-h-screen bg-surface">
      <header className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border bg-card px-4 py-3">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold sm:text-base">{document_.name}</h1>
          {pdf && <p className="text-xs text-muted-foreground">Page {current} / {pdf.numPages}</p>}
        </div>
        <a
          href={downloadUrl}
          className="shrink-0 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-accent"
        >
          Télécharger
        </a>
      </header>

      <div className="space-y-4 p-3 sm:p-6">
        {failed ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            L'aperçu n'a pas pu s'afficher. Utilisez le bouton « Télécharger » pour ouvrir le document.
          </p>
        ) : !pdf ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Chargement du document…</p>
        ) : (
          Array.from({ length: pdf.numPages }, (_, index) => (
            <PdfPage key={index + 1} pdf={pdf} number={index + 1} ratio={ratio} onVisible={onVisible} />
          ))
        )}
      </div>
    </main>
  );
}
