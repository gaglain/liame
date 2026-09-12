-- External API connections (Orfeo, Brevo-like services, custom endpoints)
CREATE TABLE public.api_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  provider text NOT NULL DEFAULT 'custom' CHECK (provider IN ('orfeo','custom')),
  base_url text NOT NULL,
  contacts_path text NOT NULL DEFAULT '',
  auth_scheme text NOT NULL DEFAULT 'bearer' CHECK (auth_scheme IN ('bearer','token','api_key_header','query')),
  auth_header text NOT NULL DEFAULT 'Authorization',
  secret_ciphertext text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','connected','error')),
  last_error text,
  last_sync_at timestamptz,
  imported_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_connections TO authenticated;
GRANT ALL ON public.api_connections TO service_role;
ALTER TABLE public.api_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own api_connections select" ON public.api_connections
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own api_connections insert" ON public.api_connections
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own api_connections update" ON public.api_connections
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own api_connections delete" ON public.api_connections
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX api_connections_user_idx ON public.api_connections(user_id);

-- API keys other tools (Orfeo, Make, Zapier) use to push data into this app
CREATE TABLE public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, DELETE ON public.api_keys TO authenticated;
GRANT ALL ON public.api_keys TO service_role;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own api_keys select" ON public.api_keys
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own api_keys insert" ON public.api_keys
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own api_keys delete" ON public.api_keys
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX api_keys_user_idx ON public.api_keys(user_id);