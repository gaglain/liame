ALTER TABLE public.mail_messages
  ADD COLUMN IF NOT EXISTS track_token text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS bounced_at timestamptz,
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS clicked_at timestamptz,
  ADD COLUMN IF NOT EXISTS opens_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clicks_count integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS mail_messages_track_token_idx ON public.mail_messages(track_token) WHERE track_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS mail_messages_provider_id_idx ON public.mail_messages(provider_message_id);

CREATE OR REPLACE FUNCTION public.track_email_event(_token text, _kind text, _url text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  rec public.campaign_recipients;
  mm public.mail_messages;
  cname text;
BEGIN
  SELECT * INTO rec FROM public.campaign_recipients WHERE track_token = _token;
  IF rec.id IS NULL THEN
    SELECT * INTO mm FROM public.mail_messages WHERE track_token = _token;
    IF mm.id IS NULL THEN RETURN; END IF;
    IF _kind = 'click' THEN
      UPDATE public.mail_messages SET clicks_count = clicks_count + 1, clicked_at = COALESCE(clicked_at, now()),
        opened_at = COALESCE(opened_at, now()), opens_count = GREATEST(opens_count, 1),
        status = CASE WHEN status IN ('sent','delivered','opened') THEN 'clicked' ELSE status END
      WHERE id = mm.id;
      IF mm.clicked_at IS NULL THEN
        INSERT INTO public.notifications(user_id, kind, title, body, link)
        VALUES (mm.user_id, 'click', mm.to_email || ' a cliqué', mm.subject || COALESCE(' · ' || _url, ''), '/inbox');
      END IF;
    ELSE
      UPDATE public.mail_messages SET opens_count = opens_count + 1, opened_at = COALESCE(opened_at, now()),
        status = CASE WHEN status IN ('sent','delivered') THEN 'opened' ELSE status END
      WHERE id = mm.id;
      IF mm.opened_at IS NULL THEN
        INSERT INTO public.notifications(user_id, kind, title, body, link)
        VALUES (mm.user_id, 'open', mm.to_email || ' a ouvert votre email', mm.subject, '/inbox');
      END IF;
    END IF;
    RETURN;
  END IF;
  SELECT name INTO cname FROM public.campaigns WHERE id = rec.campaign_id;
  IF _kind = 'click' THEN
    UPDATE public.campaign_recipients
    SET clicks_count = clicks_count + 1, clicked_at = COALESCE(clicked_at, now()), opened_at = COALESCE(opened_at, now()),
        opens_count = GREATEST(opens_count, 1), last_click_url = COALESCE(_url, last_click_url),
        status = CASE WHEN status IN ('pending', 'sent', 'opened') THEN 'clicked' ELSE status END
    WHERE id = rec.id;
    IF rec.clicked_at IS NULL THEN
      UPDATE public.campaigns SET clicks = clicks + 1 WHERE id = rec.campaign_id;
      IF rec.opened_at IS NULL THEN UPDATE public.campaigns SET opens = opens + 1 WHERE id = rec.campaign_id; END IF;
      INSERT INTO public.notifications(user_id, kind, title, body, link)
      VALUES (rec.user_id, 'click', rec.email || ' a cliqué', COALESCE(cname,'') || COALESCE(' · ' || _url, ''), '/contacts-tracking');
    END IF;
  ELSE
    UPDATE public.campaign_recipients
    SET opens_count = opens_count + 1, opened_at = COALESCE(opened_at, now()),
        status = CASE WHEN status IN ('pending', 'sent') THEN 'opened' ELSE status END
    WHERE id = rec.id;
    IF rec.opened_at IS NULL THEN
      UPDATE public.campaigns SET opens = opens + 1 WHERE id = rec.campaign_id;
      INSERT INTO public.notifications(user_id, kind, title, body, link)
      VALUES (rec.user_id, 'open', rec.email || ' a ouvert votre email', cname, '/contacts-tracking');
    END IF;
  END IF;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.track_email_event(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_email_event(text, text, text) TO service_role;