CREATE TABLE IF NOT EXISTS public.app_branding (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  app_name text NOT NULL DEFAULT 'Inboxly',
  short_name text NOT NULL DEFAULT '',
  logo_data_url text,
  favicon_data_url text,
  theme_color text NOT NULL DEFAULT '#1D4ED8',
  background_color text NOT NULL DEFAULT '#FFFFFF',
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_branding TO authenticated;
GRANT ALL ON public.app_branding TO service_role;

ALTER TABLE public.app_branding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own branding" ON public.app_branding;
CREATE POLICY "Users read own branding" ON public.app_branding
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own branding" ON public.app_branding;
CREATE POLICY "Users insert own branding" ON public.app_branding
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own branding" ON public.app_branding;
CREATE POLICY "Users update own branding" ON public.app_branding
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own branding" ON public.app_branding;
CREATE POLICY "Users delete own branding" ON public.app_branding
  FOR DELETE TO authenticated USING (auth.uid() = user_id);