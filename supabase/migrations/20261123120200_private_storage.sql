-- Private document bucket. There are no uploaded files to migrate.
-- No client policy is created, so anon and authenticated users cannot read or write objects.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'party-documents',
      'party-documents',
      false,
      10485760,
      ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
