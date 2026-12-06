# Impacto técnico: `application_id` obligatorio en Role

- **Estado:** análisis previo a la implementación
- **Fecha:** 2026-12-05
- **Alcance:** asignar cada rol a una aplicación y evitar relaciones RBAC entre aplicaciones distintas.

## Resumen ejecutivo

`Role` no tiene actualmente `application_id`. Los módulos, recursos y menús sí son propietarios de una aplicación; `role_modules`, `role_permissions` y `role_menus` almacenan también `application_id`. El servicio de roles valida actualmente que algunos recursos concuerden con la aplicación enviada por el cliente, pero no puede validar que esa aplicación sea la del rol. El cambio afecta al contrato de creación, consultas, unicidad, enlaces RBAC, migración de datos y a los consumidores que tratan `internal_name` como global.

No se encontró un repositorio de roles dedicado, mapper de Role, DTO de respuesta/listado de roles ni seed de roles versionado en `src`. Los endpoints retornan las entidades TypeORM. Tampoco se encontraron relaciones TypeORM `@ManyToOne`/`@OneToMany` en las entidades existentes; se recomienda la relación unidireccional `Role -> Application`, sin navegación inversa nueva.

## Inventario previo

| Área | Archivos / componentes | Impacto previsto |
|---|---|---|
| Entidades | `src/modules/roles/entities/role.entity.ts`, `src/modules/applications/entities/application.entity.ts` | Añadir UUID obligatorio y relación Role → Application. No añadir inversa porque el proyecto no usa actualmente relaciones decoradas. |
| DTOs y validación | `src/modules/roles/dto/create-role.dto.ts`, `src/modules/roles/dto/update-role.dto.ts`, `src/common/dto/catalog-filter.dto.ts` | `applicationId` obligatorio al crear; UUID; DTO de consulta de roles con `applicationId`, `active` y `search`. A la fecha no existen `RoleResponseDto` ni `RoleListDto`. |
| Repositorios | `TypeOrmModule.forFeature(...)` en `src/modules/roles/roles.module.ts`; `Repository<Role>` inyectado en servicios consumidores | Registrar `Application` en el módulo de Roles y validar existencia/estado mediante su repositorio. No hay repositorio SQL personalizado para Role. |
| Servicio/API | `src/modules/roles/roles.service.ts`, `src/modules/roles/roles.controller.ts`, `src/modules/applications/applications.service.ts`, `src/modules/applications/applications.module.ts`, `src/modules/users/users.service.ts`, `src/modules/users/users.controller.ts` | Validar aplicación, unicidad por aplicación, filtros, no mover roles entre aplicaciones por actualización ordinaria y comprobar coherencia antes de asignar/activar módulos, permisos y menús. Exponer PUT y conservar PATCH. Impedir desactivar aplicaciones con roles activos y filtrar asignaciones de usuario por aplicación. |
| Enlaces RBAC | `src/modules/modules/entities/role-module.entity.ts`, `src/modules/roles/entities/role-permission.entity.ts`, `src/modules/roles/entities/role-menu.entity.ts` y sus operaciones en `RolesService` | Rechazar asignaciones de otra aplicación y preservar `application_id` coherente al reactivar o reemplazar asociaciones. |
| Consumidores de Role | `src/modules/users/users.service.ts`, `src/modules/permissions/permissions.service.ts`, `src/modules/permissions/permission-cache.service.ts`, `src/modules/navigation/navigation.service.ts`, `src/modules/auth/auth.service.ts`, `src/modules/auth/strategies/jwt.strategy.ts`, guards/decorators, monitoreo y catálogo de relaciones | Revisar asignación de usuarios, construcción de permisos/menús/caché, nombres de roles y SQL de métricas. Los nombres de rol duplicados entre aplicaciones dejan de ser globalmente únicos. |
| SQL y migraciones | `supabase/migrations/20261201035236_phase_0_5_tree_snapshots.sql`, `supabase/migrations/20261202120000_phase_0_6_role_menus.sql`, `supabase/migrations/20261203002129_monitoring_phase_0_8.sql`, migraciones y scripts SQL auxiliares bajo `docs/database/migrations/` y `supabase/tests/` | Añadir migración posterior, revisar consultas/inserciones que dependan de `roles` y cubrir invariantes de aplicación. No se encontró una migración base de creación de `roles` en el repositorio. |
| Seeds y fixtures | `src/database/seeds/`, `test/`, `src/modules/*/*.spec.ts`, `supabase/tests/role_application_scope.sql` | No se localizaron seeds versionados con inserciones de roles. Revisar fixtures de pruebas y escenarios de usuarios/roles; actualizar cualquier creación de Role para pasar una aplicación. |
| Swagger/OpenAPI | Decoradores de `src/modules/roles/roles.controller.ts` y documentación general Swagger | Documentar filtros, campos de respuesta y PUT/PATCH. |
| Pruebas | `src/modules/roles/roles.service.spec.ts`, `src/modules/roles/dto/create-role.dto.spec.ts`, `src/modules/applications/applications.service.spec.ts`, pruebas de users, catalog-insights, navigation, permissions, audit y `supabase/tests/role_application_scope.sql` | Cubrir aplicación requerida/existente/activa, aislamiento entre aplicaciones, unicidad por aplicación, nombres homónimos y protección contra DELETE físico. |
| Diagramas y documentación | `docs/adr/ADR-002-Modelo-Jerarquico-RBAC-Multi-Application.md`, documentación RBAC y auditorías existentes | Añadir ER, flujo de creación/autorización y matriz de dependencias; conservar la política global de soft delete de ADR-001. |

### Hallazgos sobre el SQL propuesto

1. `MIN(application_id)` no es una estrategia segura para migrar un UUID: no todos los entornos PostgreSQL ofrecen un agregado `min(uuid)`, y escoger arbitrariamente una aplicación ocultaría roles relacionados con más de una aplicación.
2. Derivar la aplicación solo desde `role_modules` no cubre roles sin módulos, y omite evidencia de `role_permissions` y `role_menus`. Los roles sin asociaciones no tienen una aplicación inferible automáticamente.
3. Antes de convertir a `NOT NULL` se debe validar consistencia entre todas las asociaciones activas e inactivas relevantes. Si el mismo rol aparece asociado a varias aplicaciones, la migración debe detenerse y exigir una decisión explícita de datos.
4. Los triggers para copiar `application_id` a las tablas puente son útiles como defensa ante SQL directo, pero la propuesta no define qué pasa con filas antiguas inconsistentes, escrituras concurrentes, ni con constraints únicos compuestos. Preferir claves foráneas compuestas donde el esquema permita garantizar la igualdad de aplicación y conservar validación de servicio para errores legibles.
5. El trigger que impide desactivar una aplicación mientras tenga roles activos es una regla de ciclo de vida adicional; se incluye porque la propuesta de migración lo solicita y evita dejar roles activos bajo una aplicación inactiva. La capa de servicio también lo valida para producir un error API legible.
6. El trigger que impide DELETE físico puede entrar en conflicto con procedimientos administrativos y cascadas existentes. Debe alinearse con ADR-001 y probarse en la base objetivo; la aplicación debe exponer desactivación lógica, no `DELETE`.
7. El nombre `uq_roles_internal_application` debe ser verificado con los índices existentes antes de crear índices únicos. También hay que decidir normalización/collation (la propuesta usa `UPPER`) y manejar duplicados ya existentes por aplicación antes del índice. La migración remueve únicamente unicidad global de una columna `internal_name`/`external_name` y después agrega los índices compuestos.

## Riesgos

| Riesgo | Nivel | Mitigación propuesta |
|---|---|---|
| Asignación incorrecta de aplicación a roles existentes | Alto | Preflight que consolide aplicaciones inferidas desde las tres tablas puente; detenerse ante conflicto o falta de asociación y requerir tabla de mapeo manual revisada. |
| Ruptura de clientes que crean roles sin `applicationId` | Alto | Cambio de API explícito; documentar `applicationId` obligatorio y desplegar cliente compatible antes de activar la restricción de base de datos. |
| Colisión/ambigüedad por `internal_name` repetido entre aplicaciones | Alto | Acotar búsquedas, caché y autorización a la aplicación. Mantener nombres globales únicos temporalmente o auditar decoradores/consumidores antes de habilitar homónimos. |
| Asociaciones RBAC inconsistentes anteriores | Alto | Migración con validación y constraints; no confiar en corrección silenciosa con triggers. |
| Índices únicos fallan por duplicados actuales | Medio/alto | Consulta previa de duplicados normalizados; resolver datos antes de crear los índices. |
| Cachés/JWT conservan permisos asociados al rol | Medio/alto | Invalidador/reconstrucción de caché al cambiar el estado del rol y confirmar que las consultas RBAC respeten la aplicación del rol. |
| Desactivación de aplicación o borrado físico cambia de comportamiento | Medio | Desactivar primero los roles; mantener la protección de borrado físico alineada con ADR-001 y la ruta de estado lógico existente. |

## Estrategia de migración

1. **Preflight de datos:** inventariar columnas, constraints, índices y filas; verificar UUIDs de aplicación y estado de las aplicaciones.
2. **Asignación auditable:** consolidar por rol los `application_id` de `role_modules`, `role_permissions` y `role_menus`; continuar solo si existe exactamente una aplicación por rol. Roles sin evidencia o con más de una aplicación requieren una tabla de mapeo aprobada.
3. **Revisión de duplicados:** detectar duplicados por `(application_id, UPPER(internal_name))` y `(application_id, UPPER(external_name))`; resolver explícitamente antes de agregar índices únicos.
4. **Aplicación de esquema:** añadir columna nullable, completar datos, abortar si quedan valores nulos/inconsistentes, agregar FK e índices, y finalmente establecer `NOT NULL`.
5. **Integridad de enlaces:** validar filas puente y agregar consistencia referencial protegida por constraints donde sea posible; conservar validaciones del servicio.
6. **Despliegue de aplicación:** desplegar API compatible con `applicationId`, filtros y validaciones; después habilitar la migración en el entorno objetivo.
7. **Verificación:** ejecutar consultas de invariantes y pruebas SQL/API, reconstruir cachés RBAC y revisar métricas/autorización por aplicación.

La migración debe ejecutarse en transacción si el tamaño/operación lo permite. Dado que no se encontró la migración base ni se inspeccionó una base conectada, los nombres y tipos reales de constraints deben validarse en el entorno destino antes de producción.

## Compatibilidad hacia atrás

- `POST /roles` sin `applicationId` deja de ser válido; no hay valor por defecto seguro.
- `PATCH /roles/:id` se conserva y se agrega `PUT /roles/:id`; `applicationId` no debe poder cambiarse mediante actualización ordinaria para evitar mover un rol y sus asignaciones de aplicación.
- `GET /roles` conserva el comportamiento actual de activos por defecto y acepta los filtros nuevos.
- La respuesta agrega `applicationId`; los clientes que ignoran campos adicionales conservan compatibilidad.
- Los consumidores de nombre de rol deben adoptar una clave compuesta por aplicación antes de aceptar homónimos entre aplicaciones.

## Riesgos de datos y rollback

El principal riesgo es la propiedad ambigua de roles existentes. No se asignará una aplicación predeterminada ni se elegirá una mediante `MIN`. Un rol sin relaciones o con relaciones de varias aplicaciones debe quedar en un informe de remediación y bloquear la etapa que impone `NOT NULL`.

El rollback de código es posible antes de habilitar la migración. Tras migrar, volver a una versión antigua de la API es temporalmente viable si tolera columnas adicionales, pero reintroducir la creación sin aplicación violaría la nueva integridad. El rollback de base requiere respaldo verificado, restaurar la versión anterior de aplicación y retirar constraints/triggers/índices añadidos; conservar `application_id` mientras se valida el rollback evita pérdida inmediata de datos. No ejecutar `DROP COLUMN` como rollback automático.

## Matriz inicial de dependencias

| Dependencia | Motivo | Validación de cierre |
|---|---|---|
| Application → Role | Propiedad obligatoria y activa | FK, DTO, guard de aplicación y prueba de aplicación inválida/inactiva |
| Role → Module / Resource / Menu | Aislamiento RBAC | Servicio y base rechazan aplicación distinta |
| UserRole → Role | Asignación solo a roles activos | Pruebas de asignación y consumo de roles |
| Role → PermissionTree / caché / JWT | Evitar permisos cruzados u obsoletos | Pruebas de reconstrucción, autorización y caché |
| Role → listado/consulta/API | Flujo Aplicación → Roles de la aplicación | Filtro UUID, `active`, `search` y Swagger |
| Role → datos/documentación | Soporte operativo | Migración, pruebas SQL, diagramas y documentación actualizados |

## Entregables de cierre previstos

- Implementación de entidad, DTO, servicio, controlador, documentación API y pruebas.
- Migración versionada con preflight seguro y script SQL revisable.
- Diagrama ER/RBAC y flujos de creación/autorización.
- Resultado de compilación y pruebas focalizadas; cualquier validación no ejecutable por falta de base conectada quedará identificada explícitamente.

## Decisiones adoptadas durante la implementación

- El inventario de `docs/database/Supabase Snippet Base Completa.csv` confirma que `roles` no tiene `application_id`; `role_modules.application_id` es nullable, mientras que `role_permissions.application_id` es obligatorio. La migración completa el primero y conserva/refuerza `NOT NULL` en los tres enlaces.
- La inferencia toma la aplicación propietaria del módulo, recurso o menú asociado; rechaza relaciones con aplicaciones incompatibles y permite una asignación manual explícita solo para roles sin asociaciones.
- Se adopta el guard de desactivación de aplicaciones incluido en el SQL propuesto: solo se permite desactivar una aplicación después de desactivar sus roles.
- Se añadió búsqueda por aplicación a `GET /roles`, se conserva el array de respuesta existente y `applicationId` no se puede modificar a través de PUT/PATCH.
- El cache de permisos ahora exige que el rol esté activo y que `role.application_id` coincida con `role_permissions.application_id`. `RolesGuard` compara nombres globales y no se encontraron usos `@Roles(...)` en rutas; la autorización efectiva de endpoints existentes usa `PermissionsGuard` y permisos agrupados por aplicación. Se conserva el formato de roles del JWT para no romper consumidores, y se documenta como área que no debe usarse para autorización multiaplicación nueva.
