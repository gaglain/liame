import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

export type YouTubeHandle = { currentTime: () => number; pause: () => void; seek: (seconds: number) => void };
type Player = { getCurrentTime: () => number; getDuration: () => number; pauseVideo: () => void; seekTo: (seconds: number, allowSeekAhead: boolean) => void; playVideo: () => void; destroy: () => void };
type Api = { Player: new (element: HTMLIFrameElement, options: { events: { onReady: () => void; onStateChange: (event: { data: number }) => void; onError: () => void } }) => Player };
type YouTubeWindow = Window & { YT?: Api; onYouTubeIframeAPIReady?: () => void };
let apiPromise: Promise<Api> | null = null;

function loadApi(): Promise<Api> {
  const win = window as YouTubeWindow;
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (!apiPromise) apiPromise = new Promise((resolve, reject) => {
    const previous = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => { previous?.(); if (win.YT) resolve(win.YT); };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { apiPromise = null; reject(new Error("Lecteur YouTube indisponible")); };
    document.head.appendChild(script);
  });
  return apiPromise;
}

/** Official YouTube player: an unlisted link is embedded without copying its video. */
export function YouTubeMedia({ videoId, controlsRef, onTime, onReady }: {
  videoId: string; controlsRef?: Ref<YouTubeHandle>; onTime?: (seconds: number, duration: number) => void; onReady?: (ready: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const callbacks = useRef({ onTime, onReady });
  const [error, setError] = useState(false);
  useEffect(() => { callbacks.current = { onTime, onReady }; }, [onTime, onReady]);
  useImperativeHandle(controlsRef, () => ({
    currentTime: () => player.current?.getCurrentTime() ?? 0,
    pause: () => player.current?.pauseVideo(),
    seek: (seconds) => { player.current?.seekTo(seconds, true); player.current?.playVideo(); },
  }), []);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    let instance: Player | null = null;
    setError(false);
    callbacks.current.onReady?.(false);
    const iframe = document.createElement("iframe");
    iframe.title = "Vidéo YouTube";
    iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?enablejsapi=1&playsinline=1&origin=${encodeURIComponent(window.location.origin)}`;
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.className = "h-full w-full rounded-md";
    container.appendChild(iframe);
    const update = () => { if (alive && instance) callbacks.current.onTime?.(instance.getCurrentTime() || 0, instance.getDuration() || 0); };
    void loadApi().then((api) => {
      if (!alive) return;
      instance = new api.Player(iframe, { events: {
        onReady: () => { if (alive) { player.current = instance; callbacks.current.onReady?.(true); update(); } },
        onStateChange: ({ data }) => { clearInterval(timer); update(); if (alive && data === 1) timer = setInterval(update, 500); },
        onError: () => { if (alive) { clearInterval(timer); setError(true); callbacks.current.onReady?.(false); } },
      } });
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; clearInterval(timer); player.current = null; instance?.destroy(); container.replaceChildren(); };
  }, [videoId]);
  return <div className="space-y-2">
    <div ref={host} className="aspect-video min-h-52 w-full overflow-hidden rounded-md bg-muted" />
    {error && <p role="alert" className="text-sm text-muted-foreground">YouTube ne permet pas de lire cette vidéo ici. Vérifiez qu’elle est non répertoriée (et non privée) et que son intégration est autorisée.</p>}
    <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">Ouvrir sur YouTube</a>
  </div>;
}