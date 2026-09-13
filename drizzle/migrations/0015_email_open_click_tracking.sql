-- Real open/click tracking per recipient
ALTER TABLE public.campaign_recipients
  ADD COLUMN IF NOT EXISTS track_token TEXT,
  ADD COLUMN IF NOT EXISTS opens_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clicks_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_click_url TEXT,
  ADD COLUMN IF NOT EXISTS provider_message_id TEXT;

UPDATE public.campaign_recipients
SET track_token = replace(gen_random_uuid()::text, '-', '')
WHERE track_token IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS campaign_recipients_track_token_key
  ON public.campaign_recipients (track_token);

-- Stamp opens and clicks from the public tracking endpoints without exposing rows.
CREATE OR REPLACE FUNCTION public.track_email_event(_token TEXT, _kind TEXT, _url TEXT DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec public.campaign_recipients;
BEGIN
  SELECT * INTO rec FROM public.campaign_recipients WHERE track_token = _token;
  IF rec.id IS NULL THEN
    RETURN;
  END IF;

  IF _kind = 'click' THEN
    UPDATE public.campaign_recipients
    SET clicks_count = clicks_count + 1,
        clicked_at = COALESCE(clicked_at, now()),
        opened_at = COALESCE(opened_at, now()),
        opens_count = GREATEST(opens_count, 1),
        last_click_url = COALESCE(_url, last_click_url),
        status = CASE WHEN status IN ('pending', 'sent', 'opened') THEN 'clicked' ELSE status END
    WHERE id = rec.id;

    IF rec.clicked_at IS NULL THEN
      UPDATE public.campaigns SET clicks = clicks + 1 WHERE id = rec.campaign_id;
      IF rec.opened_at IS NULL THEN
        UPDATE public.campaigns SET opens = opens + 1 WHERE id = rec.campaign_id;
      END IF;
    END IF;
  ELSE
    UPDATE public.campaign_recipients
    SET opens_count = opens_count + 1,
        opened_at = COALESCE(opened_at, now()),
        status = CASE WHEN status IN ('pending', 'sent') THEN 'opened' ELSE status END
    WHERE id = rec.id;

    IF rec.opened_at IS NULL THEN
      UPDATE public.campaigns SET opens = opens + 1 WHERE id = rec.campaign_id;
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.track_email_event(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_email_event(TEXT, TEXT, TEXT) TO service_role;
