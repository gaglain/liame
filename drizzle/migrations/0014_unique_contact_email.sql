-- Normalize contact emails and enforce one unique contact per email and user
CREATE OR REPLACE FUNCTION public.normalize_contact_email()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.email = lower(btrim(NEW.email));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS contacts_normalize_email ON public.contacts;
CREATE TRIGGER contacts_normalize_email
BEFORE INSERT OR UPDATE OF email ON public.contacts
FOR EACH ROW EXECUTE FUNCTION public.normalize_contact_email();

UPDATE public.contacts SET email = lower(btrim(email)) WHERE email <> lower(btrim(email));

CREATE UNIQUE INDEX IF NOT EXISTS contacts_user_email_unique
  ON public.contacts (user_id, email);
