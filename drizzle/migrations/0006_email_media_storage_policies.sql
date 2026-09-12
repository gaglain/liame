CREATE POLICY "own email media read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'email-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own email media insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'email-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own email media update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'email-media' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own email media delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'email-media' AND (storage.foldername(name))[1] = auth.uid()::text);
