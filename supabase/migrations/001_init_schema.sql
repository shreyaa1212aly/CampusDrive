-- ============================================================================
-- CampusDrive — 001_init_schema.sql
-- Multi-tenant cloud file vault schema, indexes, and atomic quota/version RPCs.
-- ============================================================================

-- Enable pgcrypto for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TENANTS (Clubs & Departments)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  slug text NOT NULL UNIQUE CHECK (char_length(trim(slug)) > 0),
  type text NOT NULL CHECK (type IN ('club', 'department')),
  invite_code text NOT NULL UNIQUE CHECK (char_length(trim(invite_code)) > 0),
  quota_bytes bigint NOT NULL DEFAULT 15728640 CHECK (quota_bytes > 0),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. TENANT MEMBERS (User <-> Tenant Mapping & Role)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 3. STORAGE BLOBS (Content-Addressed Deduplicated Objects per Tenant)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_blobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  sha256_hash text NOT NULL CHECK (char_length(sha256_hash) > 0),
  storage_path text NOT NULL UNIQUE,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  mime_type text NOT NULL,
  ref_count integer NOT NULL DEFAULT 1 CHECK (ref_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sha256_hash)
);

-- ----------------------------------------------------------------------------
-- 4. FILES (Logical File Records per Tenant)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  extension text NOT NULL,
  mime_type text NOT NULL,
  current_version_id uuid NULL,
  current_version_number integer NOT NULL DEFAULT 1 CHECK (current_version_number >= 1),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  ai_tags text[] NOT NULL DEFAULT '{}'::text[],
  ai_summary text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

-- ----------------------------------------------------------------------------
-- 5. FILE VERSIONS (Version History; Max 3 Latest Retained per File)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.file_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id uuid NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  blob_id uuid NOT NULL REFERENCES public.storage_blobs(id) ON DELETE RESTRICT,
  version_number integer NOT NULL CHECK (version_number >= 1),
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  sha256_hash text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  uploaded_by_email text NOT NULL,
  restored_from_version integer NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (file_id, version_number)
);

-- Deferred FK from files.current_version_id -> file_versions(id) (idempotent, no DROP)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'files_current_version_id_fkey'
      AND conrelid = 'public.files'::regclass
  ) THEN
    ALTER TABLE public.files
      ADD CONSTRAINT files_current_version_id_fkey
      FOREIGN KEY (current_version_id)
      REFERENCES public.file_versions(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 6. SHARE LINKS (Expiring 10-Minute Public Share Tokens)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.file_versions(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (char_length(trim(token)) > 0),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  download_count integer NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 7. ACTIVITY LOGS (Immutable Tenant Audit Trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  file_id uuid NULL REFERENCES public.files(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  action text NOT NULL CHECK (action IN ('upload', 'download', 'share', 'restore', 'delete')),
  actor_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. USAGE SNAPSHOTS (Time-Series Quota & Storage Metrics)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.usage_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  used_bytes bigint NOT NULL CHECK (used_bytes >= 0),
  file_count integer NOT NULL CHECK (file_count >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- B-TREE INDEXES (Foreign Keys, RLS Lookups, and Tenant Queries)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS tenants_created_by_idx
  ON public.tenants (created_by);

CREATE INDEX IF NOT EXISTS tenant_members_user_id_idx
  ON public.tenant_members (user_id);

CREATE INDEX IF NOT EXISTS storage_blobs_tenant_active_idx
  ON public.storage_blobs (tenant_id)
  WHERE ref_count > 0;

CREATE INDEX IF NOT EXISTS files_tenant_updated_idx
  ON public.files (tenant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS files_current_version_id_idx
  ON public.files (current_version_id);

CREATE INDEX IF NOT EXISTS files_created_by_idx
  ON public.files (created_by);

CREATE INDEX IF NOT EXISTS file_versions_file_version_desc_idx
  ON public.file_versions (file_id, version_number DESC);

CREATE INDEX IF NOT EXISTS file_versions_tenant_id_idx
  ON public.file_versions (tenant_id);

CREATE INDEX IF NOT EXISTS file_versions_blob_id_idx
  ON public.file_versions (blob_id);

CREATE INDEX IF NOT EXISTS file_versions_uploaded_by_idx
  ON public.file_versions (uploaded_by);

CREATE INDEX IF NOT EXISTS share_links_tenant_id_idx
  ON public.share_links (tenant_id);

CREATE INDEX IF NOT EXISTS share_links_file_id_idx
  ON public.share_links (file_id);

CREATE INDEX IF NOT EXISTS share_links_version_id_idx
  ON public.share_links (version_id);

CREATE INDEX IF NOT EXISTS share_links_created_by_idx
  ON public.share_links (created_by);

CREATE INDEX IF NOT EXISTS activity_logs_tenant_created_idx
  ON public.activity_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS activity_logs_file_id_idx
  ON public.activity_logs (file_id);

CREATE INDEX IF NOT EXISTS usage_snapshots_tenant_recorded_idx
  ON public.usage_snapshots (tenant_id, recorded_at DESC);

-- ============================================================================
-- ATOMIC DATABASE FUNCTIONS (Quota, Deduplication, Version Pruning, Delete)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- get_tenant_usage(p_tenant_id)
-- Computes physical bytes used (deduplicated blobs with ref_count > 0),
-- logical bytes across all versions, and deduplication savings.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_tenant_usage(p_tenant_id uuid)
RETURNS TABLE (
  tenant_id uuid,
  used_bytes bigint,
  quota_bytes bigint,
  file_count bigint,
  version_count bigint,
  unique_blob_count bigint,
  total_logical_bytes bigint,
  dedup_saved_bytes bigint
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_quota_bytes bigint;
  v_used_bytes bigint;
  v_unique_blob_count bigint;
  v_file_count bigint;
  v_version_count bigint;
  v_total_logical_bytes bigint;
BEGIN
  SELECT t.quota_bytes
  INTO v_quota_bytes
  FROM public.tenants t
  WHERE t.id = p_tenant_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(sb.size_bytes), 0)::bigint,
    COUNT(*)::bigint
  INTO v_used_bytes, v_unique_blob_count
  FROM public.storage_blobs sb
  WHERE sb.tenant_id = p_tenant_id
    AND sb.ref_count > 0;

  SELECT COUNT(*)::bigint
  INTO v_file_count
  FROM public.files f
  WHERE f.tenant_id = p_tenant_id;

  SELECT
    COUNT(*)::bigint,
    COALESCE(SUM(fv.size_bytes), 0)::bigint
  INTO v_version_count, v_total_logical_bytes
  FROM public.file_versions fv
  WHERE fv.tenant_id = p_tenant_id;

  RETURN QUERY
  SELECT
    p_tenant_id,
    v_used_bytes,
    v_quota_bytes,
    v_file_count,
    v_version_count,
    v_unique_blob_count,
    v_total_logical_bytes,
    GREATEST(v_total_logical_bytes - v_used_bytes, 0::bigint);
END;
$$;

-- ----------------------------------------------------------------------------
-- check_tenant_quota_for_blob(p_tenant_id, p_sha256_hash, p_incoming_bytes)
-- Locks the tenant row FOR UPDATE to serialize concurrent uploads, checks for
-- an existing active blob with matching SHA-256 (0 extra bytes if deduped),
-- and otherwise verifies used_bytes + incoming_bytes <= quota_bytes.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_tenant_quota_for_blob(
  p_tenant_id uuid,
  p_sha256_hash text,
  p_incoming_bytes bigint
)
RETURNS TABLE (
  allowed boolean,
  deduplicated boolean,
  used_bytes bigint,
  quota_bytes bigint,
  remaining_bytes bigint,
  excess_bytes bigint
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_quota_bytes bigint;
  v_used_bytes bigint;
  v_deduplicated boolean;
  v_remaining_bytes bigint;
  v_excess_bytes bigint;
  v_allowed boolean;
BEGIN
  IF p_incoming_bytes < 0 THEN
    RAISE EXCEPTION 'p_incoming_bytes cannot be negative';
  END IF;

  -- Lock tenant row to prevent concurrent uploads from racing past the 15 MB quota
  SELECT t.quota_bytes
  INTO v_quota_bytes
  FROM public.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found: %', p_tenant_id;
  END IF;

  SELECT COALESCE(SUM(sb.size_bytes), 0)::bigint
  INTO v_used_bytes
  FROM public.storage_blobs sb
  WHERE sb.tenant_id = p_tenant_id
    AND sb.ref_count > 0;

  SELECT EXISTS (
    SELECT 1
    FROM public.storage_blobs sb
    WHERE sb.tenant_id = p_tenant_id
      AND sb.sha256_hash = p_sha256_hash
      AND sb.ref_count > 0
  )
  INTO v_deduplicated;

  v_remaining_bytes := GREATEST(v_quota_bytes - v_used_bytes, 0::bigint);

  IF v_deduplicated THEN
    v_allowed := true;
    v_excess_bytes := 0::bigint;
  ELSIF v_used_bytes + p_incoming_bytes <= v_quota_bytes THEN
    v_allowed := true;
    v_excess_bytes := 0::bigint;
  ELSE
    v_allowed := false;
    v_excess_bytes := (v_used_bytes + p_incoming_bytes) - v_quota_bytes;
  END IF;

  RETURN QUERY
  SELECT
    v_allowed,
    v_deduplicated,
    v_used_bytes,
    v_quota_bytes,
    v_remaining_bytes,
    v_excess_bytes;
END;
$$;

-- ----------------------------------------------------------------------------
-- prune_old_file_versions(p_file_id, p_keep_count default 3)
-- Retains the newest p_keep_count versions by version_number DESC, deletes older
-- versions, decrements storage_blobs.ref_count, deletes zero-refcount blobs,
-- and returns the storage_path of each deleted blob for Storage cleanup.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prune_old_file_versions(
  p_file_id uuid,
  p_keep_count integer DEFAULT 3
)
RETURNS TABLE (
  storage_path text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_tenant_id uuid;
  v_deleted_blob_ids uuid[];
BEGIN
  IF p_keep_count < 1 THEN
    RAISE EXCEPTION 'p_keep_count must be at least 1';
  END IF;

  SELECT f.tenant_id
  INTO v_tenant_id
  FROM public.files f
  WHERE f.id = p_file_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Lock tenant row to keep blob ref_count updates serialized with quota checks
  PERFORM 1
  FROM public.tenants t
  WHERE t.id = v_tenant_id
  FOR UPDATE;

  WITH ranked_versions AS (
    SELECT
      fv.id,
      ROW_NUMBER() OVER (ORDER BY fv.version_number DESC) AS rn
    FROM public.file_versions fv
    WHERE fv.file_id = p_file_id
  ),
  deleted_versions AS (
    DELETE FROM public.file_versions fv
    USING ranked_versions rv
    WHERE fv.id = rv.id
      AND rv.rn > p_keep_count
    RETURNING fv.blob_id
  )
  SELECT array_agg(dv.blob_id)
  INTO v_deleted_blob_ids
  FROM deleted_versions dv;

  IF v_deleted_blob_ids IS NULL OR array_length(v_deleted_blob_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.storage_blobs sb
  SET ref_count = GREATEST(sb.ref_count - counts.dec_count, 0)
  FROM (
    SELECT
      b.blob_id,
      COUNT(*)::integer AS dec_count
    FROM unnest(v_deleted_blob_ids) AS b(blob_id)
    GROUP BY b.blob_id
  ) counts
  WHERE sb.id = counts.blob_id;

  RETURN QUERY
  DELETE FROM public.storage_blobs sb
  WHERE sb.id = ANY(v_deleted_blob_ids)
    AND sb.ref_count <= 0
  RETURNING sb.storage_path;
END;
$$;

-- ----------------------------------------------------------------------------
-- delete_file_and_reclaim(p_tenant_id, p_file_id)
-- Verifies tenant ownership, deletes the file (cascading file_versions and
-- share_links), decrements storage_blobs.ref_count, removes unreferenced blobs,
-- records an updated usage_snapshots row, and returns freed stats + paths.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_file_and_reclaim(
  p_tenant_id uuid,
  p_file_id uuid
)
RETURNS TABLE (
  deleted_file_name text,
  freed_bytes bigint,
  deleted_storage_paths text[]
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_file_name text;
  v_blob_ids uuid[];
  v_freed_bytes bigint := 0;
  v_deleted_paths text[] := ARRAY[]::text[];
  v_used_bytes bigint := 0;
  v_file_count integer := 0;
BEGIN
  -- Lock tenant row to keep quota and snapshot updates atomic
  PERFORM 1
  FROM public.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found: %', p_tenant_id;
  END IF;

  SELECT f.name
  INTO v_file_name
  FROM public.files f
  WHERE f.id = p_file_id
    AND f.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'File % not found in tenant %', p_file_id, p_tenant_id;
  END IF;

  SELECT array_agg(fv.blob_id)
  INTO v_blob_ids
  FROM public.file_versions fv
  WHERE fv.file_id = p_file_id;

  -- Clear circular current_version_id reference before cascading delete
  UPDATE public.files f
  SET current_version_id = NULL
  WHERE f.id = p_file_id
    AND f.tenant_id = p_tenant_id;

  DELETE FROM public.files f
  WHERE f.id = p_file_id
    AND f.tenant_id = p_tenant_id;

  IF v_blob_ids IS NOT NULL AND array_length(v_blob_ids, 1) > 0 THEN
    UPDATE public.storage_blobs sb
    SET ref_count = GREATEST(sb.ref_count - counts.dec_count, 0)
    FROM (
      SELECT
        b.blob_id,
        COUNT(*)::integer AS dec_count
      FROM unnest(v_blob_ids) AS b(blob_id)
      GROUP BY b.blob_id
    ) counts
    WHERE sb.id = counts.blob_id;

    WITH deleted_blobs AS (
      DELETE FROM public.storage_blobs sb
      WHERE sb.id = ANY(v_blob_ids)
        AND sb.ref_count <= 0
      RETURNING sb.storage_path, sb.size_bytes
    )
    SELECT
      COALESCE(SUM(db.size_bytes), 0)::bigint,
      COALESCE(array_agg(db.storage_path), ARRAY[]::text[])
    INTO v_freed_bytes, v_deleted_paths
    FROM deleted_blobs db;
  END IF;

  SELECT COALESCE(SUM(sb.size_bytes), 0)::bigint
  INTO v_used_bytes
  FROM public.storage_blobs sb
  WHERE sb.tenant_id = p_tenant_id
    AND sb.ref_count > 0;

  SELECT COUNT(*)::integer
  INTO v_file_count
  FROM public.files f
  WHERE f.tenant_id = p_tenant_id;

  INSERT INTO public.usage_snapshots (tenant_id, used_bytes, file_count)
  VALUES (p_tenant_id, v_used_bytes, v_file_count);

  RETURN QUERY
  SELECT
    v_file_name,
    COALESCE(v_freed_bytes, 0::bigint),
    COALESCE(v_deleted_paths, ARRAY[]::text[]);
END;
$$;

-- Restrict RPC execution to authenticated users and service_role
REVOKE ALL ON FUNCTION public.get_tenant_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tenant_usage(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.check_tenant_quota_for_blob(uuid, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_tenant_quota_for_blob(uuid, text, bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.prune_old_file_versions(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prune_old_file_versions(uuid, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_file_and_reclaim(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_file_and_reclaim(uuid, uuid) TO authenticated, service_role;
