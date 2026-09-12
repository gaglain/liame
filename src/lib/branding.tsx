import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DEFAULT_BRANDING, getBranding, type Branding } from "@/lib/branding.functions";

/** Reads the workspace branding (app name, logo, favicon, PWA colors). */
export function useBranding(): Branding {
  const fetchBranding = useServerFn(getBranding);
  const { data } = useQuery({
    queryKey: ["branding"],
    queryFn: () => fetchBranding(),
    staleTime: 60_000,
  });
  return data ?? DEFAULT_BRANDING;
}

/** Resizes an image file into a square-safe data URL usable as logo / favicon. */
export async function fileToImageDataUrl(file: File, maxSize: number): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("read_failed"));
    reader.readAsDataURL(file);
  });

  if (file.type === "image/svg+xml") return dataUrl;

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("decode_failed"));
    element.src = dataUrl;
  });

  const ratio = Math.min(1, maxSize / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * ratio));
  const height = Math.max(1, Math.round(image.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return dataUrl;
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/png");
}

function setLink(rel: string, href: string, extra?: Record<string, string>) {
  let element = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-branding="1"]`);
  if (!element) {
    element = document.createElement("link");
    element.rel = rel;
    element.dataset["branding"] = "1";
    document.head.appendChild(element);
  }
  element.href = href;
  for (const [key, value] of Object.entries(extra ?? {})) element.setAttribute(key, value);
}

/**
 * Applies the branding to the browser tab and to the installable (PWA) manifest:
 * document title, favicon, apple touch icon, theme color and manifest name/icons.
 */
export function BrandingEffects() {
  const branding = useBranding();

  useEffect(() => {
    const name = branding.appName;
    const parts = document.title.split("—");
    const head = (parts[0] ?? "").trim();
    if (parts.length > 1) document.title = `${parts.slice(0, -1).join("—").trim()} — ${name}`;
    else document.title = head.length > 0 ? head : name;

    const icon = branding.faviconDataUrl ?? branding.appIconDataUrl ?? branding.logoDataUrl;
    const appIcon = branding.appIconDataUrl ?? branding.logoDataUrl ?? branding.faviconDataUrl;
    if (icon) {
      document
        .querySelectorAll('link[rel="icon"]:not([data-branding="1"]), link[rel="apple-touch-icon"]:not([data-branding="1"])')
        .forEach((node) => node.parentElement?.removeChild(node));
      setLink("icon", icon, { type: "image/png" });
      setLink("apple-touch-icon", icon);
    }

    let themeMeta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!themeMeta) {
      themeMeta = document.createElement("meta");
      themeMeta.name = "theme-color";
      document.head.appendChild(themeMeta);
    }
    themeMeta.content = branding.themeColor;

    const manifest = {
      name: name,
      short_name: branding.shortName || name,
      start_url: "/overview",
      scope: "/",
      display: "standalone",
      theme_color: branding.themeColor,
      background_color: branding.backgroundColor,
      icons: appIcon
        ? [
            { src: appIcon, sizes: "192x192", type: "image/png", purpose: "any" },
            { src: appIcon, sizes: "512x512", type: "image/png", purpose: "any" },
            { src: appIcon, sizes: "512x512", type: "image/png", purpose: "maskable" },
          ]
        : [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          ],
    };
    document
      .querySelectorAll('link[rel="manifest"]:not([data-branding="1"])')
      .forEach((node) => node.parentElement?.removeChild(node));
    const blobUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: "application/manifest+json" }));
    setLink("manifest", blobUrl);
    return () => URL.revokeObjectURL(blobUrl);
  }, [branding]);

  return null;
}

/**
 * Tracks browser installability so the app can offer an "install" button.
 * Returns a prompt function when the browser exposes beforeinstallprompt.
 */
export function useInstallPrompt() {
  const [event, setEvent] = useState<(Event & { prompt: () => Promise<void> }) | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as Event & { prompt: () => Promise<void> });
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (window.matchMedia("(display-mode: standalone)").matches) setInstalled(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return {
    installed,
    canInstall: event !== null,
    install: async () => {
      if (!event) return;
      await event.prompt();
      setEvent(null);
    },
  };
}
