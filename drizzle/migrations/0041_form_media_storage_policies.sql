CREATE POLICY "own form media read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'form-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "own form media insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'form-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "own form media delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'form-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);