import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type Branding = {
  appName: string;
  shortName: string;
  logoDataUrl: string | null;
  faviconDataUrl: string | null;
  appIconDataUrl: string | null;
  themeColor: string;
  backgroundColor: string;
};

export const DEFAULT_BRANDING: Branding = {
  appName: "Inboxly",
  shortName: "Inboxly",
  logoDataUrl: null,
  faviconDataUrl: null,
  appIconDataUrl: null,
  themeColor: "#1D4ED8",
  backgroundColor: "#FFFFFF",
};

function rowToBranding(data: {
  app_name: string | null;
  short_name: string | null;
  logo_data_url: string | null;
  favicon_data_url: string | null;
  app_icon_data_url: string | null;
  theme_color: string | null;
  background_color: string | null;
}): Branding {
  return {
    appName: data.app_name || DEFAULT_BRANDING.appName,
    shortName: data.short_name || data.app_name || DEFAULT_BRANDING.shortName,
    logoDataUrl: data.logo_data_url ?? null,
    faviconDataUrl: data.favicon_data_url ?? null,
    appIconDataUrl: data.app_icon_data_url ?? null,
    themeColor: data.theme_color || DEFAULT_BRANDING.themeColor,
    backgroundColor: data.background_color || DEFAULT_BRANDING.backgroundColor,
  };
}

export const getBranding = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Branding> => {
    const { data } = await context.supabase
      .from("app_branding")
      .select("app_name, short_name, logo_data_url, favicon_data_url, app_icon_data_url, theme_color, background_color")
      .eq("user_id", context.userId)
      .maybeSingle();

    if (!data) return DEFAULT_BRANDING;
    return rowToBranding(data);
  });

export const getPublicBranding = createServerFn({ method: "GET" })
  .handler(async (): Promise<Branding> => {
    const supabase = await import("@/integrations/supabase/client.server").then((m) => m.supabase);
    const { data } = await supabase
      .from("app_branding")
      .select("app_name, short_name, logo_data_url, favicon_data_url, app_icon_data_url, theme_color, background_color")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!data) return DEFAULT_BRANDING;
    return rowToBranding(data);
  });

const imageDataUrl = z
  .string()
  .max(1_500_000)
  .refine((value) => value.startsWith("data:image/"), "Image invalide");

const BrandingInput = z.object({
  appName: z.string().trim().min(1).max(60),
  shortName: z.string().trim().max(24).default(""),
  logoDataUrl: imageDataUrl.nullable().optional(),
  faviconDataUrl: imageDataUrl.nullable().optional(),
  appIconDataUrl: imageDataUrl.nullable().optional(),
  themeColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default(DEFAULT_BRANDING.themeColor),
  backgroundColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default(DEFAULT_BRANDING.backgroundColor),
});

export const saveBranding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => BrandingInput.parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("app_branding").upsert(
      {
        user_id: context.userId,
        app_name: data.appName,
        short_name: data.shortName,
        logo_data_url: data.logoDataUrl ?? null,
        favicon_data_url: data.faviconDataUrl ?? null,
        app_icon_data_url: data.appIconDataUrl ?? null,
        theme_color: data.themeColor,
        background_color: data.backgroundColor,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });
