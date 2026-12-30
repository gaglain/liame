ALTER TABLE public.media_assets ADD COLUMN share_token text;
CREATE UNIQUE INDEX media_assets_share_token_key ON public.media_assets (share_token) WHERE share_token IS NOT NULL;

CREATE TABLE public.document_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  asset_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  email text,
  source text,
  source_id uuid,
  page_count integer NOT NULL DEFAULT 0,
  pages jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_seconds integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, DELETE ON public.document_views TO authenticated;
GRANT ALL ON public.document_views TO service_role;

ALTER TABLE public.document_views ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own document views read" ON public.document_views
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own document views delete" ON public.document_views
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX document_views_user_started_idx ON public.document_views (user_id, started_at DESC);
CREATE INDEX document_views_asset_started_idx ON public.document_views (asset_id, started_at DESC);
CREATE INDEX document_views_contact_idx ON public.document_views (contact_id, started_at DESC) WHERE contact_id IS NOT NULL;