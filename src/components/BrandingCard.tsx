import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { fileToImageDataUrl, useBranding, useInstallPrompt } from "@/lib/branding";
import { saveBranding } from "@/lib/branding.functions";

export function BrandingCard() {
  const { t } = useI18n();
  const branding = useBranding();
  const queryClient = useQueryClient();
  const save = useServerFn(saveBranding);

  const [appName, setAppName] = useState(branding.appName);
  const [shortName, setShortName] = useState(branding.shortName);
  const [themeColor, setThemeColor] = useState(branding.themeColor);
  const [logo, setLogo] = useState<string | null>(branding.logoDataUrl);
  const [favicon, setFavicon] = useState<string | null>(branding.faviconDataUrl);
  const [appIcon, setAppIcon] = useState<string | null>(branding.appIconDataUrl);
  const { canInstall, installed, install } = useInstallPrompt();

  useEffect(() => {
    setAppName(branding.appName);
    setShortName(branding.shortName);
    setThemeColor(branding.themeColor);
    setLogo(branding.logoDataUrl);
    setFavicon(branding.faviconDataUrl);
    setAppIcon(branding.appIconDataUrl);
  }, [branding]);

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          appName: appName.trim(),
          shortName: shortName.trim(),
          themeColor,
          backgroundColor: branding.backgroundColor,
          logoDataUrl: logo,
          faviconDataUrl: favicon,
          appIconDataUrl: appIcon,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["branding"] });
      toast.success(t("brand_saved"));
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pick = async (file: File | undefined, kind: "logo" | "favicon" | "appIcon") => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(t("brand_image_only"));
      return;
    }
    try {
      const dataUrl = await fileToImageDataUrl(file, kind === "favicon" ? 128 : 512);
      if (dataUrl.length > 1_400_000) {
        toast.error(t("brand_too_big"));
        return;
      }
      if (kind === "logo") setLogo(dataUrl);
      else if (kind === "appIcon") setAppIcon(dataUrl);
      else setFavicon(dataUrl);
    } catch {
      toast.error(t("brand_image_error"));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("brand_title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-muted-foreground">{t("brand_sub")}</p>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-2">
            <label className="text-sm font-medium" htmlFor="brand-name">
              {t("brand_name")}
            </label>
            <Input id="brand-name" value={appName} maxLength={60} onChange={(event) => setAppName(event.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="brand-short">
              {t("brand_short")}
            </label>
            <Input id="brand-short" value={shortName} maxLength={24} onChange={(event) => setShortName(event.target.value)} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-sm font-medium">{t("brand_logo")}</p>
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface">
                {logo ? (
                  <img src={logo} alt={t("brand_logo")} className="h-full w-full object-contain" />
                ) : (
                  <span className="text-sm font-bold text-primary">{(appName || "A").slice(0, 1).toUpperCase()}</span>
                )}
              </span>
              <Input type="file" accept="image/*" onChange={(event) => void pick(event.target.files?.[0], "logo")} />
              {logo && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setLogo(null)}>
                  {t("brand_remove")}
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-sm font-medium">{t("brand_favicon")}</p>
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface">
                {favicon ? (
                  <img src={favicon} alt={t("brand_favicon")} className="h-8 w-8 object-contain" />
                ) : (
                  <img src="/favicon.png" alt={t("brand_favicon")} className="h-8 w-8 object-contain" />
                )}
              </span>
              <Input type="file" accept="image/*" onChange={(event) => void pick(event.target.files?.[0], "favicon")} />
              {favicon && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setFavicon(null)}>
                  {t("brand_remove")}
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium">{t("brand_app_icon")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface">
              {appIcon ? (
                <img src={appIcon} alt={t("brand_app_icon")} className="h-full w-full object-contain" />
              ) : (
                <img src="/icon-192.png" alt={t("brand_app_icon")} className="h-full w-full object-contain" />
              )}
            </span>
            <Input
              className="max-w-xs"
              type="file"
              accept="image/*"
              onChange={(event) => void pick(event.target.files?.[0], "appIcon")}
            />
            {appIcon && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setAppIcon(null)}>
                {t("brand_remove")}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{t("brand_app_icon_hint")}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-end">
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="brand-color">
              {t("brand_color")}
            </label>
            <Input
              id="brand-color"
              type="color"
              value={themeColor}
              className="h-10 w-24 p-1"
              onChange={(event) => setThemeColor(event.target.value)}
            />
          </div>
          <p className="text-sm text-muted-foreground">{t("brand_pwa_hint")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={mutation.isPending || appName.trim().length === 0} onClick={() => mutation.mutate()}>
            {mutation.isPending ? t("brand_saving") : t("brand_save")}
          </Button>
          {installed ? (
            <span className="text-sm text-success">{t("brand_installed")}</span>
          ) : canInstall ? (
            <Button type="button" variant="outline" onClick={() => void install()}>
              {t("brand_install")}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">{t("brand_install_hint")}</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
