BEGIN;

DO $migration$
DECLARE
  relation_name text;
  invalid_updated_by text;
  has_null_active boolean;
  updated_by_type text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'user_roles',
    'role_modules',
    'role_permissions',
    'module_resources',
    'menu_permissions'
  ]
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT TRUE',
      relation_name
    );
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS updated_at timestamptz NULL',
      relation_name
    );
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS updated_by uuid NULL',
      relation_name
    );

    EXECUTE format(
      'SELECT EXISTS (SELECT 1 FROM public.%I WHERE active IS NULL)',
      relation_name
    ) INTO has_null_active;
    IF has_null_active THEN
      RAISE EXCEPTION
        'Cannot migrate public.%: active contains NULL values; review rows before retrying',
        relation_name;
    END IF;

    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN active SET DEFAULT TRUE',
      relation_name
    );
    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN active SET NOT NULL',
      relation_name
    );

    SELECT c.udt_name
    INTO updated_by_type
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = relation_name
      AND c.column_name = 'updated_by';

    IF updated_by_type <> 'uuid' THEN
      EXECUTE format(
        'SELECT updated_by::text FROM public.%I
         WHERE updated_by IS NOT NULL
           AND updated_by::text !~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$''
         LIMIT 1',
        relation_name
      ) INTO invalid_updated_by;
      IF invalid_updated_by IS NOT NULL THEN
        RAISE EXCEPTION
          'Cannot migrate public.%.updated_by: value "%" is not a UUID',
          relation_name,
          invalid_updated_by;
      END IF;

      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN updated_by TYPE uuid USING updated_by::uuid',
        relation_name
      );
    END IF;
  END LOOP;
END;
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_roles_user_role
  ON public.user_roles (user_id, role_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_role_modules_role_module
  ON public.role_modules (role_id, module_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_role_permissions_role_resource
  ON public.role_permissions (role_id, resource_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_module_resources_module_resource
  ON public.module_resources (module_id, resource_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_menu_permissions_item_permission
  ON public.menu_permissions (menu_item_id, permission_id);

COMMIT;
