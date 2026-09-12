ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS send_hour integer NOT NULL DEFAULT 9,
  ADD COLUMN IF NOT EXISTS sequence_id uuid REFERENCES public.sequences(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sequence_delay_days integer NOT NULL DEFAULT 0;