-- Prevent owners from re-assigning rows (and their tracking tokens) to another user
DROP POLICY IF EXISTS "own campaign recipients update" ON public.campaign_recipients;
CREATE POLICY "own campaign recipients update"
ON public.campaign_recipients
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Tracking tokens must stay unguessable and unique so a token can never resolve to another recipient
CREATE UNIQUE INDEX IF NOT EXISTS campaign_recipients_track_token_key
  ON public.campaign_recipients (track_token)
  WHERE track_token IS NOT NULL;

-- The tracking RPC stays reachable only from the server (service_role), never from browsers
REVOKE ALL ON FUNCTION public.track_email_event(text, text, text) FROM anon, authenticated, public;
GRANT EXECUTE ON FUNCTION public.track_email_event(text, text, text) TO service_role;