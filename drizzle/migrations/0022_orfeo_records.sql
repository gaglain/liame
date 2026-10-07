CREATE TABLE public.orfeo_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  connection_id uuid REFERENCES public.api_connections(id) ON DELETE CASCADE,
  resource text NOT NULL,
  external_id text NOT NULL,
  label text NOT NULL DEFAULT '',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, resource, external_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orfeo_records TO authenticated;
GRANT ALL ON public.orfeo_records TO service_role;
ALTER TABLE public.orfeo_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own orfeo records" ON public.orfeo_records FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX orfeo_records_user_resource ON public.orfeo_records(user_id, resource);
ALTER TABLE public.campaigns ADD COLUMN orfeo_record_id uuid REFERENCES public.orfeo_records(id) ON DELETE SET NULL;