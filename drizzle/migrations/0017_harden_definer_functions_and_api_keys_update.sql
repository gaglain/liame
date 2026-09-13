-- Revoke direct client execution of SECURITY DEFINER functions.
REVOKE ALL ON FUNCTION public.track_email_event(text, text, text) FROM anon, authenticated, public;
GRANT EXECUTE ON FUNCTION public.track_email_event(text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;
REVOKE ALL ON FUNCTION public.normalize_contact_email() FROM anon, authenticated, public;

-- Owner-scoped UPDATE policy so key rename/rotation flows are explicit and safe.
DROP POLICY IF EXISTS "Users can update their own api keys" ON public.api_keys;
CREATE POLICY "Users can update their own api keys"
ON public.api_keys
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

GRANT UPDATE ON public.api_keys TO authenticated;
