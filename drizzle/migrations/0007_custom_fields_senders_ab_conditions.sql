ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.sequence_steps ADD COLUMN IF NOT EXISTS condition_logic text NOT NULL DEFAULT 'and';
ALTER TABLE public.sequence_steps ADD COLUMN IF NOT EXISTS conditions jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS ab_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS ab_split integer NOT NULL DEFAULT 50;
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS body_b text;
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS html_body_b text;
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS sender_identity_id uuid;

CREATE TABLE public.custom_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL DEFAULT 'text',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_fields TO authenticated;
GRANT ALL ON public.custom_fields TO service_role;
ALTER TABLE public.custom_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own custom fields" ON public.custom_fields FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.sender_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_name text NOT NULL DEFAULT '',
  from_email text NOT NULL,
  reply_to text,
  sending_domain_id uuid REFERENCES public.sending_domains(id) ON DELETE SET NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sender_identities TO authenticated;
GRANT ALL ON public.sender_identities TO service_role;
ALTER TABLE public.sender_identities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own sender identities" ON public.sender_identities FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_sender_identity_fkey FOREIGN KEY (sender_identity_id)
  REFERENCES public.sender_identities(id) ON DELETE SET NULL;