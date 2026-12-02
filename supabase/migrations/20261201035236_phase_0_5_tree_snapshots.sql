BEGIN;

CREATE TABLE security.permission_tree_cache_state (
  singleton_id smallint PRIMARY KEY CHECK (singleton_id = 1),
  revision bigint NOT NULL DEFAULT 1
);

INSERT INTO security.permission_tree_cache_state (singleton_id, revision)
VALUES (1, 1);

CREATE TABLE security.permission_tree_user_state (
  user_id uuid PRIMARY KEY,
  revision bigint NOT NULL DEFAULT 1
);

CREATE TABLE security.permission_tree_snapshots (
  user_id uuid PRIMARY KEY,
  global_revision bigint NOT NULL,
  user_revision bigint NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  generated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE security.permission_tree_cache_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE security.permission_tree_user_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE security.permission_tree_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  security.permission_tree_cache_state,
  security.permission_tree_user_state,
  security.permission_tree_snapshots
FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE
  security.permission_tree_cache_state,
  security.permission_tree_user_state,
  security.permission_tree_snapshots
FROM service_role;

CREATE OR REPLACE FUNCTION security.bump_permission_tree_global_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  UPDATE security.permission_tree_cache_state
  SET revision = revision + 1
  WHERE singleton_id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permission tree cache revision row is missing';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION security.bump_permission_tree_user_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  affected_user_ids uuid[] := ARRAY[]::uuid[];
  affected_role_ids uuid[] := ARRAY[]::uuid[];
  affected_module_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'user_roles' THEN
    IF TG_OP = 'INSERT' THEN
      affected_user_ids := ARRAY[NEW.user_id];
    ELSIF TG_OP = 'DELETE' THEN
      affected_user_ids := ARRAY[OLD.user_id];
    ELSE
      affected_user_ids := ARRAY[OLD.user_id, NEW.user_id];
    END IF;
  ELSIF TG_TABLE_SCHEMA = 'security' AND TG_TABLE_NAME = 'permission_cache' THEN
    IF TG_OP = 'INSERT' THEN
      affected_user_ids := ARRAY[NEW.user_id];
    ELSIF TG_OP = 'DELETE' THEN
      affected_user_ids := ARRAY[OLD.user_id];
    ELSE
      affected_user_ids := ARRAY[OLD.user_id, NEW.user_id];
    END IF;
  ELSIF TG_TABLE_SCHEMA = 'public'
    AND TG_TABLE_NAME IN ('role_modules', 'role_permissions') THEN
    IF TG_OP = 'INSERT' THEN
      affected_role_ids := ARRAY[NEW.role_id];
    ELSIF TG_OP = 'DELETE' THEN
      affected_role_ids := ARRAY[OLD.role_id];
    ELSE
      affected_role_ids := ARRAY[OLD.role_id, NEW.role_id];
    END IF;

    SELECT ARRAY(
      SELECT DISTINCT ur.user_id
      FROM public.user_roles ur
      WHERE ur.role_id = ANY (affected_role_ids)
    )
    INTO affected_user_ids;
  ELSIF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'module_resources' THEN
    IF TG_OP = 'INSERT' THEN
      affected_module_ids := ARRAY[NEW.module_id];
    ELSIF TG_OP = 'DELETE' THEN
      affected_module_ids := ARRAY[OLD.module_id];
    ELSE
      affected_module_ids := ARRAY[OLD.module_id, NEW.module_id];
    END IF;

    SELECT ARRAY(
      SELECT DISTINCT ur.user_id
      FROM public.role_modules rm
      INNER JOIN public.user_roles ur ON ur.role_id = rm.role_id
      WHERE rm.module_id = ANY (affected_module_ids)
    )
    INTO affected_user_ids;
  ELSE
    RAISE EXCEPTION 'Unsupported permission tree invalidation source: %.%',
      TG_TABLE_SCHEMA, TG_TABLE_NAME;
  END IF;

  INSERT INTO security.permission_tree_user_state (user_id, revision)
  SELECT DISTINCT affected.user_id, 1
  FROM unnest(affected_user_ids) AS affected(user_id)
  WHERE affected.user_id IS NOT NULL
  ON CONFLICT (user_id) DO UPDATE
  SET revision = security.permission_tree_user_state.revision + 1;

  RETURN NULL;
END;
$function$;

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.applications
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.roles
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.modules
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.resources
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.permissions
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.menus
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.menu_items
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.menu_permissions
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision_truncate
AFTER TRUNCATE ON public.user_roles
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision_truncate
AFTER TRUNCATE ON public.role_modules
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision_truncate
AFTER TRUNCATE ON public.role_permissions
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision_truncate
AFTER TRUNCATE ON public.module_resources
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_revision_truncate
AFTER TRUNCATE ON security.permission_cache
FOR EACH STATEMENT
EXECUTE FUNCTION security.bump_permission_tree_global_revision();

CREATE TRIGGER permission_tree_cache_user_revision
AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW
EXECUTE FUNCTION security.bump_permission_tree_user_revision();

CREATE TRIGGER permission_tree_cache_user_revision
AFTER INSERT OR UPDATE OR DELETE ON public.role_modules
FOR EACH ROW
EXECUTE FUNCTION security.bump_permission_tree_user_revision();

CREATE TRIGGER permission_tree_cache_user_revision
AFTER INSERT OR UPDATE OR DELETE ON public.role_permissions
FOR EACH ROW
EXECUTE FUNCTION security.bump_permission_tree_user_revision();

CREATE TRIGGER permission_tree_cache_user_revision
AFTER INSERT OR UPDATE OR DELETE ON public.module_resources
FOR EACH ROW
EXECUTE FUNCTION security.bump_permission_tree_user_revision();

CREATE TRIGGER permission_tree_cache_user_revision
AFTER INSERT OR UPDATE OR DELETE ON security.permission_cache
FOR EACH ROW
EXECUTE FUNCTION security.bump_permission_tree_user_revision();

COMMIT;