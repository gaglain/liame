CREATE TABLE public.mail_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  mailbox_id uuid REFERENCES public.mailboxes(id) ON DELETE SET NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  source text NOT NULL DEFAULT 'app',
  from_email text NOT NULL,
  from_name text,
  to_email text NOT NULL,
  cc text,
  subject text NOT NULL DEFAULT '',
  body_html text,
  body_text text,
  status text NOT NULL DEFAULT 'sent',
  error text,
  provider_message_id text,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mail_messages TO authenticated;
GRANT ALL ON public.mail_messages TO service_role;
ALTER TABLE public.mail_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own mail messages" ON public.mail_messages FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX mail_messages_user_created ON public.mail_messages(user_id, created_at DESC);
CREATE INDEX mail_messages_contact ON public.mail_messages(contact_id);
CREATE INDEX mail_messages_addr ON public.mail_messages(user_id, from_email, to_email);
ALTER TABLE public.mailboxes ADD COLUMN inbound_token text DEFAULT replace(gen_random_uuid()::text,'-','');
UPDATE public.mailboxes SET inbound_token = replace(gen_random_uuid()::text,'-','') WHERE inbound_token IS NULL;
CREATE UNIQUE INDEX mailboxes_inbound_token ON public.mailboxes(inbound_token);