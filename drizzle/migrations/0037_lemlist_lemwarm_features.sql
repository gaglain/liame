-- 1. Enrich sequences with smart stop rules, mailbox rotation, random delays and ramp-up
ALTER TABLE public.sequences
  ADD COLUMN IF NOT EXISTS stop_on_reply boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS stop_on_click boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mailbox_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS min_delay_sec integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS max_delay_sec integer NOT NULL DEFAULT 240,
  ADD COLUMN IF NOT EXISTS daily_limit integer NOT NULL DEFAULT 40,
  ADD COLUMN IF NOT EXISTS ramp_up_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ramp_up_start integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS ramp_up_increment integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS started_at timestamptz;

-- 2. Allow assigning manual sequence steps (call / LinkedIn / task) to a team member
ALTER TABLE public.sequence_steps
  ADD COLUMN IF NOT EXISTS task_assignee_id uuid;

-- 3. Sequence enrollments tracking each contact's progression
CREATE TABLE IF NOT EXISTS public.sequence_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  sequence_id uuid NOT NULL REFERENCES public.sequences(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  current_step integer NOT NULL DEFAULT 0,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_mailbox_id uuid,
  stopped_reason text,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sequence_id, contact_id)
);

CREATE INDEX IF NOT EXISTS idx_sequence_enrollments_due
  ON public.sequence_enrollments (status, next_run_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sequence_enrollments TO authenticated;
GRANT ALL ON public.sequence_enrollments TO service_role;

ALTER TABLE public.sequence_enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own sequence enrollments"
  ON public.sequence_enrollments
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4. Mailbox warm-up plans (peer-to-peer between the user's own connected mailboxes)
CREATE TABLE IF NOT EXISTS public.warmup_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  mailbox_id uuid NOT NULL REFERENCES public.mailboxes(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  daily_start integer NOT NULL DEFAULT 5,
  daily_increment integer NOT NULL DEFAULT 3,
  daily_max integer NOT NULL DEFAULT 30,
  reply_rate integer NOT NULL DEFAULT 40,
  started_at timestamptz NOT NULL DEFAULT now(),
  sent_today integer NOT NULL DEFAULT 0,
  replied_today integer NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, mailbox_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.warmup_plans TO authenticated;
GRANT ALL ON public.warmup_plans TO service_role;

ALTER TABLE public.warmup_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own warmup plans"
  ON public.warmup_plans
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. Warm-up exchange logs
CREATE TABLE IF NOT EXISTS public.warmup_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  from_mailbox_id uuid NOT NULL,
  to_mailbox_id uuid NOT NULL,
  subject text NOT NULL,
  kind text NOT NULL DEFAULT 'send',
  status text NOT NULL DEFAULT 'sent',
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_warmup_logs_user_created
  ON public.warmup_logs (user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.warmup_logs TO authenticated;
GRANT ALL ON public.warmup_logs TO service_role;

ALTER TABLE public.warmup_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own warmup logs"
  ON public.warmup_logs
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);