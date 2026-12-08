CREATE INDEX IF NOT EXISTS idx_sequence_enrollments_active_sequence
  ON public.sequence_enrollments (sequence_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_warmup_plans_enabled_user
  ON public.warmup_plans (user_id)
  WHERE enabled = true;

CREATE INDEX IF NOT EXISTS idx_campaign_recipients_pending_due
  ON public.campaign_recipients (scheduled_for)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.refresh_smart_sequence_schedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  should_run boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.sequence_enrollments AS enrollment
    JOIN public.sequences AS sequence ON sequence.id = enrollment.sequence_id
    WHERE enrollment.status = 'active'
      AND sequence.status = 'active'
  ) INTO should_run;

  -- Job id 4 is the existing managed run-smart-sequences schedule.
  PERFORM cron.alter_job(4, active := should_run);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_smart_sequence_schedule() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_warmup_schedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  should_run boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.warmup_plans WHERE enabled = true
  ) INTO should_run;

  -- Job id 5 is the existing managed run-mailbox-warmup schedule.
  PERFORM cron.alter_job(5, active := should_run);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_warmup_schedule() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER refresh_smart_sequence_schedule_from_enrollments
AFTER INSERT OR DELETE OR UPDATE OF status, sequence_id ON public.sequence_enrollments
FOR EACH STATEMENT
EXECUTE FUNCTION public.refresh_smart_sequence_schedule();

CREATE TRIGGER refresh_smart_sequence_schedule_from_sequences
AFTER INSERT OR DELETE OR UPDATE OF status ON public.sequences
FOR EACH STATEMENT
EXECUTE FUNCTION public.refresh_smart_sequence_schedule();

CREATE TRIGGER refresh_warmup_schedule_from_plans
AFTER INSERT OR DELETE OR UPDATE OF enabled ON public.warmup_plans
FOR EACH STATEMENT
EXECUTE FUNCTION public.refresh_warmup_schedule();

SELECT cron.alter_job(4, active := EXISTS (
  SELECT 1
  FROM public.sequence_enrollments AS enrollment
  JOIN public.sequences AS sequence ON sequence.id = enrollment.sequence_id
  WHERE enrollment.status = 'active'
    AND sequence.status = 'active'
));

SELECT cron.alter_job(5, active := EXISTS (
  SELECT 1 FROM public.warmup_plans WHERE enabled = true
));