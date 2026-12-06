BEGIN;
ALTER TABLE public.roles
ADD COLUMN IF NOT EXISTS application_id uuid;
CREATE TEMP TABLE role_application_manual_map (
  role_id uuid PRIMARY KEY,
  application_id uuid NOT NULL
);
-- Insert approved mappings here for roles with no module/resource/menu association:
-- INSERT INTO pg_temp.role_application_manual_map (role_id, application_id)
-- VALUES ('<role-uuid>'::uuid, '<application-uuid>'::uuid);
DO $migration$
DECLARE invalid_relation text;
conflicting_role text;
unresolved_roles text;
BEGIN
SELECT source INTO invalid_relation
FROM (
    (
      SELECT 'role_modules'::text AS source
      FROM public.role_modules relation
        LEFT JOIN public.modules module ON module.id = relation.module_id
      WHERE module.id IS NULL
        OR module.application_id IS NULL
        OR (
          relation.application_id IS NOT NULL
          AND relation.application_id IS DISTINCT
          FROM module.application_id
        )
      LIMIT 1
    )
    UNION ALL
    (
      SELECT 'role_permissions'
      FROM public.role_permissions relation
        LEFT JOIN public.resources resource ON resource.id = relation.resource_id
      WHERE resource.id IS NULL
        OR resource.application_id IS NULL
        OR relation.application_id IS DISTINCT
      FROM resource.application_id
      LIMIT 1
    )
    UNION ALL
    (
      SELECT 'role_menus'
      FROM public.role_menus relation
        LEFT JOIN public.menus menu ON menu.id = relation.menu_id
      WHERE menu.id IS NULL
        OR menu.application_id IS NULL
        OR relation.application_id IS DISTINCT
      FROM menu.application_id
      LIMIT 1
    )
  ) invalid;
IF invalid_relation IS NOT NULL THEN RAISE EXCEPTION 'Cannot infer role application: inconsistent or missing application ownership in public.%',
invalid_relation USING HINT = 'Repair the association and its module/resource/menu application_id before retrying.';
END IF;
WITH candidates AS (
  SELECT relation.role_id,
    module.application_id
  FROM public.role_modules relation
    JOIN public.modules module ON module.id = relation.module_id
  UNION ALL
  SELECT relation.role_id,
    resource.application_id
  FROM public.role_permissions relation
    JOIN public.resources resource ON resource.id = relation.resource_id
  UNION ALL
  SELECT relation.role_id,
    menu.application_id
  FROM public.role_menus relation
    JOIN public.menus menu ON menu.id = relation.menu_id
)
SELECT role_id::text INTO conflicting_role
FROM candidates
GROUP BY role_id
HAVING COUNT(DISTINCT application_id) > 1
LIMIT 1;
IF conflicting_role IS NOT NULL THEN RAISE EXCEPTION 'Role % has associations in multiple applications',
conflicting_role USING HINT = 'Move or remove conflicting role associations, then retry the migration.';
END IF;
END;
$migration$;
UPDATE public.roles role
SET application_id = manual.application_id
FROM pg_temp.role_application_manual_map manual
WHERE role.id = manual.role_id
  AND role.application_id IS NULL;
WITH candidates AS (
  SELECT relation.role_id,
    module.application_id
  FROM public.role_modules relation
    JOIN public.modules module ON module.id = relation.module_id
  UNION ALL
  SELECT relation.role_id,
    resource.application_id
  FROM public.role_permissions relation
    JOIN public.resources resource ON resource.id = relation.resource_id
  UNION ALL
  SELECT relation.role_id,
    menu.application_id
  FROM public.role_menus relation
    JOIN public.menus menu ON menu.id = relation.menu_id
),
unique_candidates AS (
  SELECT role_id,
    (ARRAY_AGG(DISTINCT application_id)) [1] AS application_id
  FROM candidates
  GROUP BY role_id
  HAVING COUNT(DISTINCT application_id) = 1
)
UPDATE public.roles role
SET application_id = candidate.application_id
FROM unique_candidates candidate
WHERE role.id = candidate.role_id
  AND role.application_id IS NULL;
DO $migration$
DECLARE unresolved_roles text;
inactive_application text;
mismatched_role text;
BEGIN
SELECT string_agg(
    id::text,
    ', '
    ORDER BY id
  ) INTO unresolved_roles
FROM (
    SELECT id
    FROM public.roles
    WHERE application_id IS NULL
    ORDER BY id
    LIMIT 20
  ) unresolved;
IF unresolved_roles IS NOT NULL THEN RAISE EXCEPTION 'Roles require an explicit application mapping: %',
unresolved_roles USING HINT = 'Populate pg_temp.role_application_manual_map in this migration and retry.';
END IF;
SELECT role.id::text INTO inactive_application
FROM public.roles role
  LEFT JOIN public.applications application ON application.id = role.application_id
WHERE application.id IS NULL
  OR application.active IS DISTINCT
FROM TRUE
LIMIT 1;
IF inactive_application IS NOT NULL THEN RAISE EXCEPTION 'Role % maps to a missing or inactive application',
inactive_application USING HINT = 'Activate or remap the application before enforcing role ownership.';
END IF;
SELECT mismatch.role_id::text INTO mismatched_role
FROM (
    SELECT relation.role_id
    FROM public.role_modules relation
      JOIN public.roles role ON role.id = relation.role_id
      JOIN public.modules module ON module.id = relation.module_id
    WHERE role.application_id IS DISTINCT
    FROM module.application_id
    UNION ALL
    SELECT relation.role_id
    FROM public.role_permissions relation
      JOIN public.roles role ON role.id = relation.role_id
      JOIN public.resources resource ON resource.id = relation.resource_id
    WHERE role.application_id IS DISTINCT
    FROM resource.application_id
    UNION ALL
    SELECT relation.role_id
    FROM public.role_menus relation
      JOIN public.roles role ON role.id = relation.role_id
      JOIN public.menus menu ON menu.id = relation.menu_id
    WHERE role.application_id IS DISTINCT
    FROM menu.application_id
  ) mismatch
LIMIT 1;
IF mismatched_role IS NOT NULL THEN RAISE EXCEPTION 'Role % has an application different from one of its modules, resources, or menus',
mismatched_role USING HINT = 'Correct the role mapping or its associations before retrying.';
END IF;
END;
$migration$;
DO $migration$
DECLARE duplicate_name text;
BEGIN
SELECT format(
    '%s (internal_name=%s)',
    application_id,
    UPPER(internal_name)
  ) INTO duplicate_name
FROM public.roles
WHERE application_id IS NOT NULL
GROUP BY application_id,
  UPPER(internal_name)
HAVING COUNT(*) > 1
LIMIT 1;
IF duplicate_name IS NOT NULL THEN RAISE EXCEPTION 'Duplicate role internal_name within an application: %',
duplicate_name USING HINT = 'Resolve normalized duplicates before creating the unique index.';
END IF;
SELECT format(
    '%s (external_name=%s)',
    application_id,
    UPPER(external_name)
  ) INTO duplicate_name
FROM public.roles
WHERE application_id IS NOT NULL
GROUP BY application_id,
  UPPER(external_name)
HAVING COUNT(*) > 1
LIMIT 1;
IF duplicate_name IS NOT NULL THEN RAISE EXCEPTION 'Duplicate role external_name within an application: %',
duplicate_name USING HINT = 'Resolve normalized duplicates before creating the unique index.';
END IF;
END;
$migration$;
UPDATE public.role_modules relation
SET application_id = role.application_id
FROM public.roles role
WHERE role.id = relation.role_id
  AND relation.application_id IS NULL;
ALTER TABLE public.roles
ALTER COLUMN application_id
SET NOT NULL;
ALTER TABLE public.role_modules
ALTER COLUMN application_id
SET NOT NULL;
ALTER TABLE public.role_permissions
ALTER COLUMN application_id
SET NOT NULL;
ALTER TABLE public.role_menus
ALTER COLUMN application_id
SET NOT NULL;
DO $migration$
DECLARE unique_constraint_name text;
unique_index_name text;
internal_name_attnum smallint;
external_name_attnum smallint;
BEGIN
SELECT attnum INTO internal_name_attnum
FROM pg_attribute
WHERE attrelid = 'public.roles'::regclass
  AND attname = 'internal_name'
  AND NOT attisdropped;
SELECT attnum INTO external_name_attnum
FROM pg_attribute
WHERE attrelid = 'public.roles'::regclass
  AND attname = 'external_name'
  AND NOT attisdropped;
FOR unique_constraint_name IN
SELECT conname
FROM pg_constraint
WHERE conrelid = 'public.roles'::regclass
  AND contype = 'u'
  AND cardinality(conkey) = 1
  AND conkey [1] IN (internal_name_attnum, external_name_attnum) LOOP EXECUTE format(
    'ALTER TABLE public.roles DROP CONSTRAINT %I',
    unique_constraint_name
  );
END LOOP;
FOR unique_index_name IN
SELECT index_class.relname
FROM pg_index index_meta
  JOIN pg_class index_class ON index_class.oid = index_meta.indexrelid
WHERE index_meta.indrelid = 'public.roles'::regclass
  AND index_meta.indisunique
  AND NOT index_meta.indisprimary
  AND index_meta.indnkeyatts = 1
  AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint constraint_meta
    WHERE constraint_meta.conindid = index_meta.indexrelid
  )
  AND (
    index_meta.indkey [0] IN (internal_name_attnum, external_name_attnum)
    OR lower(pg_get_indexdef(index_meta.indexrelid)) LIKE '%upper(%internal_name%)%'
    OR lower(pg_get_indexdef(index_meta.indexrelid)) LIKE '%upper(%external_name%)%'
  ) LOOP EXECUTE format('DROP INDEX public.%I', unique_index_name);
END LOOP;
END;
$migration$;
DO $migration$ BEGIN IF EXISTS (
  SELECT 1
  FROM pg_constraint
  WHERE conrelid = 'public.roles'::regclass
    AND conname = 'uq_roles_internal_application'
) THEN
ALTER TABLE public.roles DROP CONSTRAINT uq_roles_internal_application;
ELSE DROP INDEX IF EXISTS public.uq_roles_internal_application;
END IF;
IF EXISTS (
  SELECT 1
  FROM pg_constraint
  WHERE conrelid = 'public.roles'::regclass
    AND conname = 'uq_roles_external_application'
) THEN
ALTER TABLE public.roles DROP CONSTRAINT uq_roles_external_application;
ELSE DROP INDEX IF EXISTS public.uq_roles_external_application;
END IF;
END;
$migration$;
ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS fk_roles_application;
ALTER TABLE public.roles
ADD CONSTRAINT fk_roles_application FOREIGN KEY (application_id) REFERENCES public.applications(id) ON UPDATE RESTRICT ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_roles_application ON public.roles (application_id);
CREATE INDEX IF NOT EXISTS idx_roles_application_active ON public.roles (application_id, active);
CREATE INDEX IF NOT EXISTS idx_roles_created_at ON public.roles (created_at);
CREATE UNIQUE INDEX uq_roles_internal_application ON public.roles (application_id, UPPER(internal_name));
CREATE UNIQUE INDEX uq_roles_external_application ON public.roles (application_id, UPPER(external_name));
CREATE OR REPLACE FUNCTION public.validate_role_application() RETURNS trigger LANGUAGE plpgsql AS $function$ BEGIN IF TG_OP = 'UPDATE'
  AND NEW.application_id IS DISTINCT
FROM OLD.application_id THEN RAISE EXCEPTION 'A role cannot be moved to another application' USING ERRCODE = '23514';
END IF;
IF TG_OP = 'INSERT' THEN IF NOT EXISTS (
  SELECT 1
  FROM public.applications application
  WHERE application.id = NEW.application_id
    AND application.active IS TRUE
) THEN RAISE EXCEPTION 'The role application does not exist or is inactive' USING ERRCODE = '23503';
END IF;
ELSIF NEW.active IS TRUE
AND OLD.active IS FALSE THEN IF NOT EXISTS (
  SELECT 1
  FROM public.applications application
  WHERE application.id = NEW.application_id
    AND application.active IS TRUE
) THEN RAISE EXCEPTION 'The role application does not exist or is inactive' USING ERRCODE = '23503';
END IF;
END IF;
RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_roles_validate_application ON public.roles;
CREATE TRIGGER trg_roles_validate_application BEFORE
INSERT
  OR
UPDATE OF application_id,
  active ON public.roles FOR EACH ROW EXECUTE FUNCTION public.validate_role_application();
CREATE OR REPLACE FUNCTION public.prevent_role_physical_delete() RETURNS trigger LANGUAGE plpgsql AS $function$ BEGIN RAISE EXCEPTION 'Physical deletion of roles is forbidden; set active = false' USING ERRCODE = '23514';
END;
$function$;
DROP TRIGGER IF EXISTS trg_roles_no_delete ON public.roles;
CREATE TRIGGER trg_roles_no_delete BEFORE DELETE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.prevent_role_physical_delete();
CREATE OR REPLACE FUNCTION public.prevent_application_deactivation_with_active_roles() RETURNS trigger LANGUAGE plpgsql AS $function$ BEGIN IF OLD.active IS TRUE
  AND NEW.active IS FALSE
  AND EXISTS (
    SELECT 1
    FROM public.roles role
    WHERE role.application_id = NEW.id
      AND role.active IS TRUE
  ) THEN RAISE EXCEPTION 'An application with active roles cannot be deactivated' USING ERRCODE = '23514';
END IF;
RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_applications_roles_guard ON public.applications;
CREATE TRIGGER trg_applications_roles_guard BEFORE
UPDATE OF active ON public.applications FOR EACH ROW EXECUTE FUNCTION public.prevent_application_deactivation_with_active_roles();
CREATE OR REPLACE FUNCTION public.validate_role_module_application() RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE role_application uuid;
module_application uuid;
BEGIN
SELECT role.application_id INTO role_application
FROM public.roles role
WHERE role.id = NEW.role_id;
IF NOT FOUND THEN RAISE EXCEPTION 'Role % does not exist',
NEW.role_id USING ERRCODE = '23503';
END IF;
SELECT module.application_id INTO module_application
FROM public.modules module
WHERE module.id = NEW.module_id;
IF NOT FOUND THEN RAISE EXCEPTION 'Module % does not exist',
NEW.module_id USING ERRCODE = '23503';
END IF;
IF role_application IS DISTINCT
FROM module_application THEN RAISE EXCEPTION 'Role and module must belong to the same application' USING ERRCODE = '23514';
END IF;
NEW.application_id := role_application;
RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_role_modules_validate_application ON public.role_modules;
CREATE TRIGGER trg_role_modules_validate_application BEFORE
INSERT
  OR
UPDATE ON public.role_modules FOR EACH ROW EXECUTE FUNCTION public.validate_role_module_application();
CREATE OR REPLACE FUNCTION public.validate_role_permission_application() RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE role_application uuid;
resource_application uuid;
BEGIN
SELECT role.application_id INTO role_application
FROM public.roles role
WHERE role.id = NEW.role_id;
IF NOT FOUND THEN RAISE EXCEPTION 'Role % does not exist',
NEW.role_id USING ERRCODE = '23503';
END IF;
SELECT resource.application_id INTO resource_application
FROM public.resources resource
WHERE resource.id = NEW.resource_id;
IF NOT FOUND THEN RAISE EXCEPTION 'Resource % does not exist',
NEW.resource_id USING ERRCODE = '23503';
END IF;
IF role_application IS DISTINCT
FROM resource_application THEN RAISE EXCEPTION 'Role and resource must belong to the same application' USING ERRCODE = '23514';
END IF;
IF NOT EXISTS (
  SELECT 1
  FROM public.permissions permission
  WHERE permission.id = NEW.permission_id
) THEN RAISE EXCEPTION 'Permission % does not exist',
NEW.permission_id USING ERRCODE = '23503';
END IF;
NEW.application_id := role_application;
RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_role_permissions_validate_application ON public.role_permissions;
CREATE TRIGGER trg_role_permissions_validate_application BEFORE
INSERT
  OR
UPDATE ON public.role_permissions FOR EACH ROW EXECUTE FUNCTION public.validate_role_permission_application();
CREATE OR REPLACE FUNCTION public.validate_role_menu_application() RETURNS trigger LANGUAGE plpgsql AS $function$
DECLARE role_application uuid;
menu_application uuid;
BEGIN
SELECT role.application_id INTO role_application
FROM public.roles role
WHERE role.id = NEW.role_id;
IF NOT FOUND THEN RAISE EXCEPTION 'Role % does not exist',
NEW.role_id USING ERRCODE = '23503';
END IF;
SELECT menu.application_id INTO menu_application
FROM public.menus menu
WHERE menu.id = NEW.menu_id;
IF NOT FOUND THEN RAISE EXCEPTION 'Menu % does not exist',
NEW.menu_id USING ERRCODE = '23503';
END IF;
IF role_application IS DISTINCT
FROM menu_application THEN RAISE EXCEPTION 'Role and menu must belong to the same application' USING ERRCODE = '23514';
END IF;
NEW.application_id := role_application;
RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_role_menus_validate_application ON public.role_menus;
CREATE TRIGGER trg_role_menus_validate_application BEFORE
INSERT
  OR
UPDATE ON public.role_menus FOR EACH ROW EXECUTE FUNCTION public.validate_role_menu_application();
REVOKE ALL ON FUNCTION public.validate_role_application()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
REVOKE ALL ON FUNCTION public.prevent_role_physical_delete()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
REVOKE ALL ON FUNCTION public.prevent_application_deactivation_with_active_roles()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
REVOKE ALL ON FUNCTION public.validate_role_module_application()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
REVOKE ALL ON FUNCTION public.validate_role_permission_application()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
REVOKE ALL ON FUNCTION public.validate_role_menu_application()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
COMMIT;