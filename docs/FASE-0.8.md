# FASE 0.8 — Observabilidad y salud RBAC

## Resumen ejecutivo

Se incorporó un módulo de lectura administrativa para consultar conteos RBAC,
actividad observada en la API, cobertura de relaciones y catálogos recientes.
La implementación reutiliza `SessionsService` para sesiones activas y las
tablas existentes de auditoría de accesos; no duplica el dashboard de salud de
la caché de permisos ni modifica snapshots o caches.

Todas las rutas nuevas requieren JWT y el permiso `444` sobre
`app_aim/resource_monitoring`. La migración local registra el módulo y recurso
Monitoring y asigna el permiso ya existente `iam_read_only` al rol
`role_iam_admin`; no crea un segundo permiso global `444`.

La compilación, 22 pruebas dirigidas y ESLint de los archivos afectados pasan.
La consulta de métricas se ejecutó en modo de solo lectura contra el esquema
Supabase conectado. La migración se creó, pero no se aplicó a ninguna base.

## 1. Objetivo y límites

- Habilitar endpoints administrativos de observabilidad RBAC, de solo lectura.
- Consultar usuarios, catálogos, relaciones, uso de endpoints y registros
  recientes mediante agregaciones SQL parametrizadas.
- No cambiar la semántica de autorización, navegación, `PermissionCache` ni
  `TreeSnapshotService`.
- No añadir dashboard frontend, tablas nuevas ni migraciones aplicadas a remoto.
- Mantener consultas de uso basadas en `security.user_access_log` acotadas a
  actividad de esta API; no se presentan como telemetría de las aplicaciones
  cliente.

## 2. Hallazgos y componentes reutilizados

- Ya existían `GET /audit/rbac-metrics`, `GET /permissions/cache-health` y
  `GET /sessions/stats`; cubren métricas parciales y permanecen sin cambios.
- `SessionsService.getStats()` se reutiliza para el total de sesiones activas.
- `security.user_access_log` registra usuario, aplicación, categoría, endpoint,
  acción y fecha; se usa como fuente de actividad API.
- Los catálogos y asignaciones se consultan con `DataSource.query()` en
  agregaciones/CTEs; no se recuperan listas completas por entidad ni se usa
  `CatalogRelationsService` como agregador.
- Las consultas de Monitoring no llaman `PermissionCacheService`,
  `TreeSnapshotService` ni `PermissionTreeSnapshots`; por lo tanto, no
  reconstruyen la caché ni generan snapshots.
- `AccessAuditInterceptor` antes identificaba `/monitoring` como `UNKNOWN` e
  intentaba resolver la aplicación con `IAM`. Ahora categoriza la ruta como
  `MONITORING` y usa el código real `app_aim`. Los registros históricos no se
  reescriben.
- No se crea otro permiso `444`: se reutiliza el permiso global activo
  `iam_read_only` y se restringe mediante el recurso específico
  `resource_monitoring`.

## 3. Autorización

Todas las rutas se protegen mediante:

1. `JwtAuthGuard`.
2. `PermissionsGuard`.
3. `Permissions('app_aim', 'resource_monitoring', '444')`.

La migración asigna `resource_monitoring` únicamente a `role_iam_admin`. No
asigna acceso a `role_portfolio_e_guest`. La validación de autorización
confirma que un usuario con `444` en otro recurso no obtiene acceso a
Monitoring.

## 4. Endpoints

Los endpoints quedan bajo el prefijo global `/api/v1`.

| Endpoint                                                        | Resultado                                                                                                                                                                        |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/monitoring/dashboard`                              | Conteos total/activo/inactivo de aplicaciones, roles, perfiles, módulos, recursos, permisos, menús, items, `role_menus` y `user_roles`, además de sesiones activas.              |
| `GET /api/v1/monitoring/users/active?days=30&page=1&limit=25`   | Perfiles activos con sesión o acceso API exitoso durante el periodo; muestra sesiones del periodo y última actividad.                                                            |
| `GET /api/v1/monitoring/users/top?days=30&page=1&limit=10`      | Perfiles activos ordenados por sesiones iniciadas durante el periodo; incluye rango y última actividad.                                                                          |
| `GET /api/v1/monitoring/users/inactive?days=30&page=1&limit=25` | Perfiles activos sin actividad durante el periodo. Para usuarios sin historial devuelve `lastAccess: null`; si falta también `created_at`, devuelve `daysWithoutActivity: null`. |
| `GET /api/v1/monitoring/catalogs/by-application`                | Conteos de catálogos y relaciones por aplicación, incluyendo navegación basada en `role_menus`.                                                                                  |
| `GET /api/v1/monitoring/catalogs/orphans?page=1&limit=50`       | Resumen y detalles paginados de entidades sin relaciones efectivas activas; no expone emails.                                                                                    |
| `GET /api/v1/monitoring/catalogs/top-used?days=30&limit=10`     | Categorías y rutas API normalizadas con hits y fecha del último acceso.                                                                                                          |
| `GET /api/v1/monitoring/applications/top-used?days=30&limit=10` | Aplicaciones ordenadas por accesos API registrados.                                                                                                                              |
| `GET /api/v1/monitoring/catalogs/recent?days=30&limit=100`      | Catálogos creados recientemente con fecha y estado activo.                                                                                                                       |

`days` acepta 1–365; `page` debe ser al menos 1; `limit` acepta 1–100. Los
DTOs aplican defaults, transformación y validación. La `ValidationPipe` global
rechaza parámetros desconocidos.

## 5. Definiciones de indicadores y consistencia

- **Usuarios activos:** perfiles con `active IS TRUE` y actividad reciente en
  `user_sessions.login_at` o en accesos exitosos de `security.user_access_log`.
  Se excluye la propia actividad de Monitoring.
- **Usuarios más activos:** el orden es por número de sesiones iniciadas en el
  periodo; la última actividad combina sesiones y accesos API.
- **Usuarios inactivos:** perfiles activos cuya última actividad histórica es
  anterior al corte, o que no tienen actividad registrada.
- **Roles sin permisos:** roles activos sin una asignación activa y efectiva en
  `role_permissions` con recurso, permiso y aplicación activos/coherentes.
- **Módulos sin recursos:** módulos activos sin `module_resources` activo hacia
  un recurso activo de la misma aplicación.
- **Menús sin items / sin roles:** menús activos sin `menu_items` activos o sin
  un `role_menus` activo ligado a un rol y aplicación activos.
- **Recursos sin permisos:** recursos activos sin `role_permissions` efectivo.
- **Usuarios sin roles:** perfiles activos sin asignación `user_roles` activa
  hacia un rol activo. Se reportan como cobertura, no como referencia rota.
- **Conteos por aplicación:** las relaciones de roles/usuarios se deduplican
  antes de agrupar. El rol se asocia a una aplicación por sus relaciones
  efectivas en permisos, módulos o menús.
- **Top usados:** refleja rutas/categorías registradas por esta API, no
  lecturas individuales de registros ni uso de páginas en frontend. Se
  excluyen accesos con categoría o endpoint de Monitoring.
- **Menú y autorización:** se contabilizan `role_menus` para navegación y
  `role_permissions` para autorización; `menu_permissions` no es fuente de
  ninguna métrica funcional nueva.

## 6. Migración

Archivo creado: `supabase/migrations/20261203002129_monitoring_phase_0_8.sql`.

La migración es transaccional e idempotente para los nombres internos
utilizados. Valida que exista exactamente una aplicación activa `app_aim`, un
rol activo `role_iam_admin` y el permiso activo `iam_read_only` con código
`444`. Luego crea o reactiva:

- `module_monitoring`.
- `resource_monitoring`.
- La relación `module_resources`.
- La asignación `role_permissions` del rol administrador.

No contiene UUIDs fijos y falla explícitamente ante nombres duplicados,
dependencias asignadas a otro rol o conflictos de aplicación.

**Estado:** migración generada localmente, no aplicada en Supabase remoto ni en
una instancia local. Antes de desplegar, reconciliar la deriva de historial
observada entre migraciones FASE 0.5 y objetos FASE 0.6 ya presentes. Verificar
en staging los índices/constraints de conflicto, los triggers de auditoría y
el acceso efectivo del rol. El comando de CLI no se ejecutó contra remoto.

### Rollback

1. Deshabilitar primero las rutas de Monitoring.
2. Revisar el estado previo de las filas con nombres internos
   `module_monitoring` y `resource_monitoring`.
3. Desactivar la asignación `role_permissions` específica y la relación
   `module_resources` específica, según el bloque comentado en la migración.
4. No borrar automáticamente los catálogos: la migración usa upsert y puede
   haber reactivado filas que ya existían. Eliminar catálogos solo tras revisar
   dependencias y estado histórico.

El rollback no modifica el permiso global `iam_read_only`, no elimina
auditoría histórica y requiere revisión manual si esas filas existían antes.

## 7. Consultas SQL de validación posterior al despliegue

Confirmar el módulo, recurso, relación y permiso efectivo asignado:

```sql
SELECT
  application.code AS application_code,
  module.internal_name AS module_name,
  resource.internal_name AS resource_name,
  role.internal_name AS role_name,
  permission.internal_name AS permission_name,
  permission.permission_code,
  role_permission.active
FROM public.modules module
JOIN public.applications application
  ON application.id = module.application_id
JOIN public.module_resources module_resource
  ON module_resource.module_id = module.id
JOIN public.resources resource
  ON resource.id = module_resource.resource_id
JOIN public.role_permissions role_permission
  ON role_permission.resource_id = resource.id
JOIN public.roles role
  ON role.id = role_permission.role_id
JOIN public.permissions permission
  ON permission.id = role_permission.permission_id
WHERE module.internal_name = 'module_monitoring'
  AND resource.internal_name = 'resource_monitoring'
  AND role.internal_name = 'role_iam_admin';
```

Confirmar que el permiso no se asignó a otro rol:

```sql
SELECT role.internal_name, role_permission.active
FROM public.role_permissions role_permission
JOIN public.roles role ON role.id = role_permission.role_id
JOIN public.resources resource ON resource.id = role_permission.resource_id
WHERE resource.internal_name = 'resource_monitoring'
  AND role_permission.active IS TRUE;
```

Comprobar la categoría de auditoría y la cobertura de aplicación después de
realizar llamadas autenticadas:

```sql
SELECT module_name, application_id, COUNT(*) AS hits,
       MAX(created_at) AS last_access
FROM security.user_access_log
WHERE endpoint LIKE '%/monitoring/%'
GROUP BY module_name, application_id;
```

## 8. Caché, snapshots y auditoría

- Los servicios nuevos ejecutan SELECT agregados y no invocan servicios de
  invalidación, `PermissionCacheService` ni snapshots.
- Consultar Monitoring no reconstruye `security.permission_cache` ni modifica
  `RolePermissions`.
- Las llamadas a las rutas se auditan bajo `MONITORING` y la aplicación
  `app_aim`; los registros históricos con clasificación anterior permanecen
  intactos.
- Los rankings excluyen tráfico de Monitoring para evitar que las consultas
  al dashboard se conviertan en “uso” de otros catálogos.

## 9. Pruebas y evidencia

| Validación                                                                                                                                                  | Resultado                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run build`                                                                                                                                             | Correcto (`nest build`, código 0).                                                                |
| `npm test -- --runInBand src/modules/monitoring src/common/interceptors/access-audit.interceptor.spec.ts src/modules/audit/user-access-log.service.spec.ts` | 7 suites aprobadas; 22 tests aprobados.                                                           |
| ESLint de los TypeScript modificados                                                                                                                        | Correcto, sin errores ni warnings.                                                                |
| `git diff --check`                                                                                                                                          | Correcto; Git informó únicamente normalización CRLF pendiente en archivos existentes de Windows.  |
| Consulta de `information_schema.columns` para tablas y columnas usadas                                                                                      | Correcta; se encontraron las columnas requeridas, incluyendo `role_menus` y auditoría de accesos. |
| Consulta agregada del dashboard contra Supabase                                                                                                             | Correcta; devolvió los grupos de métricas esperados. Consulta de solo lectura.                    |
| Migración                                                                                                                                                   | Creada, no aplicada ni ejecutada contra una base. Requiere validación en staging.                 |

Las pruebas nuevas cubren agregaciones, paginación, consulta vacía/inactiva,
exclusión de tráfico Monitoring, rutas HTTP, validación de queries y rechazo
de usuarios sin el permiso específico. No se ejecutó la suite completa ni una
integración SQL con una base aislada.

## 10. Archivos modificados o creados

- `docs/FASE-0.8-PLAN.md`
- `docs/FASE-0.8.md`
- `supabase/migrations/20261203002129_monitoring_phase_0_8.sql`
- `src/app.module.ts`
- `src/common/interceptors/access-audit.interceptor.ts`
- `src/common/interceptors/access-audit.interceptor.spec.ts`
- `src/modules/audit/user-access-log.service.ts`
- `src/modules/audit/user-access-log.service.spec.ts`
- `src/modules/monitoring/monitoring.authorization.spec.ts`
- `src/modules/monitoring/monitoring.controller.integration.spec.ts`
- `src/modules/monitoring/monitoring.controller.ts`
- `src/modules/monitoring/monitoring.module.ts`
- `src/modules/monitoring/dto/monitoring-query.dto.ts`
- `src/modules/monitoring/dto/monitoring-response.dto.ts`
- `src/modules/monitoring/services/monitoring-catalogs.service.spec.ts`
- `src/modules/monitoring/services/monitoring-catalogs.service.ts`
- `src/modules/monitoring/services/monitoring-overview.service.spec.ts`
- `src/modules/monitoring/services/monitoring-overview.service.ts`
- `src/modules/monitoring/services/monitoring-users.service.spec.ts`
- `src/modules/monitoring/services/monitoring-users.service.ts`

## 11. Riesgos remanentes

- La deriva del historial de migraciones de FASE 0.6 debe resolverse antes de
  promover la migración a un entorno compartido.
- Las consultas SQL completas necesitan una prueba de integración en una base
  aislada y ejecución de la migración en staging.
- La actividad registrada mide esta API; no representa telemetría de
  navegación frontend ni lecturas individuales de datos.
- El historial previo de `user_access_log` puede tener `application_id` nulo o
  una clasificación antigua; no se realizó backfill.
- Los conteos de relaciones por aplicación representan relaciones efectivas,
  por lo que un rol sin relaciones no se asigna a un grupo de aplicación.
- Los endpoints de usuarios exponen email a usuarios con permiso Monitoring;
  la asignación debe mantenerse restringida a roles administrativos aprobados.
- No se midió el rendimiento con volúmenes de producción. Revisar planes e
  índices de `user_sessions` y `security.user_access_log` antes de ampliar las
  ventanas o límites máximos.
