BEGIN;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.applications
    WHERE id::text = '30aa6643-de90-4dee-845c-687a31dc781f'
  ) THEN
    RAISE EXCEPTION
      'Cannot create the AUDIT module and resource: IAM application 30aa6643-de90-4dee-845c-687a31dc781f does not exist';
  END IF;
END;
$migration$;

INSERT INTO public.modules (
  internal_name,
  external_name,
  route,
  icon,
  display_order,
  application_id,
  active,
  created_by,
  created_at,
  updated_by,
  updated_at,
  ip_creation,
  ip_update
)
SELECT
  'AUDIT',
  'Auditoría',
  '/iam/audit',
  NULL,
  0,
  app.id,
  TRUE,
  NULL,
  NOW(),
  NULL,
  NOW(),
  NULL,
  NULL
FROM public.applications AS app
WHERE NOT EXISTS (
  SELECT 1
  FROM public.modules
  WHERE UPPER(internal_name) = 'AUDIT'
    AND application_id::text = '30aa6643-de90-4dee-845c-687a31dc781f'
)
  AND app.id::text = '30aa6643-de90-4dee-845c-687a31dc781f';

INSERT INTO public.resources (
  internal_name,
  external_name,
  description,
  application_id,
  active,
  created_by,
  created_at,
  updated_by,
  updated_at,
  ip_creation,
  ip_update
)
SELECT
  'AUDIT',
  'Auditoría',
  'Acceso de lectura a los historiales de auditoría.',
  app.id,
  TRUE,
  NULL,
  NOW(),
  NULL,
  NOW(),
  NULL,
  NULL
FROM public.applications AS app
WHERE NOT EXISTS (
  SELECT 1
  FROM public.resources
  WHERE UPPER(internal_name) = 'AUDIT'
    AND application_id::text = '30aa6643-de90-4dee-845c-687a31dc781f'
)
  AND app.id::text = '30aa6643-de90-4dee-845c-687a31dc781f';

INSERT INTO public.module_resources (
  module_id,
  resource_id,
  active,
  created_by,
  created_at,
  updated_by,
  updated_at,
  ip_creation,
  ip_update
)
SELECT m.id, r.id, m.active AND r.active, NULL, NOW(), NULL, NOW(), NULL, NULL
FROM public.modules AS m
JOIN public.resources AS r
  ON r.application_id::text = m.application_id::text
WHERE UPPER(m.internal_name) = 'AUDIT'
  AND m.application_id::text = '30aa6643-de90-4dee-845c-687a31dc781f'
  AND UPPER(r.internal_name) = 'AUDIT'
  AND NOT EXISTS (
    SELECT 1
    FROM public.module_resources AS mr
    WHERE mr.module_id = m.id
      AND mr.resource_id = r.id
  );

COMMIT;
