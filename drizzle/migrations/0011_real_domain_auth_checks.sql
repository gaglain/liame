ALTER TABLE public.sending_domains
  ADD COLUMN IF NOT EXISTS spf_include text NOT NULL DEFAULT 'spf.brevo.com',
  ADD COLUMN IF NOT EXISTS spf_include_found boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spf_lookups integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dkim_key_bits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mx_hosts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS resolved_ips jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS blacklists jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS blacklisted_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bounce_rate numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS complaint_rate numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error text;

ALTER TABLE public.domain_checks
  ADD COLUMN IF NOT EXISTS spf_include_found boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spf_lookups integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dkim_key_bits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blacklisted_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS blacklists jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS bounce_rate numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS complaint_rate numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS auth_score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mx_hosts jsonb NOT NULL DEFAULT '[]'::jsonb;