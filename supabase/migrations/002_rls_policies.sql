-- ============================================================================
-- CampusDrive — 002_rls_policies.sql
-- Non-recursive Row-Level Security (RLS) using a private helper schema.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRIVATE SCHEMA & NON-RECURSIVE SECURITY DEFINER HELPERS
-- ----------------------------------------------------------------------------
-- Placing helper functions in a non-exposed private schema breaks the infinite
-- recursion that happens if tenant_members policies query tenant_members directly.
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

CREATE OR REPLACE FUNCTION private.is_tenant_member(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_members tm
    WHERE tm.tenant_id = p_tenant_id
      AND tm.user_id = (select auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.is_tenant_owner(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_members tm
    WHERE tm.tenant_id = p_tenant_id
      AND tm.user_id = (select auth.uid())
      AND tm.role = 'owner'
  );
$$;

REVOKE ALL ON FUNCTION private.is_tenant_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_tenant_member(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION private.is_tenant_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_tenant_owner(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1B. TABLE-LEVEL GRANTS (Required for Supabase Data API / PostgREST access)
-- ----------------------------------------------------------------------------
-- Newer Supabase projects do not auto-grant table privileges on SQL-created
-- public tables. Keep anon locked out; grant service_role full backend access
-- and authenticated access bounded by the RLS policies below.
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

REVOKE ALL ON public.tenants, public.tenant_members, public.storage_blobs,
  public.files, public.file_versions, public.share_links,
  public.activity_logs, public.usage_snapshots FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenants, public.tenant_members,
  public.storage_blobs, public.files, public.file_versions,
  public.share_links, public.activity_logs, public.usage_snapshots TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenants, public.tenant_members,
  public.storage_blobs, public.files, public.file_versions,
  public.share_links TO authenticated;

GRANT SELECT, INSERT ON public.activity_logs, public.usage_snapshots TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. ENABLE RLS ON EVERY PUBLIC TABLE
-- ----------------------------------------------------------------------------
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_snapshots ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. POLICIES: public.tenants
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS tenants_select_member ON public.tenants;
CREATE POLICY tenants_select_member
  ON public.tenants
  FOR SELECT
  TO authenticated
  USING (
    (select private.is_tenant_member(id))
    OR created_by = (select auth.uid())
  );

DROP POLICY IF EXISTS tenants_insert_authenticated ON public.tenants;
CREATE POLICY tenants_insert_authenticated
  ON public.tenants
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by = (select auth.uid()));

DROP POLICY IF EXISTS tenants_update_owner ON public.tenants;
CREATE POLICY tenants_update_owner
  ON public.tenants
  FOR UPDATE
  TO authenticated
  USING ((select private.is_tenant_owner(id)))
  WITH CHECK ((select private.is_tenant_owner(id)));

DROP POLICY IF EXISTS tenants_delete_owner ON public.tenants;
CREATE POLICY tenants_delete_owner
  ON public.tenants
  FOR DELETE
  TO authenticated
  USING ((select private.is_tenant_owner(id)));

-- ----------------------------------------------------------------------------
-- 4. POLICIES: public.tenant_members
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS tenant_members_select_member ON public.tenant_members;
CREATE POLICY tenant_members_select_member
  ON public.tenant_members
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

-- Only a tenant owner (or the creator inserting their initial owner row)
-- can insert memberships directly; invite-code joins run via backend service_role.
DROP POLICY IF EXISTS tenant_members_insert_owner_or_creator ON public.tenant_members;
CREATE POLICY tenant_members_insert_owner_or_creator
  ON public.tenant_members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select private.is_tenant_owner(tenant_id))
    OR (
      user_id = (select auth.uid())
      AND role = 'owner'
      AND EXISTS (
        SELECT 1
        FROM public.tenants t
        WHERE t.id = tenant_id
          AND t.created_by = (select auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS tenant_members_update_owner ON public.tenant_members;
CREATE POLICY tenant_members_update_owner
  ON public.tenant_members
  FOR UPDATE
  TO authenticated
  USING ((select private.is_tenant_owner(tenant_id)))
  WITH CHECK ((select private.is_tenant_owner(tenant_id)));

DROP POLICY IF EXISTS tenant_members_delete_owner_or_self ON public.tenant_members;
CREATE POLICY tenant_members_delete_owner_or_self
  ON public.tenant_members
  FOR DELETE
  TO authenticated
  USING (
    (select private.is_tenant_owner(tenant_id))
    OR user_id = (select auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 5. POLICIES: public.storage_blobs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_blobs_select_member ON public.storage_blobs;
CREATE POLICY storage_blobs_select_member
  ON public.storage_blobs
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS storage_blobs_insert_member ON public.storage_blobs;
CREATE POLICY storage_blobs_insert_member
  ON public.storage_blobs
  FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS storage_blobs_update_member ON public.storage_blobs;
CREATE POLICY storage_blobs_update_member
  ON public.storage_blobs
  FOR UPDATE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)))
  WITH CHECK ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS storage_blobs_delete_member ON public.storage_blobs;
CREATE POLICY storage_blobs_delete_member
  ON public.storage_blobs
  FOR DELETE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

-- ----------------------------------------------------------------------------
-- 6. POLICIES: public.files
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS files_select_member ON public.files;
CREATE POLICY files_select_member
  ON public.files
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS files_insert_member ON public.files;
CREATE POLICY files_insert_member
  ON public.files
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select private.is_tenant_member(tenant_id))
    AND created_by = (select auth.uid())
  );

DROP POLICY IF EXISTS files_update_member ON public.files;
CREATE POLICY files_update_member
  ON public.files
  FOR UPDATE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)))
  WITH CHECK ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS files_delete_member ON public.files;
CREATE POLICY files_delete_member
  ON public.files
  FOR DELETE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

-- ----------------------------------------------------------------------------
-- 7. POLICIES: public.file_versions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS file_versions_select_member ON public.file_versions;
CREATE POLICY file_versions_select_member
  ON public.file_versions
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS file_versions_insert_member ON public.file_versions;
CREATE POLICY file_versions_insert_member
  ON public.file_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select private.is_tenant_member(tenant_id))
    AND uploaded_by = (select auth.uid())
  );

DROP POLICY IF EXISTS file_versions_update_member ON public.file_versions;
CREATE POLICY file_versions_update_member
  ON public.file_versions
  FOR UPDATE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)))
  WITH CHECK ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS file_versions_delete_member ON public.file_versions;
CREATE POLICY file_versions_delete_member
  ON public.file_versions
  FOR DELETE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

-- ----------------------------------------------------------------------------
-- 8. POLICIES: public.share_links
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS share_links_select_member ON public.share_links;
CREATE POLICY share_links_select_member
  ON public.share_links
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS share_links_insert_member ON public.share_links;
CREATE POLICY share_links_insert_member
  ON public.share_links
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select private.is_tenant_member(tenant_id))
    AND created_by = (select auth.uid())
  );

DROP POLICY IF EXISTS share_links_update_member ON public.share_links;
CREATE POLICY share_links_update_member
  ON public.share_links
  FOR UPDATE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)))
  WITH CHECK ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS share_links_delete_member ON public.share_links;
CREATE POLICY share_links_delete_member
  ON public.share_links
  FOR DELETE
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

-- ----------------------------------------------------------------------------
-- 9. POLICIES: public.activity_logs (Append-only for authenticated members)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS activity_logs_select_member ON public.activity_logs;
CREATE POLICY activity_logs_select_member
  ON public.activity_logs
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS activity_logs_insert_member ON public.activity_logs;
CREATE POLICY activity_logs_insert_member
  ON public.activity_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select private.is_tenant_member(tenant_id))
    AND actor_id = (select auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 10. POLICIES: public.usage_snapshots (Append-only for authenticated members)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS usage_snapshots_select_member ON public.usage_snapshots;
CREATE POLICY usage_snapshots_select_member
  ON public.usage_snapshots
  FOR SELECT
  TO authenticated
  USING ((select private.is_tenant_member(tenant_id)));

DROP POLICY IF EXISTS usage_snapshots_insert_member ON public.usage_snapshots;
CREATE POLICY usage_snapshots_insert_member
  ON public.usage_snapshots
  FOR INSERT
  TO authenticated
  WITH CHECK ((select private.is_tenant_member(tenant_id)));
