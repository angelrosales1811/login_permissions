BEGIN;

DO $test$
DECLARE
  v_old_count bigint;
  v_relation_count bigint;
  v_rls_enabled boolean;
BEGIN
  IF to_regclass('public.menu_menu_items') IS NULL THEN
    RAISE EXCEPTION 'public.menu_menu_items does not exist';
  END IF;

  SELECT count(*) INTO v_old_count
  FROM public.menu_items;

  SELECT count(*) INTO v_relation_count
  FROM public.menu_menu_items;

  IF v_old_count <> v_relation_count THEN
    RAISE EXCEPTION 'Expected % migrated links, found %', v_old_count, v_relation_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.menu_items AS menu_item
    LEFT JOIN public.menu_menu_items AS relation
      ON relation.menu_id = menu_item.menu_id
      AND relation.menu_item_id = menu_item.id
      AND relation.application_id = menu_item.application_id
    WHERE relation.id IS NULL
  ) THEN
    RAISE EXCEPTION 'At least one existing menu-item link was not migrated';
  END IF;

  SELECT relrowsecurity INTO v_rls_enabled
  FROM pg_catalog.pg_class
  WHERE oid = 'public.menu_menu_items'::regclass;

  IF v_rls_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'RLS must be enabled on public.menu_menu_items';
  END IF;

  IF has_table_privilege('anon', 'public.menu_menu_items', 'SELECT')
    OR has_table_privilege('anon', 'public.menu_menu_items', 'INSERT')
    OR has_table_privilege('anon', 'public.menu_menu_items', 'UPDATE')
    OR has_table_privilege('anon', 'public.menu_menu_items', 'DELETE')
    OR has_table_privilege('authenticated', 'public.menu_menu_items', 'SELECT')
    OR has_table_privilege('authenticated', 'public.menu_menu_items', 'INSERT')
    OR has_table_privilege('authenticated', 'public.menu_menu_items', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.menu_menu_items', 'DELETE') THEN
    RAISE EXCEPTION 'The Data API roles must not have direct access to public.menu_menu_items';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.menu_menu_items', 'SELECT')
    OR NOT has_table_privilege('service_role', 'public.menu_menu_items', 'INSERT')
    OR NOT has_table_privilege('service_role', 'public.menu_menu_items', 'UPDATE')
    OR NOT has_table_privilege('service_role', 'public.menu_menu_items', 'DELETE') THEN
    RAISE EXCEPTION 'service_role must be able to manage public.menu_menu_items';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.menu_menu_items'::regclass
      AND tgname = 'menu_menu_items_set_updated_at'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'The updated_at trigger is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.menu_menu_items'::regclass
      AND tgname = 'menu_menu_items_permission_tree_cache_revision'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'The permission-tree invalidation trigger is missing';
  END IF;

  IF to_regclass('public.ux_menu_menu_items_menu_display_order_active') IS NULL THEN
    RAISE EXCEPTION 'The active menu display-order index is missing';
  END IF;
END;
$test$;

ROLLBACK;
