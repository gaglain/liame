CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS search_text text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.contacts_search_text_fill() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public','extensions' AS $$
BEGIN
  NEW.search_text = lower(extensions.unaccent(concat_ws(' ', NEW.email, NEW.first_name, NEW.last_name, NEW.phone, NEW.reason,
    array_to_string(NEW.tags, ' '),
    (SELECT string_agg(value, ' ') FROM jsonb_each_text(COALESCE(NEW.custom_fields,'{}'::jsonb))))));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS contacts_search_text ON public.contacts;
CREATE TRIGGER contacts_search_text BEFORE INSERT OR UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.contacts_search_text_fill();
UPDATE public.contacts SET search_text = '' ;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS contacts_search_text_trgm ON public.contacts USING gin (search_text extensions.gin_trgm_ops);