-- BORRADOR: no ejecutar sin aprobacion y respaldo previo.
-- Crea solamente el recurso. No modifica modulos, roles, permisos ni relaciones.
-- Registrar antes de ejecutar si el recurso ya existe y su estado completo.
BEGIN;

DO $migration$
DECLARE
  app_id uuid;
  existing_app_id uuid;
  existing_active boolean;
BEGIN
  SELECT id INTO app_id
  FROM public.applications
  WHERE code = 'app_aim' AND active IS TRUE;

  IF app_id IS NULL THEN
    RAISE EXCEPTION 'No existe una aplicacion app_aim activa';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.resources
    WHERE internal_name = 'resource_iam_user_sessions'
  ) THEN
    INSERT INTO public.resources (
      internal_name, external_name, description, application_id, active
    )
    VALUES (
      'resource_iam_user_sessions',
      'Sesiones de Usuario',
      'Administracion y consulta de sesiones de usuario',
      app_id,
      TRUE
    )
    ON CONFLICT (internal_name) DO NOTHING;
  END IF;

  SELECT application_id, active INTO existing_app_id, existing_active
  FROM public.resources
  WHERE internal_name = 'resource_iam_user_sessions';

  IF existing_app_id IS DISTINCT FROM app_id OR existing_active IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'El recurso existe inactivo o pertenece a otra aplicacion';
  END IF;
END;
$migration$;

COMMIT;

-- Rollback: no alterar un recurso que existia antes de esta migracion.
-- Si el respaldo confirma que fue creado por ella, detener primero el uso del
-- recurso y revisar sus relaciones, permisos y dependencias posteriores.
-- Tras aprobacion, desactivar solo el UUID cuya creacion se haya comprobado:
-- UPDATE public.resources SET active = FALSE, updated_at = now()
-- WHERE id = :uuid_creado AND internal_name = 'resource_iam_user_sessions'
--   AND application_id = :uuid_app_aim;
-- Antes de aplicarlo, verificar todas las dependencias, la cache y las sesiones
-- con JWT ya emitidos; coordinar su renovacion o revocacion segun corresponda.
-- No se eliminan ni alteran automaticamente relaciones o datos existentes.
