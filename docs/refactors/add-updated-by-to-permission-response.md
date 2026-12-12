# Análisis previo: `updated_by` en `GET /permissions/:id`

## Situación
- `PermissionsService.findOne` devuelve la entidad `Permission` directamente (sin DTO de respuesta).
- La tabla `public.permissions` ya tiene la columna `updated_by` (uuid, nullable), verificada en la base.
- La entidad `Permission` no la mapea, por lo que TypeORM no la selecciona (no aparece en la respuesta) ni la persiste.
- `AuditEntityService.applyUpdateAudit` asigna `updated_by` en el objeto, pero al no estar mapeada el valor se pierde al guardar.

## Causa raíz
Desfase entre entidad y esquema: falta `updated_by` en `permission.entity.ts`.

## Cambio
1. `permission.entity.ts`: agregar `@Column({ type: 'uuid', nullable: true }) updated_by?: string | null`. Corrige la respuesta de lectura y además el guardado de auditoría en `update` y cambio de estado.
2. `permissions.controller.ts`: documentar el 200 de `GET :id` con ejemplo que incluye `updated_by`.
Sin archivos ni controllers nuevos ni migraciones (la columna existe).

## Impacto
- Todos los endpoints que devuelven la entidad `Permission` expondrán también `updated_by` (campo aditivo, no rompe contrato).
- Registros existentes sin modificaciones devolverán `updated_by: null`; las siguientes actualizaciones lo poblarán.
