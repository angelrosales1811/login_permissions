BEGIN;
CREATE TABLE IF NOT EXISTS public.role_menus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES public.roles(id),
  menu_id uuid NOT NULL REFERENCES public.menus(id),
  application_id uuid NOT NULL REFERENCES public.applications(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  ip_creation varchar(45),
  ip_update varchar(45),
  CONSTRAINT uq_role_menus_role_menu UNIQUE (role_id, menu_id)
);
CREATE OR REPLACE FUNCTION security.set_role_menus_updated_at() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' AS $function$ BEGIN NEW.updated_at := pg_catalog.now();
RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION security.set_role_menus_updated_at()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
DROP TRIGGER IF EXISTS role_menus_set_updated_at ON public.role_menus;
CREATE TRIGGER role_menus_set_updated_at BEFORE
UPDATE ON public.role_menus FOR EACH ROW EXECUTE FUNCTION security.set_role_menus_updated_at();
CREATE INDEX IF NOT EXISTS idx_role_menus_role_id ON public.role_menus (role_id);
CREATE INDEX IF NOT EXISTS idx_role_menus_menu_id ON public.role_menus (menu_id);
CREATE INDEX IF NOT EXISTS idx_role_menus_application_id ON public.role_menus (application_id);
CREATE INDEX IF NOT EXISTS idx_role_menus_active ON public.role_menus (active);
ALTER TABLE public.role_menus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.role_menus
FROM PUBLIC,
  anon,
  authenticated;
GRANT ALL ON TABLE public.role_menus TO service_role;
CREATE OR REPLACE FUNCTION security.bump_permission_tree_global_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' AS $function$ BEGIN
UPDATE security.permission_tree_cache_state
SET revision = revision + 1
WHERE singleton_id = 1;
IF NOT FOUND THEN RAISE EXCEPTION 'Permission tree cache revision row is missing';
END IF;
RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION security.bump_permission_tree_user_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' AS $function$
DECLARE affected_user_ids uuid [] := ARRAY []::uuid [];
affected_role_ids uuid [] := ARRAY []::uuid [];
affected_module_ids uuid [] := ARRAY []::uuid [];
BEGIN IF TG_TABLE_SCHEMA = 'public'
AND TG_TABLE_NAME = 'user_roles' THEN IF TG_OP = 'INSERT' THEN affected_user_ids := ARRAY [NEW.user_id];
ELSIF TG_OP = 'DELETE' THEN affected_user_ids := ARRAY [OLD.user_id];
ELSE affected_user_ids := ARRAY [OLD.user_id, NEW.user_id];
END IF;
ELSIF TG_TABLE_SCHEMA = 'security'
AND TG_TABLE_NAME = 'permission_cache' THEN IF TG_OP = 'INSERT' THEN affected_user_ids := ARRAY [NEW.user_id];
ELSIF TG_OP = 'DELETE' THEN affected_user_ids := ARRAY [OLD.user_id];
ELSE affected_user_ids := ARRAY [OLD.user_id, NEW.user_id];
END IF;
ELSIF TG_TABLE_SCHEMA = 'public'
AND TG_TABLE_NAME IN ('role_modules', 'role_permissions', 'role_menus') THEN IF TG_OP = 'INSERT' THEN affected_role_ids := ARRAY [NEW.role_id];
ELSIF TG_OP = 'DELETE' THEN affected_role_ids := ARRAY [OLD.role_id];
ELSE affected_role_ids := ARRAY [OLD.role_id, NEW.role_id];
END IF;
SELECT ARRAY(
    SELECT DISTINCT ur.user_id
    FROM public.user_roles ur
    WHERE ur.role_id = ANY (affected_role_ids)
  ) INTO affected_user_ids;
ELSIF TG_TABLE_SCHEMA = 'public'
AND TG_TABLE_NAME = 'module_resources' THEN IF TG_OP = 'INSERT' THEN affected_module_ids := ARRAY [NEW.module_id];
ELSIF TG_OP = 'DELETE' THEN affected_module_ids := ARRAY [OLD.module_id];
ELSE affected_module_ids := ARRAY [OLD.module_id, NEW.module_id];
END IF;
SELECT ARRAY(
    SELECT DISTINCT ur.user_id
    FROM public.role_modules rm
      INNER JOIN public.user_roles ur ON ur.role_id = rm.role_id
    WHERE rm.module_id = ANY (affected_module_ids)
  ) INTO affected_user_ids;
ELSE RAISE EXCEPTION 'Unsupported permission tree invalidation source: %.%',
TG_TABLE_SCHEMA,
TG_TABLE_NAME;
END IF;
INSERT INTO security.permission_tree_user_state (user_id, revision)
SELECT DISTINCT affected.user_id,
  1
FROM pg_catalog.unnest(affected_user_ids) AS affected(user_id)
WHERE affected.user_id IS NOT NULL ON CONFLICT (user_id) DO
UPDATE
SET revision = security.permission_tree_user_state.revision + 1;
RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION security.bump_permission_tree_global_revision()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
REVOKE ALL ON FUNCTION security.bump_permission_tree_user_revision()
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
DROP TRIGGER IF EXISTS permission_tree_cache_revision ON public.role_menus;
CREATE TRIGGER permission_tree_cache_revision
AFTER
INSERT
  OR
UPDATE
  OR DELETE ON public.role_menus FOR EACH STATEMENT EXECUTE FUNCTION security.bump_permission_tree_global_revision();
DROP TRIGGER IF EXISTS permission_tree_cache_revision_truncate ON public.role_menus;
CREATE TRIGGER permission_tree_cache_revision_truncate
AFTER TRUNCATE ON public.role_menus FOR EACH STATEMENT EXECUTE FUNCTION security.bump_permission_tree_global_revision();
DROP TRIGGER IF EXISTS permission_tree_cache_user_revision ON public.role_menus;
CREATE TRIGGER permission_tree_cache_user_revision
AFTER
INSERT
  OR
UPDATE
  OR DELETE ON public.role_menus FOR EACH ROW EXECUTE FUNCTION security.bump_permission_tree_user_revision();
CREATE TABLE IF NOT EXISTS security.phase_0_6_menu_permissions_backup (menu_permission_id uuid PRIMARY KEY);
ALTER TABLE security.phase_0_6_menu_permissions_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE security.phase_0_6_menu_permissions_backup
FROM PUBLIC,
  anon,
  authenticated,
  service_role;
INSERT INTO public.role_menus (role_id, menu_id, application_id, active)
SELECT DISTINCT rp.role_id,
  mi.menu_id,
  menu.application_id,
  true
FROM public.menu_permissions mp
  JOIN public.menu_items mi ON mi.id = mp.menu_item_id
  JOIN public.menus menu ON menu.id = mi.menu_id
  JOIN public.role_permissions rp ON rp.permission_id = mp.permission_id
  AND rp.application_id = menu.application_id
  JOIN public.roles r ON r.id = rp.role_id
WHERE mp.active = true
  AND rp.active = true
  AND r.active = true
  AND mi.active = true
  AND menu.active = true
  AND mp.application_id = mi.application_id
  AND mi.application_id = menu.application_id ON CONFLICT (role_id, menu_id) DO NOTHING;
INSERT INTO security.phase_0_6_menu_permissions_backup (menu_permission_id)
SELECT id
FROM public.menu_permissions
WHERE active = true ON CONFLICT (menu_permission_id) DO NOTHING;
UPDATE public.menu_permissions
SET active = false
WHERE active = true;
COMMIT;
-- Rollback after restoring the previous backend:
-- UPDATE public.menu_permissions mp
-- SET active = true
-- WHERE EXISTS (
--   SELECT 1
--   FROM security.phase_0_6_menu_permissions_backup b
--   WHERE b.menu_permission_id = mp.id
-- );
-- The backup table and role_menus table are intentionally retained until rollback/
-- forward-deployment verification is complete.