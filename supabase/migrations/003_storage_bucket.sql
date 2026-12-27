-- ============================================================================
-- CampusDrive — 003_storage_bucket.sql
-- Private Supabase Storage bucket & tenant-isolated storage.objects policies.
-- Prerequisite: Run 001_init_schema.sql and 002_rls_policies.sql first.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRIVATE STORAGE BUCKET: 'campusdrive-vault'
-- ----------------------------------------------------------------------------
-- public = false guarantees objects are never anonymously accessible;
-- downloads/previews require short-lived signed URLs from the backend.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'campusdrive-vault',
  'campusdrive-vault',
  false,
  15728640,
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 2. STORAGE.OBJECTS RLS POLICIES (Prefix: <tenant_id>/...)
-- ----------------------------------------------------------------------------
-- Note:
-- - Supabase SQL Editor shows a "destructive operation" warning for DROP POLICY
--   IF EXISTS. Because PostgreSQL has no CREATE OR REPLACE POLICY, this is safe
--   and only replaces policy definitions (no tables or files are deleted).
-- - CASE WHEN guarantees PostgreSQL validates the UUID regex BEFORE casting
--   foldername[1] to ::uuid, preventing invalid-UUID errors on other buckets.

DROP POLICY IF EXISTS campusdrive_vault_select_member ON storage.objects;
CREATE POLICY campusdrive_vault_select_member
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'campusdrive-vault'
    AND CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN (SELECT private.is_tenant_member(((storage.foldername(name))[1])::uuid))
      ELSE false
    END
  );

DROP POLICY IF EXISTS campusdrive_vault_insert_member ON storage.objects;
CREATE POLICY campusdrive_vault_insert_member
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'campusdrive-vault'
    AND CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN (SELECT private.is_tenant_member(((storage.foldername(name))[1])::uuid))
      ELSE false
    END
  );

DROP POLICY IF EXISTS campusdrive_vault_update_member ON storage.objects;
CREATE POLICY campusdrive_vault_update_member
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'campusdrive-vault'
    AND CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN (SELECT private.is_tenant_member(((storage.foldername(name))[1])::uuid))
      ELSE false
    END
  )
  WITH CHECK (
    bucket_id = 'campusdrive-vault'
    AND CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN (SELECT private.is_tenant_member(((storage.foldername(name))[1])::uuid))
      ELSE false
    END
  );

DROP POLICY IF EXISTS campusdrive_vault_delete_member ON storage.objects;
CREATE POLICY campusdrive_vault_delete_member
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'campusdrive-vault'
    AND CASE
      WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN (SELECT private.is_tenant_member(((storage.foldername(name))[1])::uuid))
      ELSE false
    END
  );
