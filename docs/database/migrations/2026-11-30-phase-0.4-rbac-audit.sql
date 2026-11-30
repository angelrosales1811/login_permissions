BEGIN;

DO $migration$
DECLARE
  application_id_type text;
  invalid_application_id text;
BEGIN
  SELECT udt_name
  INTO application_id_type
  FROM information_schema.columns
  WHERE table_schema = 'security'
    AND table_name = 'audit_log'
    AND column_name = 'application_id';

  IF application_id_type IS NULL THEN
    ALTER TABLE security.audit_log
      ADD COLUMN application_id uuid;
  ELSIF application_id_type <> 'uuid' THEN
    EXECUTE
      'SELECT application_id::text
       FROM security.audit_log
       WHERE application_id IS NOT NULL
         AND application_id::text !~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$''
       LIMIT 1'
      INTO invalid_application_id;

    IF invalid_application_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Cannot migrate security.audit_log.application_id: value "%" is not a UUID',
        invalid_application_id;
    END IF;

    ALTER TABLE security.audit_log
      ALTER COLUMN application_id TYPE uuid
      USING application_id::uuid;
  END IF;
END;
$migration$;

UPDATE security.audit_log
SET application_id = '30aa6643-de90-4dee-845c-687a31dc781f'::uuid
WHERE application_id IS NULL;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM security.audit_log
    WHERE application_id IS NULL
  ) THEN
    RAISE EXCEPTION
      'Cannot enforce NOT NULL on security.audit_log.application_id: NULL rows remain';
  END IF;
END;
$migration$;

ALTER TABLE security.audit_log
  ALTER COLUMN application_id SET NOT NULL;

UPDATE security.audit_log
SET entity_name = CASE UPPER(entity_name)
  WHEN 'APPLICATION' THEN 'applications'
  WHEN 'ROLE' THEN 'roles'
  WHEN 'MODULE' THEN 'modules'
  WHEN 'RESOURCE' THEN 'resources'
  WHEN 'PERMISSION' THEN 'permissions'
  WHEN 'MENU' THEN 'menus'
  WHEN 'MENU_ITEM' THEN 'menu_items'
  WHEN 'USER' THEN 'users'
  WHEN 'USER_PROFILE' THEN 'users'
  WHEN 'USER_ROLE' THEN 'user_roles'
  WHEN 'ROLE_MODULE' THEN 'role_modules'
  WHEN 'ROLE_PERMISSION' THEN 'role_permissions'
  WHEN 'MODULE_RESOURCE' THEN 'module_resources'
  WHEN 'MENU_PERMISSION' THEN 'menu_permissions'
  ELSE LOWER(entity_name)
END
WHERE entity_name IS NOT NULL;

UPDATE security.audit_log
SET action = CASE
  WHEN entity_name = 'user_roles'
    AND UPPER(action) IN ('USER_ROLE_ASSIGNED', 'USER_ROLE_REACTIVATED', 'ROLE_ASSIGN', 'ASSIGN_GUEST_ROLE')
    THEN 'ASSIGN_ROLE'
  WHEN entity_name = 'user_roles'
    AND UPPER(action) IN ('USER_ROLE_DEACTIVATED', 'ROLE_REMOVE')
    THEN 'REMOVE_ROLE'
  WHEN entity_name = 'role_modules'
    AND UPPER(action) IN ('ROLE_MODULE_ASSIGNED', 'ROLE_MODULE_REACTIVATED', 'MODULE_ASSIGN', 'CREATE')
    THEN 'ASSIGN_MODULE'
  WHEN entity_name = 'role_modules'
    AND UPPER(action) IN ('ROLE_MODULE_DEACTIVATED', 'MODULE_REMOVE')
    THEN 'REMOVE_MODULE'
  WHEN entity_name = 'module_resources'
    AND UPPER(action) IN ('MODULE_RESOURCE_ASSIGNED', 'MODULE_RESOURCE_REACTIVATED', 'CREATE')
    THEN 'ASSIGN_RESOURCE'
  WHEN entity_name = 'module_resources'
    AND UPPER(action) = 'MODULE_RESOURCE_DEACTIVATED'
    THEN 'REMOVE_RESOURCE'
  WHEN entity_name = 'role_permissions'
    AND UPPER(action) IN ('ROLE_PERMISSION_ASSIGNED', 'ROLE_PERMISSION_REACTIVATED', 'PERMISSION_ASSIGN', 'CREATE')
    THEN 'ASSIGN_PERMISSION'
  WHEN entity_name = 'role_permissions'
    AND UPPER(action) IN ('ROLE_PERMISSION_DEACTIVATED', 'PERMISSION_REMOVE')
    THEN 'REMOVE_PERMISSION'
  WHEN entity_name = 'menu_permissions'
    AND UPPER(action) IN ('MENU_PERMISSION_ASSIGNED', 'MENU_PERMISSION_REACTIVATED', 'ASSIGN_MENU_PERMISSION', 'CREATE')
    THEN 'ASSIGN_MENU'
  WHEN entity_name = 'menu_permissions'
    AND UPPER(action) IN ('MENU_PERMISSION_DEACTIVATED', 'REMOVE_MENU_PERMISSION')
    THEN 'REMOVE_MENU'
  WHEN entity_name = 'users' AND UPPER(action) = 'GOOGLE_REGISTER'
    THEN 'CREATE'
  WHEN LEFT(UPPER(action), 7) = 'CREATE_'
    THEN 'CREATE'
  WHEN LEFT(UPPER(action), 7) = 'UPDATE_'
    THEN 'UPDATE'
  WHEN LEFT(UPPER(action), 11) = 'REACTIVATE_' OR UPPER(action) = 'REACTIVATE'
    THEN 'ACTIVATE'
  WHEN LEFT(UPPER(action), 11) = 'DEACTIVATE_'
    THEN 'DEACTIVATE'
  ELSE action
END
WHERE action IS NOT NULL;

COMMIT;
