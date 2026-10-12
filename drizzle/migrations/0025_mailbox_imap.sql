ALTER TABLE public.mailboxes
  ADD COLUMN IF NOT EXISTS imap_host text,
  ADD COLUMN IF NOT EXISTS imap_port integer,
  ADD COLUMN IF NOT EXISTS imap_user text,
  ADD COLUMN IF NOT EXISTS imap_secret_ciphertext text,
  ADD COLUMN IF NOT EXISTS imap_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS imap_last_sync_at timestamptz,
  ADD COLUMN IF NOT EXISTS imap_error text;
CREATE INDEX IF NOT EXISTS mail_messages_user_provider_idx ON public.mail_messages(user_id, provider_message_id);