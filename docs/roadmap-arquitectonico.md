# Roadmap Arquitectónico

## API transversal de catálogos y diagramación

**Estado:** implementado.

- **FASE 0.2.2 — Consulta de relaciones:** completada para Applications, Roles,
  Modules, Resources, Permissions y Menus mediante `GET /:id/relations`.
- **FASE 0.2.3 — Usuarios relacionados:** completada para Applications, Roles y
  Menus mediante `GET /:id/users`.
- **FASE 0.7 — Diagramación base:** capa API implementada para Applications,
  Roles, Modules, Resources y Menus mediante `GET /:id/diagram`. Las respuestas
  contienen nodos, aristas y Mermaid.
- `CatalogRelationsService` concentra consultas batched con filtros de estado;
  las entidades y asociaciones inactivas se excluyen por defecto y pueden
  incluirse mediante `?includeInactive=true`.
- La consulta de usuarios de Menus respeta permisos efectivos, roles y módulos
  activos. El DTO expone `username: null` porque `UserProfile` no almacena ese
  atributo; se devuelve el correo y el nombre disponible.
- La capa no introduce lógica de ciclo de vida ni endpoints de eliminación.

## Ciclo de vida de usuarios

**Estado:** implementado y cerrado conforme a ADR-008.

### Alcance vigente

- Aprovisionamiento automático durante autenticación, con asignación inicial del rol `Guest`.
- Consulta individual mediante `GET /users/:id`.
- Actualización del nombre administrativo mediante `PATCH /users/:id`.
- Activación y desactivación mediante `PATCH /users/:id/status`.
- Revocación de sesiones al desactivar una cuenta, delegada en `AuthService`.
- Sin eliminación física de perfiles por API.

### Evolución futura (no comprometida)

- Evaluar aprovisionamiento administrativo o por lotes únicamente mediante una decisión arquitectónica posterior.
- Definir reglas de sincronización antes de integrar otros proveedores de identidad, como Entra ID, Keycloak o Auth0.

`POST /users` permanece reservado hasta que esa evolución sea aprobada. `DELETE /users/:id` está fuera del modelo vigente para preservar auditoría e historial.

## FASE 0.3 — Protección contra reemplazos accidentales

**Estado:** completada en la capa API.

- Las asociaciones de `UserRoles`, `RoleModules`, `RolePermissions`,
  `ModuleResources` y `MenuPermissions` son idempotentes: las filas históricas
  se reactivan y no se crean duplicados.
- Los `PUT` de reemplazo existentes aplican diferencias: conservan relaciones
  sin cambios, activan/agregan las entrantes y desactivan solo las omitidas.
- Las cinco rutas `POST .../impact` previsualizan conteos, advertencias y
  relaciones afectadas sin escribir datos.
- El ciclo de vida individual usa los `PATCH .../status` existentes. Para
  Menus, la asignación y el estado del permiso aplican a las asociaciones de
  todos los MenuItems activos del menú.
- Cada transición escribe auditoría con el usuario del contexto de petición,
  relación, estado anterior/nuevo y acción. Los errores de persistencia del
  registro de auditoría se propagan al solicitante.
- `UserRoles` reconstruye solo la caché del usuario afectado; cambios de
  `RoleModules` y `RolePermissions` reconstruyen los usuarios del rol afectado.
  `ModuleResources` y `MenuPermissions` no usan caché derivada para sus
  consultas actuales, por lo que se leen directamente y no provocan un rebuild
  global.
- La migración
  `docs/database/migrations/2026-11-29-phase-0.3-relationship-lifecycle.sql`
  asegura las columnas de estado/auditoría, normaliza `updated_by` como UUID y
  agrega índices únicos sobre las claves de negocio sin eliminar registros.
  Se detiene explícitamente si detecta `active` nulo, valores de auditoría no
  UUID o duplicados que impidan crear los índices.
- No se agregan endpoints `DELETE`; las relaciones siguen la política de
  [ADR-001](./adr/ADR-001-Politica-Global-SoftDelete.md).
