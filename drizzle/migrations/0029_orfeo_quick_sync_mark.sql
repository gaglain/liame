ALTER TABLE public.api_connections ADD COLUMN IF NOT EXISTS quick_sync_mark text;
ALTER TABLE public.api_connections ADD COLUMN IF NOT EXISTS quick_sync_at timestamptz;