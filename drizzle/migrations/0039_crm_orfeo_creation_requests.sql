CREATE TABLE public.crm_creation_requests (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL,
 payload jsonb NOT NULL,
 progress jsonb NOT NULL DEFAULT '{}'::jsonb,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','partial','complete','uncertain')),
 error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.crm_creation_requests TO authenticated;
GRANT ALL ON public.crm_creation_requests TO service_role;
ALTER TABLE public.crm_creation_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read creation requests" ON public.crm_creation_requests FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Owners create requests" ON public.crm_creation_requests FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Owners update requests" ON public.crm_creation_requests FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());