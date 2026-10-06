CREATE TABLE public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null default 'open',
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own notifications read" ON public.notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own notifications update" ON public.notifications FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own notifications delete" ON public.notifications FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX notifications_user_idx ON public.notifications(user_id, created_at desc);
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;

CREATE OR REPLACE FUNCTION public.track_email_event(_token text, _kind text, _url text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  rec public.campaign_recipients;
  cname text;
BEGIN
  SELECT * INTO rec FROM public.campaign_recipients WHERE track_token = _token;
  IF rec.id IS NULL THEN RETURN; END IF;
  SELECT name INTO cname FROM public.campaigns WHERE id = rec.campaign_id;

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
      INSERT INTO public.notifications(user_id, kind, title, body, link)
      VALUES (rec.user_id, 'click', rec.email || ' a cliqué', COALESCE(cname,'') || COALESCE(' · ' || _url, ''), '/contacts-tracking');
    END IF;
  ELSE
    UPDATE public.campaign_recipients
    SET opens_count = opens_count + 1,
        opened_at = COALESCE(opened_at, now()),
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
REVOKE EXECUTE ON FUNCTION public.track_email_event(text,text,text) FROM anon, authenticated, public;