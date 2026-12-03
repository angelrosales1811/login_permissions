BEGIN;
DO $migration$
DECLARE v_app_id uuid;
v_module_id uuid;
v_resource_id uuid;
v_permission_id uuid;
v_admin_role_id uuid;
v_matching_rows integer;
BEGIN
SELECT COUNT(*) INTO v_matching_rows
FROM public.applications
WHERE code = 'app_aim'
  AND active IS TRUE;
IF v_matching_rows <> 1 THEN RAISE EXCEPTION 'Expected one active app_aim application, found %',
v_matching_rows;
END IF;
SELECT id INTO v_app_id
FROM public.applications
WHERE code = 'app_aim'
  AND active IS TRUE;
SELECT COUNT(*) INTO v_matching_rows
FROM public.roles
WHERE internal_name = 'role_iam_admin'
  AND active IS TRUE;
IF v_matching_rows <> 1 THEN RAISE EXCEPTION 'Expected one active role_iam_admin role, found %',
v_matching_rows;
END IF;
SELECT id INTO v_admin_role_id
FROM public.roles
WHERE internal_name = 'role_iam_admin'
  AND active IS TRUE;
SELECT COUNT(*) INTO v_matching_rows
FROM public.permissions
WHERE internal_name = 'iam_read_only'
  AND permission_code = '444'
  AND active IS TRUE;
IF v_matching_rows <> 1 THEN RAISE EXCEPTION 'Expected one active iam_read_only permission with code 444, found %',
v_matching_rows;
END IF;
SELECT id INTO v_permission_id
FROM public.permissions
WHERE internal_name = 'iam_read_only'
  AND permission_code = '444'
  AND active IS TRUE;
INSERT INTO public.modules (
    internal_name,
    external_name,
    application_id,
    active,
    created_at,
    updated_at
  )
VALUES (
    'module_monitoring',
    'Monitoring',
    v_app_id,
    TRUE,
    pg_catalog.now(),
    pg_catalog.now()
  ) ON CONFLICT (internal_name) DO
UPDATE
SET external_name = EXCLUDED.external_name,
  active = TRUE,
  updated_at = pg_catalog.now()
RETURNING id INTO v_module_id;
IF NOT EXISTS (
  SELECT 1
  FROM public.modules
  WHERE id = v_module_id
    AND application_id = v_app_id
) THEN RAISE EXCEPTION 'module_monitoring already exists under a different application';
END IF;
INSERT INTO public.resources (
    internal_name,
    external_name,
    description,
    application_id,
    active,
    created_at,
    updated_at
  )
VALUES (
    'resource_monitoring',
    'Monitoring',
    'Read-only operational RBAC monitoring APIs',
    v_app_id,
    TRUE,
    pg_catalog.now(),
    pg_catalog.now()
  ) ON CONFLICT (internal_name) DO
UPDATE
SET external_name = EXCLUDED.external_name,
  description = EXCLUDED.description,
  active = TRUE,
  updated_at = pg_catalog.now()
RETURNING id INTO v_resource_id;
IF NOT EXISTS (
  SELECT 1
  FROM public.resources
  WHERE id = v_resource_id
    AND application_id = v_app_id
) THEN RAISE EXCEPTION 'resource_monitoring already exists under a different application';
END IF;
INSERT INTO public.module_resources (
    module_id,
    resource_id,
    active,
    created_at,
    updated_at
  )
VALUES (
    v_module_id,
    v_resource_id,
    TRUE,
    pg_catalog.now(),
    pg_catalog.now()
  ) ON CONFLICT (module_id, resource_id) DO
UPDATE
SET active = TRUE,
  updated_at = pg_catalog.now();
INSERT INTO public.role_permissions (
    role_id,
    resource_id,
    permission_id,
    application_id,
    active,
    created_at,
    updated_at
  )
VALUES (
    v_admin_role_id,
    v_resource_id,
    v_permission_id,
    v_app_id,
    TRUE,
    pg_catalog.now(),
    pg_catalog.now()
  ) ON CONFLICT (role_id, resource_id) DO
UPDATE
SET permission_id = EXCLUDED.permission_id,
  application_id = EXCLUDED.application_id,
  active = TRUE,
  updated_at = pg_catalog.now();
IF EXISTS (
  SELECT 1
  FROM public.role_permissions role_permission
    INNER JOIN public.roles role ON role.id = role_permission.role_id
  WHERE role_permission.resource_id = v_resource_id
    AND role_permission.active IS TRUE
    AND role.internal_name <> 'role_iam_admin'
) THEN RAISE EXCEPTION 'Monitoring permission is assigned to an unauthorized active role';
END IF;
END;
$migration$;
COMMIT;
-- Rollback after disabling the Monitoring APIs:
-- Review the pre-migration state first. This migration upserts and reactivates
-- named catalog rows, so automatically deleting them could remove pre-existing data.
-- UPDATE public.role_permissions
-- SET active = FALSE
-- WHERE role_id = (SELECT id FROM public.roles WHERE internal_name = 'role_iam_admin')
--   AND resource_id = (SELECT id FROM public.resources WHERE internal_name = 'resource_monitoring')
--   AND permission_id = (SELECT id FROM public.permissions WHERE internal_name = 'iam_read_only');
-- UPDATE public.module_resources
-- SET active = FALSE
-- WHERE module_id = (SELECT id FROM public.modules WHERE internal_name = 'module_monitoring')
--   AND resource_id = (SELECT id FROM public.resources WHERE internal_name = 'resource_monitoring');
-- Leave catalog rows in place unless their pre-migration state and all references
-- have been reviewed and a deliberate cleanup is approved.