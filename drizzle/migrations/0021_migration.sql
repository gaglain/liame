CREATE OR REPLACE FUNCTION public.is_approved(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.has_role(_user_id,'admin') or exists (select 1 from public.account_approvals where user_id=_user_id and status='approved')
$$;
REVOKE EXECUTE ON FUNCTION public.is_approved(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.is_approved(uuid) TO authenticated, service_role;

CREATE TABLE public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_by uuid,
  created_at timestamptz not null default now()
);
GRANT SELECT, INSERT, DELETE ON public.chat_channels TO authenticated;
GRANT ALL ON public.chat_channels TO service_role;
ALTER TABLE public.chat_channels ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approved read channels" ON public.chat_channels FOR SELECT TO authenticated USING (public.is_approved(auth.uid()));
CREATE POLICY "approved create channels" ON public.chat_channels FOR INSERT TO authenticated WITH CHECK (public.is_approved(auth.uid()) AND created_by = auth.uid());
CREATE POLICY "creator or admin delete channels" ON public.chat_channels FOR DELETE TO authenticated USING (created_by = auth.uid() OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.chat_channels(id) on delete cascade,
  user_id uuid not null,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
GRANT SELECT, INSERT, DELETE ON public.chat_messages TO authenticated;
GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approved read messages" ON public.chat_messages FOR SELECT TO authenticated USING (public.is_approved(auth.uid()));
CREATE POLICY "approved post messages" ON public.chat_messages FOR INSERT TO authenticated WITH CHECK (public.is_approved(auth.uid()) AND user_id = auth.uid());
CREATE POLICY "author or admin delete messages" ON public.chat_messages FOR DELETE TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE INDEX chat_messages_channel_idx ON public.chat_messages(channel_id, created_at);
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_channels;
INSERT INTO public.chat_channels(name) VALUES ('général');