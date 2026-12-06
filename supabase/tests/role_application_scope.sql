BEGIN;

DO $test$
DECLARE
  app_a uuid;
  app_b uuid;
  inactive_app uuid;
  role_a uuid;
  module_b uuid;
  resource_b uuid;
  permission_id uuid;
  menu_b uuid;
BEGIN
  INSERT INTO public.applications (code, name, active)
  VALUES ('ROLE_SCOPE_A_' || gen_random_uuid()::text, 'Role scope test A', true)
  RETURNING id INTO app_a;

  INSERT INTO public.applications (code, name, active)
  VALUES ('ROLE_SCOPE_B_' || gen_random_uuid()::text, 'Role scope test B', true)
  RETURNING id INTO app_b;

  INSERT INTO public.applications (code, name, active)
  VALUES ('ROLE_SCOPE_INACTIVE_' || gen_random_uuid()::text, 'Role scope inactive', false)
  RETURNING id INTO inactive_app;

  INSERT INTO public.roles (application_id, internal_name, external_name, active)
  VALUES (app_a, 'ROLE_SCOPE_DUP', 'Role scope duplicate', true)
  RETURNING id INTO role_a;

  INSERT INTO public.roles (application_id, internal_name, external_name, active)
  VALUES (app_b, 'ROLE_SCOPE_DUP', 'Role scope duplicate', true);

  BEGIN
    INSERT INTO public.roles (application_id, internal_name, external_name, active)
    VALUES (app_a, 'role_scope_dup', 'Other display name', true);
    RAISE EXCEPTION 'Expected duplicate role name rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.roles (internal_name, external_name, active)
    VALUES ('ROLE_SCOPE_NO_APP', 'Role without app', true);
    RAISE EXCEPTION 'Expected missing application rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN foreign_key_violation OR not_null_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.roles (application_id, internal_name, external_name, active)
    VALUES (inactive_app, 'ROLE_SCOPE_INACTIVE_APP', 'Inactive app role', true);
    RAISE EXCEPTION 'Expected inactive application rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN foreign_key_violation THEN NULL;
  END;

  INSERT INTO public.modules (application_id, internal_name, external_name, active)
  VALUES (app_b, 'ROLE_SCOPE_MODULE', 'Module B', true)
  RETURNING id INTO module_b;

  BEGIN
    INSERT INTO public.role_modules (role_id, module_id, application_id, active)
    VALUES (role_a, module_b, app_b, true);
    RAISE EXCEPTION 'Expected cross-application module rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;

  INSERT INTO public.resources (application_id, internal_name, external_name, active)
  VALUES (app_b, 'ROLE_SCOPE_RESOURCE', 'Resource B', true)
  RETURNING id INTO resource_b;

  INSERT INTO public.permissions (internal_name, external_name, permission_code, active)
  VALUES ('ROLE_SCOPE_PERMISSION', 'Permission', 'TST', true)
  RETURNING id INTO permission_id;

  BEGIN
    INSERT INTO public.role_permissions (
      role_id, resource_id, permission_id, application_id, active
    )
    VALUES (role_a, resource_b, permission_id, app_b, true);
    RAISE EXCEPTION 'Expected cross-application resource rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;

  INSERT INTO public.menus (application_id, internal_name, external_name, active)
  VALUES (app_b, 'ROLE_SCOPE_MENU', 'Menu B', true)
  RETURNING id INTO menu_b;

  BEGIN
    INSERT INTO public.role_menus (role_id, menu_id, application_id, active)
    VALUES (role_a, menu_b, app_b, true);
    RAISE EXCEPTION 'Expected cross-application menu rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;

  BEGIN
    DELETE FROM public.roles WHERE id = role_a;
    RAISE EXCEPTION 'Expected physical role delete rejection' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.applications SET active = false WHERE id = app_a;
    RAISE EXCEPTION 'Expected active-role application guard' USING ERRCODE = 'P0001';
  EXCEPTION
    WHEN check_violation THEN NULL;
  END;
END;
$test$;

ROLLBACK;
