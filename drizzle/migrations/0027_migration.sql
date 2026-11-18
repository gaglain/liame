ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS assigned_to uuid;
CREATE INDEX IF NOT EXISTS activities_assigned_to_idx ON public.activities(assigned_to);
CREATE POLICY "assignee reads activities" ON public.activities FOR SELECT TO authenticated USING (auth.uid() = assigned_to);
CREATE POLICY "assignee updates activities" ON public.activities FOR UPDATE TO authenticated USING (auth.uid() = assigned_to) WITH CHECK (auth.uid() = assigned_to);