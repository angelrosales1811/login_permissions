BEGIN;

DO $test$
DECLARE
  v_unexpected_column text;
  v_missing_column text;
BEGIN
  SELECT column_name
  INTO v_unexpected_column
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'menu_items'
    AND column_name NOT IN (
      'id',
      'internal_name',
      'external_name',
      'route',
      'icon',
      'active',
      'module_id',
      'application_id',
      'created_at',
      'updated_at',
      'created_by',
      'updated_by',
      'ip_creation',
      'ip_update'
    )
  LIMIT 1;

  IF v_unexpected_column IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected column public.menu_items.%', v_unexpected_column;
  END IF;

  SELECT expected.column_name
  INTO v_missing_column
  FROM (
    VALUES
      ('id'),
      ('internal_name'),
      ('external_name'),
      ('route'),
      ('icon'),
      ('active'),
      ('module_id'),
      ('application_id'),
      ('created_at'),
      ('updated_at'),
      ('created_by'),
      ('updated_by'),
      ('ip_creation'),
      ('ip_update')
  ) AS expected(column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    WHERE actual.table_schema = 'public'
      AND actual.table_name = 'menu_items'
      AND actual.column_name = expected.column_name
  )
  LIMIT 1;

  IF v_missing_column IS NOT NULL THEN
    RAISE EXCEPTION 'Missing column public.menu_items.%', v_missing_column;
  END IF;

  IF EXISTS (
    SELECT required.column_name
    FROM (
      VALUES
        ('id'),
        ('menu_id'),
        ('menu_item_id'),
        ('application_id'),
        ('description'),
        ('display_order'),
        ('active'),
        ('created_by'),
        ('created_at'),
        ('updated_by'),
        ('updated_at'),
        ('ip_creation'),
        ('ip_update')
    ) AS required(column_name)
    WHERE NOT EXISTS (
      SELECT 1
      FROM information_schema.columns AS actual
      WHERE actual.table_schema = 'public'
        AND actual.table_name = 'menu_menu_items'
        AND actual.column_name = required.column_name
    )
  ) THEN
    RAISE EXCEPTION 'public.menu_menu_items is missing required association columns';
  END IF;
END;
$test$;

ROLLBACK;
