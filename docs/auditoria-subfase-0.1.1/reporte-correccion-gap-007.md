# Reporte de correccion - GAP-007

**Fecha:** 2026-11-29

## Resumen

Se corrigieron las descripciones Swagger heredadas de Roles en los cuatro endpoints definidos por GAP-007.

## Controllers revisados

- `ApplicationsController`
- `ModulesController`
- `ResourcesController`
- `PermissionsController`

## Decorators corregidos

| Controller | Decorator | Cambios |
|---|---|---|
| ApplicationsController | `@ApiOperation` y `@ApiResponse` | Summary actualizado; descripcion adaptada a Applications; respuesta 200 y 403 especificadas |
| ModulesController | `@ApiOperation` y `@ApiResponse` | Summary actualizado; descripcion adaptada a Modules; respuesta 200 y 403 especificadas |
| ResourcesController | `@ApiOperation` y `@ApiResponse` | Summary actualizado; descripcion adaptada a Resources; respuesta 200 y 403 especificadas |
| PermissionsController | `@ApiOperation` y `@ApiResponse` | Summary actualizado; descripcion adaptada a reconstruccion masiva; respuesta 403 agregada |

## Endpoints afectados

### PATCH /api/v1/applications/:id/status

- Nuevo summary: `Activar o desactivar aplicación`
- Describe el cambio lógico de `active` y el impacto sobre módulos, recursos y permisos.
- Responses documentadas: `200`, `403`, `404`.

### PATCH /api/v1/modules/:id/status

- Nuevo summary: `Activar o desactivar módulo`
- Describe el impacto sobre role_modules, navegación dinámica y permission cache.
- Responses documentadas: `200`, `403`, `404`.

### PATCH /api/v1/resources/:id/status

- Nuevo summary: `Activar o desactivar recurso`
- Describe el cambio lógico de `active`, las relaciones RBAC afectadas y la reconstrucción del cache.
- Responses documentadas: `200`, `403`, `404`.

### POST /api/v1/permissions/cache/rebuild-all

- Nuevo summary: `Reconstruir masivamente el permission cache`
- Describe la reconstrucción de usuarios activos a partir de roles, módulos y permisos.
- Responses documentadas: `200`, `403`.

## Inconsistencias restantes

No quedan coincidencias de `Soft Delete de rol` en los cuatro controllers revisados.

Se detectaron `To Do` en tres comentarios decorativos del controlador de navegación:

- `navigation.controller.ts`: `GET /navigation/menu-items/:id`
- `navigation.controller.ts`: `PATCH /navigation/menu-items/:id`
- `navigation.controller.ts`: `PATCH /navigation/menu-items/:id/order`

No representan texto Swagger heredado de Roles, pero deberían eliminarse o sustituirse por comentarios técnicos reales una vez que esos endpoints estén estabilizados.

## Recomendaciones de estandarizacion

- Usar el mismo summary para operaciones equivalentes: `Activar o desactivar <entidad>`.
- Reservar `Soft Delete` únicamente para la descripción técnica de la operación lógica y no como sustituto del nombre de la entidad.
- Incluir siempre en operaciones protegidas las respuestas `200`, `403` y, cuando aplique, `404`.
- Documentar explícitamente si el endpoint elimina físicamente datos o solo cambia `active`.
- Mantener en describir el impacto sobre permission cache, roles, módulos y navegación solo cuando corresponda a la entidad.
- Eliminar comentarios `To Do` una vez implementada o confirmada la funcionalidad.

## Validacion

Se ejecutó `npm run build`.

Resultado: compilación exitosa.
