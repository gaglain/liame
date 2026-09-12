-- Campaign sending settings
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS daily_limit integer NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS editor_mode text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS html_body text,
  ADD COLUMN IF NOT EXISTS design jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS from_name text,
  ADD COLUMN IF NOT EXISTS reply_to text,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sending_domain_id uuid;

-- Per-recipient send queue (throttled by daily_limit)
CREATE TABLE IF NOT EXISTS public.campaign_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  variant text NOT NULL DEFAULT 'A',
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  send_day date NOT NULL DEFAULT current_date,
  sent_at timestamptz,
  opened_at timestamptz,
  clicked_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, email)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_recipients TO authenticated;
GRANT ALL ON public.campaign_recipients TO service_role;
ALTER TABLE public.campaign_recipients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own campaign recipients select" ON public.campaign_recipients
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own campaign recipients insert" ON public.campaign_recipients
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own campaign recipients update" ON public.campaign_recipients
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own campaign recipients delete" ON public.campaign_recipients
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS campaign_recipients_campaign_idx ON public.campaign_recipients (campaign_id, status);
CREATE INDEX IF NOT EXISTS campaign_recipients_user_idx ON public.campaign_recipients (user_id, send_day);

-- Sending domains with authentication records (SPF / DKIM / DMARC)
CREATE TABLE IF NOT EXISTS public.sending_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  domain text NOT NULL,
  from_email text,
  dkim_selector text NOT NULL DEFAULT 'inboxly',
  dkim_public_key text,
  spf_value text NOT NULL DEFAULT 'v=spf1 include:_spf.inboxly.email ~all',
  dmarc_value text NOT NULL DEFAULT 'v=DMARC1; p=quarantine; rua=mailto:dmarc@inboxly.email; pct=100; adkim=r; aspf=r',
  tracking_cname text,
  mx boolean NOT NULL DEFAULT false,
  spf boolean NOT NULL DEFAULT false,
  dkim boolean NOT NULL DEFAULT false,
  dmarc boolean NOT NULL DEFAULT false,
  score integer NOT NULL DEFAULT 0,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, domain)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sending_domains TO authenticated;
GRANT ALL ON public.sending_domains TO service_role;
ALTER TABLE public.sending_domains ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own sending domains select" ON public.sending_domains
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own sending domains insert" ON public.sending_domains
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own sending domains update" ON public.sending_domains
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own sending domains delete" ON public.sending_domains
  FOR DELETE TO authenticated USING (auth.uid() = user_id);