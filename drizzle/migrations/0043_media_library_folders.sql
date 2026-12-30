CREATE TABLE public.media_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT media_folders_user_name_unique UNIQUE (user_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.media_folders TO authenticated;
GRANT ALL ON public.media_folders TO service_role;

ALTER TABLE public.media_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own media folders"
ON public.media_folders
FOR ALL
TO authenticated
USING (user_id = (select auth.uid()))
WITH CHECK (user_id = (select auth.uid()));

CREATE INDEX media_folders_user_id_idx ON public.media_folders (user_id, created_at DESC);

ALTER TABLE public.media_assets
ADD COLUMN folder_id uuid REFERENCES public.media_folders(id) ON DELETE SET NULL;

CREATE INDEX media_assets_folder_id_idx ON public.media_assets (folder_id);
CREATE INDEX media_assets_user_folder_created_idx ON public.media_assets (user_id, folder_id, created_at DESC);