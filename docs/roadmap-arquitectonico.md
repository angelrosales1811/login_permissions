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

## FASE 0.4 — Auditoría y trazabilidad RBAC

**Estado:** cerrada satisfactoriamente tras la validación post-implementación
del 2026-11-30.

- La fuente oficial de auditoría es `security.audit_log`; no se crea
  `public.rbac_audit_log` ni `security.rbac_audit_log`.
- La migración
  `docs/database/migrations/2026-11-30-phase-0.4-rbac-audit.sql` valida/
  normaliza `application_id` como UUID, asigna a registros históricos la
  aplicación IAM `30aa6643-de90-4dee-845c-687a31dc781f` y aplica `NOT NULL`.
  También normaliza nombres/acciones históricos. No modifica
  `public.permissions` ni sus códigos.
- La migración idempotente
  `docs/database/migrations/2026-11-30-phase-0.4-audit-resource.sql` crea o
  reutiliza el módulo `AUDIT` de IAM, el recurso `AUDIT` y su relación
  `module_resources`; no depende de que el módulo exista previamente.
- En la validación post-implementación se detectaron las relaciones históricas
  `IAM → AUDIT` (2026-11-16) y canónica `AUDIT → AUDIT` (2026-11-30). La
  relación histórica quedó inactiva mediante `active = false`, sin borrado
  físico; la relación `AUDIT → AUDIT` se conserva activa como fuente de verdad.
- El backfill de `application_id` se completó, la comprobación de nulos dio
  cero y la columna quedó en `NOT NULL`.
- `AuditLogService` es el punto central usado por los servicios. Escribe actor,
  IP, estado anterior/nuevo, entidad, acción, resultado y aplicación IAM.
  Los nombres de entidades se guardan en `snake_case`; las relaciones usan
  `ASSIGN_*`/`REMOVE_*`. Los errores de escritura de auditoría se propagan.
- `GET /audit/rbac` ofrece filtros y paginación; las rutas
  `/audit/rbac/entity/:entity` y `/audit/rbac/entity/:entity/:id` reconstruyen
  el historial completo de una entidad o registro. Requieren JWT y
  `PermissionsGuard` con `IAM / módulo AUDIT / recurso AUDIT / 444`
  (`READ_ONLY`). El permiso debe asignarse a los roles autorizados mediante la
  relación `RolePermission` existente. No se crean códigos ni registros nuevos
  en `public.permissions`.
- Swagger documenta filtros, respuestas y el catálogo de acciones auditables.
- No existe una tabla dedicada de auditoría RBAC: los registros permanecen en
  `security.audit_log`.
- La prueba controlada con caché regenerada y un JWT nuevo confirmó el acceso
  de `admin@crm.com`, incluido el permiso efectivo `777`; `GET /audit/rbac`
  continuó funcionando sin afectación detectada a autenticación, autorización,
  caché, JWT ni navegación.
- La FASE 0.4 queda cerrada. El análisis del hallazgo, la prueba controlada,
  la decisión de conservar inactiva la relación histórica y las recomendaciones
  están documentados en el [informe de cierre](./FASE-0.4-CIERRE-AUDITORIA-RBAC.md).

## FASE 0.5 — Optimización de rendimiento

**Estado:** implementación parcial; las optimizaciones de caché de permisos y
snapshots de árboles están en el código, y el esquema de árboles está aplicado
en producción. Falta desplegar/validar el código de aplicación, las pruebas de
integración y las mediciones representativas.

- **0.5.1 — Permission Cache:** la regeneración por usuario usa una consulta
  agrupada, reemplazo transaccional y bloqueo por usuario. El rebuild por rol y
  el global tienen concurrencia acotada; el rebuild global reporta errores por
  usuario y se reserva para reparación/administración. Falta medir paridad y
  rendimiento con volumen representativo. No se encontró `permission_log` en
  el catálogo consultado, el código ni las migraciones revisadas.
- **0.5.2 — Índices:** hay índices únicos compuestos para algunas relaciones,
  y una consulta de catálogo en PostgreSQL reportó índices válidos que
  contienen las seis columnas objetivo: `role_id`, `user_id`, `module_id`,
  `resource_id`, `permission_id` y `application_id`. El resultado también
  expuso índices equivalentes/duplicados en algunas tablas. Falta validar
  utilidad con planes de ejecución y revisar duplicados considerando sus
  constraints; que una columna figure en un índice no garantiza que sea primera
  clave ni que el índice acelere las consultas relevantes.
- **0.5.3 — Árboles:** el código de los endpoints `access-tree`, `menu-tree` y
  `system-tree` utiliza un snapshot JSONB privado por usuario. La migración
  `20261201035236_phase_0_5_tree_snapshots` fue aplicada en producción; hay
  revisiones e invalidación transaccional, auditoría de navegación preservada y
  fallback live. Falta desplegar/validar el código, probar invalidación/paridad
  en PostgreSQL y medir p50/p95 y carga representativa.
- El análisis de estado, factibilidad, justificación, riesgos y mitigaciones se
  encuentra en el [documento de análisis de FASE 0.5](./FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md).
- El plan detallado de refactor, optimización, pruebas, despliegue y reversión
  está en el [plan de implementación de FASE 0.5](./PLAN-IMPLEMENTACION-FASE-0.5-OPTIMIZACION-RENDIMIENTO.md).
- **Avance global:** parcial. Las subfases 0.5.1 y 0.5.3 tienen implementación,
  pero requieren validación y medición. La 0.5.2 aún requiere reconciliar
  índices/constraints y medir planes antes de cualquier cambio; la FASE 0.5 no
  se considera cerrada.
