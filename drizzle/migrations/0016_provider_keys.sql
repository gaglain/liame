CREATE TABLE public.provider_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  provider text NOT NULL DEFAULT 'hunter'
    CHECK (provider IN ('dropcontact','apollo','hunter','clearbit','custom')),
  base_url text NOT NULL DEFAULT '',
  secret_ciphertext text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','connected','error')),
  last_error text,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_keys TO authenticated;
GRANT ALL ON public.provider_keys TO service_role;
ALTER TABLE public.provider_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own provider_keys select" ON public.provider_keys
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own provider_keys insert" ON public.provider_keys
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own provider_keys update" ON public.provider_keys
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own provider_keys delete" ON public.provider_keys
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX provider_keys_user_idx ON public.provider_keys(user_id);