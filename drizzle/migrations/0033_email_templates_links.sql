ALTER TABLE public.email_templates ADD COLUMN IF NOT EXISTS list_id uuid REFERENCES public.contact_lists(id) ON DELETE SET NULL;
ALTER TABLE public.email_templates ADD COLUMN IF NOT EXISTS orfeo_record_id uuid REFERENCES public.orfeo_records(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS email_templates_list_idx ON public.email_templates(list_id);
CREATE INDEX IF NOT EXISTS email_templates_orfeo_idx ON public.email_templates(orfeo_record_id);