ALTER TABLE public.chat_channels ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'channel';
ALTER TABLE public.chat_channels ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS mentions uuid[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS public.chat_channel_members (
  channel_id uuid NOT NULL REFERENCES public.chat_channels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
GRANT SELECT, INSERT, DELETE ON public.chat_channel_members TO authenticated;
GRANT ALL ON public.chat_channel_members TO service_role;
ALTER TABLE public.chat_channel_members ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_access_channel(_channel uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_approved(_uid) and exists (
    select 1 from public.chat_channels c where c.id = _channel
      and (c.kind = 'channel' or c.created_by = _uid
        or exists (select 1 from public.chat_channel_members m where m.channel_id = c.id and m.user_id = _uid)))
$$;
REVOKE EXECUTE ON FUNCTION public.can_access_channel(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_channel(uuid, uuid) TO authenticated;

CREATE POLICY "members read" ON public.chat_channel_members FOR SELECT TO authenticated USING (public.can_access_channel(channel_id, auth.uid()));
CREATE POLICY "creator adds members" ON public.chat_channel_members FOR INSERT TO authenticated
  WITH CHECK (public.is_approved(auth.uid()) AND public.is_approved(user_id) AND EXISTS (select 1 from public.chat_channels c where c.id = channel_id and c.created_by = auth.uid()));
CREATE POLICY "leave or creator removes" ON public.chat_channel_members FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR EXISTS (select 1 from public.chat_channels c where c.id = channel_id and c.created_by = auth.uid()));

DROP POLICY IF EXISTS "approved read channels" ON public.chat_channels;
CREATE POLICY "access read channels" ON public.chat_channels FOR SELECT TO authenticated USING (public.can_access_channel(id, auth.uid()));
DROP POLICY IF EXISTS "approved read messages" ON public.chat_messages;
CREATE POLICY "access read messages" ON public.chat_messages FOR SELECT TO authenticated USING (public.can_access_channel(channel_id, auth.uid()));
DROP POLICY IF EXISTS "approved post messages" ON public.chat_messages;
CREATE POLICY "access post messages" ON public.chat_messages FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.can_access_channel(channel_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.chat_message_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ch public.chat_channels; u uuid;
BEGIN
  SELECT * INTO ch FROM public.chat_channels WHERE id = NEW.channel_id;
  FOR u IN SELECT DISTINCT x FROM unnest(NEW.mentions) x WHERE x <> NEW.user_id AND public.can_access_channel(NEW.channel_id, x) LOOP
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    VALUES (u, 'mention', NEW.author_name || ' vous a mentionné' || CASE WHEN ch.kind = 'dm' THEN '' ELSE ' dans #' || ch.name END, left(NEW.body, 200), '/chat');
  END LOOP;
  IF ch.kind = 'dm' THEN
    INSERT INTO public.notifications(user_id, kind, title, body, link)
    SELECT m.user_id, 'dm', 'Message privé de ' || NEW.author_name, left(NEW.body, 200), '/chat'
    FROM public.chat_channel_members m WHERE m.channel_id = NEW.channel_id AND m.user_id <> NEW.user_id AND NOT (m.user_id = ANY(NEW.mentions));
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_message_notify() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS chat_message_notify ON public.chat_messages;
CREATE TRIGGER chat_message_notify AFTER INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.chat_message_notify();

CREATE POLICY "chat files upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-files' AND public.is_approved(auth.uid()) AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "chat files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-files' AND public.is_approved(auth.uid()));