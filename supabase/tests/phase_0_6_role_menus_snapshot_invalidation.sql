-- Run only against an isolated Supabase/Postgres test database after migrations.
-- All fixture changes, including TRUNCATE, are rolled back at the end.
BEGIN;

DO $test$
DECLARE
  v_role_id uuid;
  v_user_id uuid;
  v_menu_id uuid;
  v_application_id uuid;
  v_role_menu_id uuid;
  v_global_revision bigint;
  v_user_revision bigint;
  v_next_global_revision bigint;
  v_next_user_revision bigint;
  v_cache_before jsonb;
  v_cache_after jsonb;
  v_permission_cache_before jsonb;
  v_permission_user_id uuid;
  v_permission_tid tid;
  v_permission_user_revision bigint;
  v_function_definition text;
  v_updated_at_function_definition text;
BEGIN
  SELECT pg_get_functiondef(
    'security.bump_permission_tree_user_revision()'::regprocedure
  )
  INTO v_function_definition;
  IF position('ARRAY[OLD.role_id, NEW.role_id]' IN v_function_definition) = 0 THEN
    RAISE EXCEPTION 'RoleMenu UPDATE must invalidate users of both OLD and NEW role IDs';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'security'
      AND p.proname IN (
        'bump_permission_tree_global_revision',
        'bump_permission_tree_user_revision'
      )
      AND p.prosecdef = true
    GROUP BY n.nspname
    HAVING count(*) = 2
  ) THEN
    RAISE EXCEPTION 'Snapshot trigger functions must run with their private table owner';
  END IF;

  SELECT pg_get_functiondef(
    'security.set_role_menus_updated_at()'::regprocedure
  )
  INTO v_updated_at_function_definition;
  IF position('NEW.updated_at := pg_catalog.now()' IN v_updated_at_function_definition) = 0 THEN
    RAISE EXCEPTION 'RoleMenu update timestamp trigger must assign the database timestamp';
  END IF;
  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'role_menus'
      AND column_name IN ('created_at', 'updated_at')
      AND is_nullable = 'NO'
      AND column_default ILIKE '%now()%'
  ) <> 2 THEN
    RAISE EXCEPTION 'RoleMenu timestamps must be NOT NULL with a now() default';
  END IF;

  SELECT ur.role_id, ur.user_id, m.id, m.application_id
  INTO v_role_id, v_user_id, v_menu_id, v_application_id
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id AND r.active = true
  CROSS JOIN public.menus m
  WHERE ur.active = true
    AND m.active = true
    AND NOT EXISTS (
      SELECT 1
      FROM public.role_menus existing
      WHERE existing.role_id = ur.role_id
        AND existing.menu_id = m.id
    )
  LIMIT 1;

  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'Test requires an active user role and an unassigned active menu';
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_cache_before
  FROM security.permission_cache pc
  WHERE pc.user_id = v_user_id;

  SELECT revision
  INTO v_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;

  SELECT COALESCE(revision, 0)
  INTO v_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_user_id;
  v_user_revision := COALESCE(v_user_revision, 0);

  INSERT INTO security.permission_tree_snapshots (
    user_id,
    global_revision,
    user_revision,
    payload
  )
  VALUES (v_user_id, v_global_revision, v_user_revision, '{}'::jsonb)
  ON CONFLICT (user_id) DO UPDATE
  SET global_revision = EXCLUDED.global_revision,
      user_revision = EXCLUDED.user_revision,
      payload = EXCLUDED.payload;

  INSERT INTO public.role_menus (role_id, menu_id, application_id, active)
  VALUES (v_role_id, v_menu_id, v_application_id, true)
  RETURNING id INTO v_role_menu_id;

  SELECT revision INTO v_next_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  SELECT COALESCE(revision, 0) INTO v_next_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_user_id;
  v_next_user_revision := COALESCE(v_next_user_revision, 0);

  IF v_next_global_revision <= v_global_revision THEN
    RAISE EXCEPTION 'RoleMenu INSERT did not increment global revision';
  END IF;
  IF v_next_user_revision <= v_user_revision THEN
    RAISE EXCEPTION 'RoleMenu INSERT did not increment the associated user revision';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM security.permission_tree_snapshots s
    JOIN security.permission_tree_cache_state g ON g.singleton_id = 1
    LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
    WHERE s.user_id = v_user_id
      AND s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0)
  ) THEN
    RAISE EXCEPTION 'RoleMenu INSERT did not invalidate the user snapshot';
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_cache_after
  FROM security.permission_cache pc
  WHERE pc.user_id = v_user_id;
  IF v_cache_after IS DISTINCT FROM v_cache_before THEN
    RAISE EXCEPTION 'RoleMenu INSERT changed permission_cache';
  END IF;

  SELECT revision INTO v_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  SELECT COALESCE(revision, 0) INTO v_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_user_id;
  v_user_revision := COALESCE(v_user_revision, 0);
  UPDATE security.permission_tree_snapshots
  SET global_revision = v_global_revision,
      user_revision = v_user_revision
  WHERE user_id = v_user_id;

  UPDATE public.role_menus
  SET active = false,
      updated_at = now() - interval '1 day'
  WHERE id = v_role_menu_id;

  IF (
    SELECT updated_at
    FROM public.role_menus
    WHERE id = v_role_menu_id
  ) IS DISTINCT FROM now() THEN
    RAISE EXCEPTION 'RoleMenu UPDATE did not replace updated_at with now()';
  END IF;

  SELECT revision INTO v_next_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  SELECT COALESCE(revision, 0) INTO v_next_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_user_id;
  v_next_user_revision := COALESCE(v_next_user_revision, 0);

  IF v_next_global_revision <= v_global_revision
     OR v_next_user_revision <= v_user_revision THEN
    RAISE EXCEPTION 'RoleMenu UPDATE did not invalidate global and user revisions';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.role_menus
    WHERE id = v_role_menu_id
      AND active = true
  ) THEN
    RAISE EXCEPTION 'Deactivated RoleMenu remains active for navigation';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM security.permission_tree_snapshots s
    JOIN security.permission_tree_cache_state g ON g.singleton_id = 1
    LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
    WHERE s.user_id = v_user_id
      AND s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0)
  ) THEN
    RAISE EXCEPTION 'RoleMenu UPDATE did not invalidate the user snapshot';
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_cache_after
  FROM security.permission_cache pc
  WHERE pc.user_id = v_user_id;
  IF v_cache_after IS DISTINCT FROM v_cache_before THEN
    RAISE EXCEPTION 'RoleMenu UPDATE changed permission_cache';
  END IF;

  SELECT revision INTO v_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  SELECT COALESCE(revision, 0) INTO v_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_user_id;
  v_user_revision := COALESCE(v_user_revision, 0);
  UPDATE security.permission_tree_snapshots
  SET global_revision = v_global_revision,
      user_revision = v_user_revision
  WHERE user_id = v_user_id;

  DELETE FROM public.role_menus
  WHERE id = v_role_menu_id;

  SELECT revision INTO v_next_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  SELECT COALESCE(revision, 0) INTO v_next_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_user_id;
  v_next_user_revision := COALESCE(v_next_user_revision, 0);

  IF v_next_global_revision <= v_global_revision
     OR v_next_user_revision <= v_user_revision THEN
    RAISE EXCEPTION 'RoleMenu DELETE did not invalidate global and user revisions';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM security.permission_tree_snapshots s
    JOIN security.permission_tree_cache_state g ON g.singleton_id = 1
    LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
    WHERE s.user_id = v_user_id
      AND s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0)
  ) THEN
    RAISE EXCEPTION 'RoleMenu DELETE did not invalidate the user snapshot';
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_cache_after
  FROM security.permission_cache pc
  WHERE pc.user_id = v_user_id;
  IF v_cache_after IS DISTINCT FROM v_cache_before THEN
    RAISE EXCEPTION 'RoleMenu DELETE changed permission_cache';
  END IF;

  SELECT revision INTO v_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  UPDATE security.permission_tree_snapshots
  SET global_revision = v_global_revision
  WHERE user_id = v_user_id;

  TRUNCATE public.role_menus;

  SELECT revision INTO v_next_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  IF v_next_global_revision <= v_global_revision THEN
    RAISE EXCEPTION 'RoleMenu TRUNCATE did not increment global revision';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM security.permission_tree_snapshots s
    JOIN security.permission_tree_cache_state g ON g.singleton_id = 1
    LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
    WHERE s.user_id = v_user_id
      AND s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0)
  ) THEN
    RAISE EXCEPTION 'RoleMenu TRUNCATE did not invalidate the user snapshot';
  END IF;
  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_cache_after
  FROM security.permission_cache pc
  WHERE pc.user_id = v_user_id;
  IF v_cache_after IS DISTINCT FROM v_cache_before THEN
    RAISE EXCEPTION 'RoleMenu TRUNCATE changed permission_cache';
  END IF;

  SELECT rp.ctid, ur.user_id
  INTO v_permission_tid, v_permission_user_id
  FROM public.role_permissions rp
  JOIN public.user_roles ur ON ur.role_id = rp.role_id AND ur.active = true
  WHERE rp.active = true
  LIMIT 1;
  IF v_permission_tid IS NULL THEN
    RAISE EXCEPTION 'Test requires at least one active RolePermission assigned to a user';
  END IF;

  SELECT COALESCE(revision, 0)
  INTO v_permission_user_revision
  FROM security.permission_tree_user_state
  WHERE user_id = v_permission_user_id;
  v_permission_user_revision := COALESCE(v_permission_user_revision, 0);

  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_permission_cache_before
  FROM security.permission_cache pc
  WHERE pc.user_id = v_permission_user_id;

  SELECT revision INTO v_global_revision
  FROM security.permission_tree_cache_state
  WHERE singleton_id = 1;
  UPDATE security.permission_tree_snapshots
  SET global_revision = v_global_revision,
      user_revision = v_permission_user_revision
  WHERE user_id = v_permission_user_id;

  UPDATE public.role_permissions
  SET active = active
  WHERE ctid = v_permission_tid;

  IF NOT EXISTS (
    SELECT 1
    FROM security.permission_tree_user_state
    WHERE user_id = v_permission_user_id
      AND revision > v_permission_user_revision
  ) THEN
    RAISE EXCEPTION 'RolePermission no longer increments the associated user revision';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM security.permission_tree_snapshots s
    JOIN security.permission_tree_cache_state g ON g.singleton_id = 1
    LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
    WHERE s.user_id = v_permission_user_id
      AND s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0)
  ) THEN
    RAISE EXCEPTION 'RolePermission update no longer invalidates the user snapshot';
  END IF;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(pc) ORDER BY to_jsonb(pc)::text),
    '[]'::jsonb
  )
  INTO v_cache_after
  FROM security.permission_cache pc
  WHERE pc.user_id = v_permission_user_id;
  IF v_cache_after IS DISTINCT FROM v_permission_cache_before THEN
    RAISE EXCEPTION 'Permission tree invalidation changed permission_cache';
  END IF;
END;
$test$;

ROLLBACK;
