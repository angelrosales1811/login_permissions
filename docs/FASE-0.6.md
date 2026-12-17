# FASE 0.6 — Desacoplamiento de navegación y autorización

**Estado del código:** implementado.  
**Estado de migración:** creada y versionada; pendiente de aplicación y validación en Supabase.  
**Fecha:** 2026-12-02.

## Resumen ejecutivo

La navegación efectiva ahora se deriva de `UserRoles -> RoleMenus -> Menus -> MenuItems`. Permisos, módulos y `security.permission_cache` no intervienen en la construcción del menú. La autorización continúa exclusivamente en `RolePermissions` y el mecanismo RBAC existente.

Se agregó la entidad `RoleMenu`, administración para asignar, reemplazar, listar y cambiar el estado de menús por rol, auditoría específica y una migración que crea la relación, actualiza la invalidación de snapshots, traslada asignaciones compatibles y desactiva las filas activas de `menu_permissions` con respaldo de rollback. No se creó `UserMenus` ni se eliminó la tabla histórica.

Las tres rutas principales de navegación conservan su forma de respuesta. Las antiguas rutas administrativas de permisos de menú ya no están registradas y responden `404 Not Found`; la administración de navegación se realiza mediante `RoleMenus`. La migración no se ejecutó sobre una base de datos remota; la comprobación de triggers, backfill y rollback en Postgres queda pendiente antes del despliegue.

## 1. Objetivo

Separar de forma funcional los conceptos:

```text
Role
 ├─ RolePermissions  -> autorización
 └─ RoleMenus        -> navegación

User
 └─ UserRoles        -> herencia de ambos
```

`RolePermissions` permanece sin cambios funcionales. No se implementa `UserMenus`. `MenuPermissions` se conserva físicamente, se respalda para rollback y deja de ser la fuente operativa de navegación.

## 2. Hallazgos

La evidencia de usuarios entregada para la fase sustenta la separación:

1. **IAM (`admin@crm.com`)** funciona con roles, módulos, recursos y permisos sin menús ni `MenuPermissions`. La autorización puede existir sin una navegación definida.
2. **School Portfolio (`ricardo.flores@example.com`)** presenta `Home` y `About Me` bajo `role_portfolio_e_guest`, ambos vinculados al permiso `440`. La relación se utilizaba para visibilidad, pese a que el permiso representa autorización.

En el código previo, `NavigationService` consultaba `security.permission_cache`, `RoleModules` y `menu_permissions` para construir menús. Los árboles de usuario y los insights también derivaban relaciones desde `menu_permissions`. El guard de autorización, en cambio, opera con permisos RBAC y no necesitaba `MenuPermissions`.

La evidencia de catálogo ya documentada en `analisis_fase0.6.md` reportaba discrepancias de aplicación y filas sin emparejamiento suficiente para traducir ciegamente todas las asignaciones. Por eso el backfill migratorio sólo toma parejas activas y consistentes por aplicación; el despliegue debe revisar la paridad restante.

## 3. Decisión arquitectónica

- Adoptar `RoleMenus` como asociación `role_id -> menu_id`.
- Asignar navegación por rol y heredarla a través de `UserRoles`.
- Mostrar items activos de un menú activo asignado, sin exigir `RolePermissions`, `RoleModules` ni cache de permisos.
- Mantener autorización únicamente en `RolePermissions`.
- No implementar `UserMenus`.
- Conservar `MenuPermissions`, índices, constraints y auditoría histórica.
- Mantener vacía la propiedad `requiredPermissions` del árbol de acceso para conservar la forma de respuesta mientras deja de presentarse como regla funcional de navegación.

## 4. Diseño de `role_menus`

Entidad TypeORM: `RoleMenu` en `src/modules/roles/entities/role-menu.entity.ts`.

| Columna | Tipo/uso |
|---|---|
| `id` | UUID, PK |
| `role_id` | UUID, FK a `roles` |
| `menu_id` | UUID, FK a `menus` |
| `application_id` | UUID, FK a `applications` |
| `active` | boolean, `true` por defecto |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()`; trigger lo actualiza en cada UPDATE |
| `created_by`, `updated_by` | UUID nullable |
| `ip_creation`, `ip_update` | `varchar(45)` nullable |

La migración agrega `UNIQUE(role_id, menu_id)` e índices por `role_id`, `menu_id`, `application_id` y `active`. Habilita RLS y restringe los grants públicos; los clientes del backend con rol `service_role` tienen acceso. La validación de aplicación se realiza contra el menú elegido y la FK protege su existencia.

## 5. Endpoints modificados y contratos

Las respuestas de navegación efectiva conservan el DTO existente (`id`, `name`, `icon`, `items`; cada item conserva `id`, `name`, `route`, `icon`):

- `GET /navigation/my-menu`
- `GET /navigation/user/:userId/menu`
- `GET /navigation/role/:roleId/menu`

También se actualizó la fuente de navegación consumida por:

- `GET /users/:id/access-tree`
- `GET /users/:id/menu-tree`
- `GET /users/:id/system-tree`
- `GET /navigation/export`
- Relaciones/usuarios de catálogo para roles, recursos y menús.

La exportación de navegación refleja ahora asignaciones `roleMenus`, no `menuPermissions`. En `access-tree`, `requiredPermissions` se conserva como arreglo vacío por compatibilidad estructural; ya no controla el menú ni sustituye la autorización de endpoints.

Las siguientes rutas antiguas de escritura/consulta de `MenuPermissions` no están registradas (`404 Not Found`). La administración de navegación se realiza mediante las rutas de `RoleMenus` descritas más abajo:

- `POST /navigation/menu-permissions`
- `GET /navigation/menu-items/:id/permissions`
- `PUT /navigation/menu-items/:id/permissions`
- `PATCH /navigation/menu-permissions/:id/status`
- `POST /menus/:id/permissions`
- `PATCH /menus/:id/permissions/:permissionId/status`
- `POST /menus/:id/permissions/impact`

## 6. Endpoints nuevos

Todos están protegidos por `JwtAuthGuard` y `PermissionsGuard` del controlador de roles. Los códigos de permiso administrativos se usan para autorizar la administración del catálogo; no determinan visibilidad de los menús resultantes.

| Método y ruta | Función |
|---|---|
| `GET /roles/:id/menus` | Listar asignaciones; admite filtros de estado existentes. |
| `POST /roles/:id/menus` | Asignar o reactivar un menú. |
| `PUT /roles/:id/menus` | Reemplazo completo de los menús del rol. |
| `PATCH /roles/:id/menus/:menuId/status` | Activar/desactivar una asignación. |

Se validan UUIDs, rol/menú activos para asignación, existencia del vínculo al cambiar estado, y duplicados en el reemplazo. Cada mutación produce evento de auditoría `ROLE_MENU_*`. Ninguno reconstruye `PermissionCache`.

## 7. Archivos modificados

- `src/common/constants/audit-actions.constant.ts`
- `src/common/constants/audit-entities.constant.ts`
- `src/common/services/audit-log.service.ts`
- `src/modules/audit/audit-rbac.integration.spec.ts`
- `src/modules/catalog-insights/catalog-relations.service.ts`
- `src/modules/catalog-insights/catalog-insights.controllers.spec.ts`
- `src/modules/navigation/menus-catalog.controller.spec.ts`
- `src/modules/navigation/menus-catalog.controller.ts`
- `src/modules/navigation/navigation.controller.ts`
- `src/modules/navigation/navigation.module.ts`
- `src/modules/navigation/navigation.service.spec.ts`
- `src/modules/navigation/navigation.service.ts`
- `src/modules/roles/dto/assign-role-menu.dto.ts` (nuevo)
- `src/modules/roles/dto/update-role-menu-status.dto.ts` (nuevo)
- `src/modules/roles/dto/update-role-menus.dto.ts` (nuevo)
- `src/modules/roles/entities/role-menu.entity.ts` (nuevo)
- `src/modules/roles/roles.controller.ts`
- `src/modules/roles/roles.module.ts`
- `src/modules/roles/roles.service.spec.ts`
- `src/modules/roles/roles.service.ts`
- `src/modules/users/users.module.ts`
- `src/modules/users/users.service.spec.ts`
- `src/modules/users/users.service.ts`
- `src/modules/users/tree-snapshot.service.spec.ts`
- `supabase/migrations/20261202120000_phase_0_6_role_menus.sql` (nuevo)
- `supabase/tests/phase_0_6_role_menus_snapshot_invalidation.sql` (nuevo)
- `docs/analisis_fase0.6.md`
- `docs/FASE-0.6.md` (nuevo)

No se eliminó `menu-permission.entity.ts` ni sus DTOs históricos; la tabla tampoco se elimina. El uso operativo de las rutas anteriores quedó retirado.

## 8. Estrategia de migración

Migración: `supabase/migrations/20261202120000_phase_0_6_role_menus.sql`.

En una transacción:

1. Crea `role_menus`, constraints, índices, RLS/grants.
2. Usa `created_at NOT NULL DEFAULT now()` y `updated_at NOT NULL DEFAULT now()`; un trigger `BEFORE UPDATE` asigna `pg_catalog.now()` a `updated_at` para cada actualización.
3. Amplía `security.bump_permission_tree_user_revision()` para procesar `role_menus`, con `OLD.role_id` en DELETE, `NEW.role_id` en INSERT y ambos IDs en UPDATE.
4. Registra triggers globales DML, global TRUNCATE y por usuario DML en `role_menus`. El trigger TRUNCATE separado evita duplicar el incremento global.
5. Define las funciones de invalidación como `SECURITY DEFINER` con `search_path` vacío y revoca ejecución directa a roles API. Las tablas `security.permission_tree_*` no otorgan acceso directo a `service_role`; la función privada permite que los triggers actualicen revisiones sin ampliar esos grants.
6. Hace backfill idempotente desde las asignaciones activas de `menu_permissions` que encuentran `RolePermissions` activos con permiso y aplicación compatibles y cuyos menú/items están activos. `ON CONFLICT DO NOTHING` conserva una asignación existente, incluso si fue desactivada deliberadamente.
7. Guarda los IDs de las filas `menu_permissions` activas en `security.phase_0_6_menu_permissions_backup`.
8. Cambia `active` a `false` en todas las filas `menu_permissions` activas.

Los registros no emparejados o con aplicaciones inconsistentes no se traducen. Antes de desplegar se debe revisar el resultado y comparar los menús efectivos por usuario, especialmente para usuarios con varios roles. La migración debe desplegarse coordinada con el backend nuevo: aplicar sólo el SQL antes del código nuevo desactivaría el cálculo antiguo.

La migración FASE 0.6 aún no se había aplicado cuando se detectó el defecto; por eso se corrigió en el mismo archivo en lugar de modificar la migración histórica 0.5 o agregar otra migración correctiva. El CLI de Supabase no está instalado. No se ejecutó `apply_migration` ni SQL remoto.

## 9. Estrategia de rollback

1. Restaurar el backend anterior antes de reactivar `MenuPermissions`.
2. Ejecutar el bloque rollback comentado en la migración para reactivar sólo IDs almacenados en `security.phase_0_6_menu_permissions_backup`; no reactivar filas que estaban inactivas antes del despliegue.
3. Conservar `role_menus`, la tabla de respaldo y los triggers mientras se verifica la vuelta atrás. No eliminar datos ni auditoría.
4. La función de revisión conserva la rama extendida para `role_menus`; es compatible con los triggers previos. La retirada de estos objetos, si se decide, requiere una migración posterior.

## 10. Impacto en cache

- `RoleMenus` no cambia permisos efectivos.
- `RolesService` no llama a `PermissionCacheService` en asignación individual, reemplazo ni cambio de estado de `RoleMenus`.
- `security.permission_cache` y el flujo de autorización no se reconstruyen por una modificación exclusivamente de navegación.
- Cambios a `RolePermissions` y los flujos actuales de autorización permanecen intactos.

## 11. Impacto en snapshots

`NavigationService` genera los menús del usuario usando roles activos, asignaciones `role_menus` activas, menús activos e items activos con aplicación consistente.

La migración configura:

- Revisión global ante `INSERT`, `UPDATE` y `DELETE` de `role_menus`, mediante `permission_tree_cache_revision`.
- Revisión global ante `TRUNCATE` de `role_menus`, mediante `permission_tree_cache_revision_truncate`.
- Revisión de usuarios asociados a los roles afectados ante `INSERT`, `UPDATE` y `DELETE`, mediante `permission_tree_cache_user_revision`.

La función de revisión por usuario resuelve las asignaciones de `NEW.role_id` para INSERT, `OLD.role_id` para DELETE y ambos para UPDATE. Cambios globales invalidan todos los snapshots; el contador individual además permite invalidar el árbol únicamente de usuarios relacionados al rol. Cambios en roles, menús e items conservan los triggers de FASE 0.5. `TreeSnapshotService` compara ambas revisiones antes de reutilizar el payload. Los triggers no se han ejecutado contra una instancia real.

### FASE 0.6.7.1 — Ajuste de invalidación de snapshots para RoleMenus

**Problema identificado.** FASE 0.5 invalidaba por cambios de `menus`, `menu_items` y `menu_permissions`, pero no conocía la nueva relación `role_menus`. La primera migración 0.6 añadió parcialmente el origen nuevo, pero combinó TRUNCATE con el trigger global DML y no incluyó una prueba de integración que verificara ambos contadores, la invalidez del snapshot y la preservación de `permission_cache`.

**Arquitectura anterior.** `TreeSnapshotService` considera vigente una fila de `security.permission_tree_snapshots` solo cuando coinciden `global_revision` y `user_revision`. La función por usuario cubría roles, permisos y módulos; la función global tenía trigger histórico en `menu_permissions`. `RoleMenus` no era una fuente de invalidación garantizada en todos los despliegues.

**Impacto potencial.** Una asignación, desactivación o eliminación podía dejar menús antiguos en `access-tree`, `menu-tree` y `system-tree`. Las simulaciones por usuario/rol consultan el estado actual y no mantienen un snapshot propio, por lo que no necesitaban invalidación adicional. No se detectó ningún servicio de cache de navegación separado.

**Arquitectura corregida y flujo:**

```text
User -> UserRoles -> RoleMenus -> Menus -> MenuItems
                         |
                         +-> snapshot global y revisiones por usuario

RolePermissions -> PermissionCache -> autorización / PermissionGuard
```

Los cambios DML sobre `role_menus` incrementan la revisión global y las revisiones de los usuarios vinculados al rol anterior/nuevo. TRUNCATE usa un trigger global separado y, por tanto, invalida todos los snapshots. Se conserva el trigger histórico de `menu_permissions`; no se borra esa tabla ni sus eventos.

Las funciones trigger de invalidación son privadas en el esquema `security`, `SECURITY DEFINER`, con `search_path` vacío y ejecución directa revocada a roles API. Esto permite la actualización de las tablas de revisión, cuyos grants siguen revocados, sin exponer acceso directo a esos contadores. La función de timestamp solo modifica `NEW.updated_at` y no requiere privilegios elevados.

La tabla inicializa ambas marcas de tiempo con `now()`. El trigger `security.set_role_menus_updated_at()` fuerza `updated_at = pg_catalog.now()` en cada UPDATE, incluso cuando una actualización SQL no pasa por `AuditEntityService`.

**Separación de cache.** La ruta de mutación de `RoleMenus` en `RolesService` solo persiste la relación y auditoría; no invoca `PermissionCacheService`. Los triggers nuevos actualizan exclusivamente tablas de revisión; no leen ni escriben `security.permission_cache`. No se modifican `RolePermissions`, `PermissionGuard` ni los métodos de reconstrucción de `PermissionCacheService`. Los tests de servicio verifican que asignar, reemplazar o desactivar `RoleMenus` no solicite un rebuild.

## 12. Impacto en auditoría

- Nuevos eventos: `ROLE_MENU_ASSIGNED`, `ROLE_MENU_DEACTIVATED`, `ROLE_MENU_REACTIVATED`; la normalización mantiene dichos nombres específicos.
- Entidad nueva: `ROLE_MENU`.
- Los valores históricos `MENU_PERMISSION` y sus normalizaciones permanecen para poder leer auditoría previa.
- La migración preserva registros de `menu_permissions`; no borra el historial ni inserta una actualización histórica por fila.

## 13. Batería de pruebas ejecutadas

Ejecución completa:

```text
npm test -- --runInBand

Test Suites: 16 passed, 16 total
Tests:       78 passed, 78 total
```

La cobertura unitaria ejecutada incluye:

- Menú asignado al rol y múltiples roles por usuario.
- Rol sin `RoleMenus`; menú inactivo; item activo y filtrado por estado.
- El cálculo no consulta `permission_cache` ni depende de `MenuPermissions`.
- La asignación/reemplazo no reconstruye `PermissionCache`.
- Las rutas administrativas anteriores ya no están registradas; las rutas de catálogo retiradas responden `404`.
- Auditoría específica de asignaciones, desactivaciones y reactivaciones `ROLE_MENU`.
- Árboles de usuarios y consultas de relaciones compilan con la separación aplicada.
- `TreeSnapshotService` reconstruye cuando cambia la revisión individual del usuario.

Se agregó `supabase/tests/phase_0_6_role_menus_snapshot_invalidation.sql`, una prueba de integración transaccional que verifica INSERT/UPDATE/DELETE/TRUNCATE, revisiones, stale snapshots y que `permission_cache` no cambie; también prueba que `RolePermissions` siga incrementando la revisión de usuario. Debe ejecutarse después de la migración en una base de pruebas aislada, porque incluye `TRUNCATE` dentro de una transacción que revierte todos los cambios. No se ejecutó aquí al no haber una instancia Postgres/Supabase local ni CLI disponible.

La prueba unitaria de navegación verifica que solo se consulten relaciones `RoleMenus` activas y que los menús/items inactivos no se expongan. La validación de integración restante incluye la ejecución del SQL transaccional en staging.

## 14. Evidencia de validación

- `npm run build`: **correcto**.
- Suite completa: **16 suites, 78 tests correctos**.
- Prueba SQL de invalidación: **añadida; pendiente de ejecución en una base aislada**.
- `git diff --check`: **sin errores de whitespace**.
- No se ejecutó la migración ni se cambiaron datos remotos.
- CLI de Supabase: no disponible (`supabase` no reconocido).

## 15. Endpoints afectados (catálogo)

**Navegación principal, misma respuesta:**

- `GET /navigation/my-menu`
- `GET /navigation/user/:userId/menu`
- `GET /navigation/role/:roleId/menu`

**Administración antigua, eliminada (`404 Not Found`):**

- `POST /navigation/menu-permissions`
- `GET /navigation/menu-items/:id/permissions`
- `PUT /navigation/menu-items/:id/permissions`
- `PATCH /navigation/menu-permissions/:id/status`
- `POST /menus/:id/permissions`
- `PATCH /menus/:id/permissions/:permissionId/status`
- `POST /menus/:id/permissions/impact`

**Administración nueva:**

- `GET /roles/:id/menus`
- `POST /roles/:id/menus`
- `PUT /roles/:id/menus`
- `PATCH /roles/:id/menus/:menuId/status`

**Catálogos y árboles actualizados:**

- `GET /menus/:id/relations`
- `GET /menus/:id/users`
- `GET /menus/:id/diagram`
- Relaciones de roles, recursos y permisos asociadas a menús.
- `GET /users/:id/access-tree`
- `GET /users/:id/menu-tree`
- `GET /users/:id/system-tree`
- `GET /navigation/export`

## 16. Riesgos remanentes

1. **Migración pendiente:** backfill, DDL, RLS, triggers, desactivación y rollback requieren validación contra una base de prueba antes del despliegue.
2. **Paridad de datos:** filas de `MenuPermissions` con aplicación inconsistente o sin un `RolePermission` equivalente quedan fuera del backfill. Medir y aprobar diferencias antes de pasar tráfico.
3. **Consumidores externos:** las rutas administrativas antiguas ya no están registradas y responden `404`; la navegación se administra mediante `/roles/:id/menus`.
4. **`requiredPermissions`:** `access-tree` conserva el campo vacío por compatibilidad estructural. Un consumidor que espere valores no vacíos debe actualizarse; esa propiedad no debe interpretarse como autorización.
5. **No se eliminó el modelo legado:** tabla, entidad y DTOs de `MenuPermissions` se conservan deliberadamente para historia/rollback. La retirada física queda fuera de esta fase.

