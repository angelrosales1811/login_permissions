# FASE 0.8 — Plan de implementación

## 1. Objetivo y alcance

Implementar APIs REST de monitoreo operativo RBAC, sin frontend y sin modificar las reglas de navegación o autorización existentes. Las rutas de Monitoring serán de lectura; la única escritura prevista es una migración aditiva para registrar el permiso de lectura y su asignación a roles autorizados.

La implementación deberá responder consultas sobre:

- Conteos del catálogo y sesiones activas.
- Usuarios activos, más activos y sin actividad reciente.
- Catálogos por aplicación y elementos sin relaciones efectivas.
- Rutas/categorías con mayor actividad observada y catálogos creados recientemente.
- Aplicaciones con más actividad API. Este indicador se añade porque aparece en el objetivo funcional, aunque no tiene endpoint explícito en la lista inicial.

No se construirá interfaz visual ni se aplicarán migraciones al proyecto Supabase remoto durante esta tarea.

## 2. Estado actual y hallazgos

- La API está organizada en módulos NestJS y usa TypeORM; `synchronize` está desactivado.
- No existe `MonitoringModule` ni dashboard visual. `HomeController` solo presenta enlaces a la API y Swagger.
- Ya existen métricas parciales:
  - `GET /audit/rbac-metrics`: seis contadores históricos de eventos en `security.audit_log`; sin filtro temporal.
  - `GET /permissions/cache-health`: cuenta perfiles activos y usuarios con filas activas en `security.permission_cache`; no compara la caché con permisos efectivos.
  - `GET /sessions/stats`: cuenta sesiones totales y activas de `public.user_sessions`.
- `CatalogRelationsService` ofrece relaciones por entidad, pero no es un servicio de métricas globales; algunos métodos recuperan listas completas y no deben usarse como agregador.
- Los árboles de usuario y snapshots pertenecen a `TreeSnapshotService`; las rutas de Monitoring no deben invocarlos ni escribir en snapshots.
- `JwtAuthGuard` establece el usuario autenticado en `RequestContextService`, y `UserAccessLogService` lo utiliza para asociar accesos a usuarios.
- `AccessAuditInterceptor` aún clasifica `/monitoring` como `UNKNOWN`. Además, intenta resolver la aplicación con el código `IAM`, mientras que el catálogo consultado contiene el código `app_aim`; los nuevos accesos quedarían sin `application_id` hasta corregir esta diferencia.
- La observabilidad de aplicaciones basada en `security.user_access_log` medirá tráfico de esta API. No demuestra el uso de páginas o servicios externos de cada aplicación cliente.
- Las tablas RBAC usan `active` como soft-delete y varias relaciones tienen claves foráneas/índices. Los checks deben considerar las relaciones activas y los extremos activos.
- La base consultada contiene dos roles activos: `role_iam_admin` y `role_portfolio_e_guest`. La asignación de Monitoring se dirigirá únicamente a `role_iam_admin`, identificado por nombre interno y no por UUID fijo.
- El historial remoto de migraciones consultado muestra FASE 0.5, mientras el esquema ya contiene objetos de FASE 0.6. La migración de Monitoring será aditiva y no se aplicará remotamente; se debe reconciliar el historial antes de desplegarla.
- No se encontró `supabase/config.toml`; se ejecutó Supabase CLI `3.5.0` mediante `npx` y `supabase migration new` generó el archivo local correctamente. No se inicializó ni modificó la configuración de Supabase.

## 3. Dependencias que se reutilizarán

- `AuditModule`: eventos RBAC y servicio de auditoría.
- `PermissionsModule`: `PermissionCacheService`; para Monitoring solo se reutilizará la operación de lectura de salud, nunca métodos de reconstrucción.
- `SessionsModule`: `SessionsService` y entidad `UserSession`.
- `UsersModule`: `UserProfile` y relaciones de usuario; no se invocarán árboles ni snapshots.
- `CatalogInsightsModule`: solo como referencia de consultas y convenciones; no se reutilizarán sus respuestas con datos personales como un agregado global.
- `CommonModule`: contexto de petición, guards de permisos y auditoría de accesos.

Las dependencias se conectarán mediante módulos/proveedores NestJS, no mediante llamadas HTTP internas.

## 4. Hallazgo bloqueante de autorización

La base ya contiene `iam_read_only` con código `444`. Además, `PermissionsService.create()` impone unicidad global de `permission_code` en la capa de servicio. Crear otra fila `permission_monitoring_read` con código `444` —como solicita la especificación— entraría en conflicto con esa regla y podría dejar el catálogo inconsistente.

**Decisión aprobada:** crear `module_monitoring` y `resource_monitoring`, reutilizar la entidad de permiso activa `444` existente y asignarla al recurso Monitoring únicamente para `role_iam_admin`. Así el guard sigue validando el código `444` y no se modifica la autorización global. No se insertará una segunda fila con código `444`.

## 5. Endpoints propuestos

Todas las rutas estarán bajo `JwtAuthGuard`, `PermissionsGuard` y `Permissions('app_aim', 'resource_monitoring', '444')`.

| Endpoint                                                 | Datos principales                                                                                                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /monitoring/dashboard`                              | Conteos total/activo/inactivo de aplicaciones, roles, usuarios, módulos, recursos, permisos, menús, items, `role_menus`, `user_roles` y sesiones activas. |
| `GET /monitoring/users/active?days=30`                   | Usuarios activos con sesión o acceso API dentro del intervalo, sesiones del periodo y última actividad.                                                   |
| `GET /monitoring/users/top?days=30&page=1&limit=10`      | Usuarios activos ordenados por sesiones iniciadas en el periodo; última actividad combinada con accesos API.                                              |
| `GET /monitoring/users/inactive?days=30&page=1&limit=25` | Perfiles activos sin actividad durante el intervalo; `lastAccess` nulo cuando no existe historial.                                                        |
| `GET /monitoring/catalogs/by-application`                | Conteos por aplicación, evitando multiplicar roles/usuarios mediante conjuntos o CTEs distintos.                                                          |
| `GET /monitoring/catalogs/orphans`                       | Resumen y detalles de roles, módulos, menús, recursos y usuarios sin relaciones activas efectivas; sin emails.                                            |
| `GET /monitoring/catalogs/top-used?days=30&limit=10`     | Categoría y ruta API normalizada, hits y último acceso. Mide endpoints/categorías, no lecturas de filas individuales.                                     |
| `GET /monitoring/applications/top-used?days=30&limit=10` | Aplicaciones con más accesos API registrados.                                                                                                             |
| `GET /monitoring/catalogs/recent?days=30`                | Aplicaciones, roles, módulos, recursos, permisos, menús e items recientes; incluirá estado activo y omitirá fechas `created_at` nulas.                    |

`days` tendrá un valor por defecto de 30 y un máximo acotado para proteger consultas históricas; `limit` y `page` tendrán validación y límites superiores. El máximo exacto quedará centralizado en los DTOs y documentado en Swagger.

## 6. DTOs propuestos

- `MonitoringDashboardDto` y un tipo de conteo `{ total, active, inactive }`.
- `MonitoringActiveUserDto`, `MonitoringTopUserDto`, `MonitoringInactiveUserDto` y respuestas paginadas.
- `MonitoringApplicationCatalogDto` y respuesta agrupada por aplicación.
- `MonitoringOrphansSummaryDto` y `MonitoringOrphanDetailDto`; para usuarios se expondrá el ID, no email.
- `MonitoringTopUsedDto`, `MonitoringApplicationUsageDto` y `MonitoringRecentCatalogItemDto`.
- DTOs de query para `days`, `page` y `limit`, con `class-validator`/`class-transformer` y límites explícitos.

## 7. Consultas previstas

- Dashboard: agregaciones por tabla con filtros `active`; combinar en un número constante de consultas, sin una consulta por catálogo.
- Actividad de usuarios: agregar `MAX(login_at)` y conteo de sesiones por usuario; combinar con `MAX(created_at)` de `security.user_access_log`, filtrando por intervalo y perfiles activos.
- Inactividad: anti-join de perfiles activos contra la actividad agregada del periodo; el último acceso histórico se devuelve aparte.
- Catálogos por aplicación: `COUNT(DISTINCT ...)` o CTEs independientes para impedir multiplicaciones por uniones de relaciones.
- Huérfanos: `NOT EXISTS` sobre relaciones activas cuyos extremos y aplicación también estén activos/coherentes. Los usuarios sin roles se reportan como cobertura, no como referencias rotas.
- Top usados/aplicaciones: agregación temporal de `security.user_access_log`, filtrando accesos de Monitoring para que consultar el dashboard no se cuente como uso de catálogos.
- Recientes: `UNION ALL` de catálogos compatibles por nombre, fecha y estado, filtrado por `created_at` e intervalo.

Las consultas serán SELECT parametrizados por `DataSource`/TypeORM. No se modificarán `PermissionCache`, snapshots, `RoleMenus` ni `RolePermissions` desde los endpoints.

## 8. Estrategia de rendimiento

- No hacer N+1; mantener cantidad de consultas constante por endpoint.
- Utilizar ventanas temporales por defecto de 30 días y validar máximos para evitar scans históricos ilimitados.
- Mantener paginación en rutas de usuarios y límites configurables en rankings.
- No añadir índices sin medir con `EXPLAIN (ANALYZE, BUFFERS)` en un entorno representativo. Las tablas actuales son pequeñas; auditoría y sesiones crecerán y deben revisarse índices por fecha/usuario si aumenta el volumen.
- No cachear resultados inicialmente: el objetivo es observar cambios operativos con lecturas actuales y evitar invalidaciones adicionales.

## 9. Estrategia de autorización y auditoría

- Recurso dedicado `resource_monitoring` dentro de `app_aim`, ligado al módulo `module_monitoring`.
- Asignar permiso de lectura `444` solo a `role_iam_admin`; no asignarlo a `role_portfolio_e_guest`.
- La especificación solicita crear una nueva entidad de permiso `MONITORING_READ / 444`, pero el catálogo ya tiene `444` y el servicio exige código único. Se aprobó reutilizar el permiso global actual.
- Agregar categoría `MONITORING` al interceptor y resolver `application_id` con el código real `app_aim`. No reasignar ni reescribir logs históricos.
- Los endpoints mostrarán emails únicamente en las rutas de usuarios protegidas por el permiso de Monitoring; los detalles de huérfanos no contendrán emails.

## 10. Estrategia de pruebas

- Unit tests por servicio para conteos, agrupaciones, fechas, ausencia de relaciones, consultas vacías y datos `created_at` nulos.
- Tests de controlador para los nueve endpoints, Swagger metadata y transformación/validación de queries.
- Tests de autorización: sin JWT → `401`; sin `444` para `resource_monitoring` → `403`; rol autorizado → respuesta correcta.
- Pruebas SQL de integración contra una base aislada para CTEs, soft-delete, conteos por aplicación y eventos de acceso.
- Verificar que la actividad generada por `/monitoring` no infla `top-used` ni el ranking de usuarios.
- Verificar que los servicios de Monitoring no llamen operaciones de reconstrucción del Permission Cache ni escrituras de snapshots.
- Ejecutar build, pruebas dirigidas, suite disponible y lint sin `--fix` automático.

## 11. Estimación

| Etapa                                                                              |  Estimación |
| ---------------------------------------------------------------------------------- | ----------: |
| Módulo, DTOs y dashboard agregado                                                  |       5–7 h |
| Usuarios activos/top/inactivos y paginación                                        |       6–9 h |
| Catálogos por aplicación, huérfanos, top-used, aplicaciones más usadas y recientes |      9–13 h |
| Migración/permiso, interceptor y cobertura de autorización                         |       3–5 h |
| Pruebas, Swagger y documentación final                                             |       5–8 h |
| **Total estimado**                                                                 | **28–42 h** |

## 12. Secuencia de trabajo y validación de migraciones

1. Reutilizar el permiso global 444 ya aprobado, sin duplicar códigos.
2. Generar este documento antes de modificar código.
3. Generar la migración local con Supabase CLI y completarla como migración aditiva idempotente para módulo, recurso, relación módulo-recurso y asignación a roles autorizados, usando nombres internos y no UUIDs fijos.
4. Implementar servicios y DTOs de Monitoring y registrar `MonitoringModule` en `AppModule`.
5. Corregir la categoría y código de aplicación en auditoría de accesos sin alterar logs históricos.
6. Agregar Swagger y pruebas por endpoint.
7. Crear `docs/FASE-0.8.md` con consultas SQL de validación, lista de archivos, resultados y riesgos.
8. Ejecutar validaciones locales. No aplicar la migración a Supabase remoto. Antes de desplegar, reconciliar la deriva de historial observada en FASE 0.6.

## 13. Riesgos conocidos

- Historial remoto de migraciones y esquema desplegado potencialmente divergentes.
- Conflicto entre la entidad de permiso `MONITORING_READ` solicitada y la regla vigente de código global único `444`.
- Los registros históricos de acceso pueden no tener `application_id` por el código `IAM` que no coincide con `app_aim`; no se backfillearán sin una decisión explícita.
- “Uso de aplicación” reflejará actividad registrada por esta API, no telemetría de las aplicaciones frontend.
- “Entidad más utilizada” reflejará rutas/categorías de API, pues la auditoría actual no registra lecturas individuales de filas de catálogo.
- Los usuarios sin actividad pueden no tener `created_at`; en ese caso `daysWithoutActivity` no se podrá calcular con precisión y deberá devolverse nulo.
- No existe `supabase/config.toml`; la migración local se generó con CLI efímero y no se inicializó ni desplegó el proyecto.
