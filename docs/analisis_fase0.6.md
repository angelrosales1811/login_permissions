# Análisis arquitectónico FASE 0.6: MenuPermissions vs. RoleMenus

**Estado:** análisis histórico preimplementación con addenda de implementación y corrección de snapshots.
**Dictamen actualizado:** **APROBADO E IMPLEMENTADO EN CÓDIGO** para adoptar `RoleMenus`; la tabla `MenuPermissions` no se elimina físicamente.
**Alcance:** la migración está versionada, pero no se ha aplicado a una base Supabase. Las secciones de plan y dictamen previos conservan el contexto histórico; la decisión vigente y el ajuste de snapshots se documentan al final.

## 1. Resumen ejecutivo

La separación propuesta es arquitectónicamente válida:

- `RolePermissions` debe continuar siendo la fuente de autorización de operaciones y recursos.
- `RoleMenus` puede convertirse en la fuente explícita de navegación visible por rol.
- Los usuarios pueden heredar ambos conjuntos mediante `UserRoles`; el repositorio no evidencia un caso actual que requiera excepciones individuales mediante `UserMenus`.

Sin embargo, **el sistema actual no implementa esa separación**. La navegación del usuario se calcula combinando permisos efectivos de `security.permission_cache`, módulos de sus roles y asociaciones activas de `public.menu_permissions`. Además, `access-tree`, las simulaciones, los endpoints administrativos, las relaciones del catálogo, la exportación y la auditoría tienen dependencias directas de `MenuPermissions`.

Por lo tanto:

1. `RoleMenus` es viable como arquitectura objetivo.
2. No es seguro borrar hoy `MenuPermissions`.
3. La migración debe preservar contratos HTTP temporalmente y decidir explícitamente qué ocurre con `requiredPermissions`.
4. Antes del backfill debe resolverse la calidad de datos y comprobarse la paridad usuario/menú. El modelo actual puede combinar un permiso aportado por un rol con un módulo aportado por otro rol; una asignación estrictamente por rol podría cambiar ese resultado.
5. Se recomienda `RoleMenus` por `menu_item_id`, porque la navegación y sus rutas se expresan al nivel de `MenuItem`, no solo del contenedor `Menu`.

## 2. Alcance y método

Se revisaron entidades, servicios, controladores, DTOs, guards, módulos, pruebas, consultas SQL del catálogo, la migración de snapshots y documentación relacionada. Las consultas a la base fueron de lectura. Se buscaron dependencias de `menu_permissions`, referencias `MenuPermission`/`MENU_PERMISSION`, tablas propuestas y referencias a endpoints de navegación.

El repositorio contiene el backend NestJS, pero no se encontraron componentes frontend (`tsx`, `jsx`, Vue o Svelte) ni un cliente frontend dentro del workspace. Por ello, este análisis puede evaluar los DTOs, Swagger y respuestas del backend, pero no certificar todos los consumidores externos.

El worktree ya contenía cambios sin confirmar en archivos de navegación, usuarios y cache, además de documentos de fases anteriores. Se trataron como estado existente del repositorio y no se revirtieron ni se atribuyen a este análisis. La evidencia describe el código presente al momento de la revisión.

## 3. Modelo actual e inventario de entidades

### 3.1 Mapa de relaciones

```text
UserProfile
  └─ UserRoles ─────────────── Role
                                 ├─ RolePermissions ── Permission
                                 └─ RoleModules ─────── Module
                                                        └─ ModuleResources ─ Resource

Menu
  └─ MenuItems ──────────────── MenuPermissions ────── Permission
       ├─ application_id                                 └─ application_id
       └─ module_id (nullable) ── Module

UserRoles + RolePermissions ──> security.permission_cache
UserRoles + RoleModules + MenuPermissions + permission_cache
                              └─> menú calculado del usuario
```

La jerarquía persistente de navegación es `menus` → `menu_items`. `MenuPermissionEntity` enlaza un `menu_item_id`, un `permission_id` y un `application_id`, y conserva estado/auditoría; **no tiene `role_id`**. La asignación actual de permisos a roles está separada en `role_permissions`, pero la navegación todavía depende indirectamente de ambas relaciones.

`MenuItemEntity.moduleId` es nullable. La construcción final del menú filtra los items por los módulos accesibles, por lo que un item sin módulo no entra en ese resultado. `Navigation` (`navigation.entity.ts`) es una clase vacía y no representa una entidad persistente ni una relación de autorización.

| Entidad/concepto | Función actual | Relevancia para la propuesta |
|---|---|---|
| `Menu` | Contenedor de navegación, aplicación, orden y estado. | Puede seguir agrupando los items asignados a un rol. |
| `MenuItemEntity` | Elemento navegable con ruta, aplicación y módulo opcional. | Nivel recomendado de `RoleMenus`, para conservar granularidad. |
| `MenuPermissionEntity` | Asocia un item con un permiso y aplicación. | Fuente actual de visibilidad y metadatos `requiredPermissions`; dependencias que deben migrarse. |
| `Permission` | Catálogo de permisos/acciones. | Sigue asociado a autorización mediante `RolePermissions`. |
| `Role` | Agrupador de asignaciones. | Hereda permisos y módulos; sería propietario también de asignaciones de menú. |
| `RolePermission` | Relaciona rol, recurso, permiso y aplicación. | Debe mantenerse como fuente de autorización. |
| `UserRole` | Relaciona usuario con rol. | Permite heredar `RolePermissions` y `RoleMenus` sin `UserMenus`. |
| `RoleModule` | Asocia roles a módulos. | Participa hoy en el filtro de navegación; su papel debe quedar explícito después del desacoplamiento. |
| `ModuleResource` / `Resource` | Relacionan módulos con recursos protegidos. | Continúan siendo parte del árbol de autorización, no de la nueva asignación de menú. |
| `PermissionCache` | Proyección de permisos efectivos por usuario, aplicación y recurso. | No almacena menús; actualmente su `permission_id` influye en el cálculo de navegación. |
| `Navigation` | Clase vacía sin tabla ni asociaciones. | No es una dependencia persistente. |

Referencias: [menu.entity.ts](../src/modules/navigation/entities/menu.entity.ts), [menu-item.entity.ts](../src/modules/navigation/entities/menu-item.entity.ts), [menu-permission.entity.ts](../src/modules/navigation/entities/menu-permission.entity.ts), [role.entity.ts](../src/modules/roles/entities/role.entity.ts), [role-permission.entity.ts](../src/modules/roles/entities/role-permission.entity.ts), [user-role.entity.ts](../src/modules/roles/entities/user-role.entity.ts), [navigation.entity.ts](../src/modules/navigation/entities/navigation.entity.ts).

## 4. Auditoría de base de datos

### 4.1 Estado observado de `public.menu_permissions`

Las consultas de catálogo de solo lectura reportaron:

- 14 filas en `menu_permissions`: 13 activas y 1 inactiva.
- Referencias a 9 `menu_items`, 7 `permissions` y 3 `applications`.
- 4 menús activos y 10 items activos; 3 items activos tienen `module_id IS NULL`.
- 2 filas tienen `menu_permissions.application_id` distinto de `menu_items.application_id`.
- La tabla tiene RLS habilitado. Se observaron grants de lectura para roles de API, pero no una política RLS para `menu_permissions`; un grant por sí solo no implica que esos roles puedan leer filas con RLS habilitado.
- La tabla propuesta `public.role_menus` y `public.user_menus` no existen en la base consultada. No se encontró una entidad equivalente en el código.

Estas cantidades describen el catálogo consultado; no son una reconciliación completa de todos los pares usuario/item.

### 4.2 Restricciones, índices y triggers

Se observaron:

- Clave primaria sobre `id`.
- Claves foráneas hacia `applications`, `menu_items` y `permissions`.
- Unicidad de `(menu_item_id, permission_id)`.
- Índices de la clave primaria y los índices `idx_menu_permissions_created_by`, `idx_menu_permissions_item`, `idx_menu_permissions_permission` y `uq_menu_permissions_item_permission`.
- Trigger por sentencia `AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE` sobre `public.menu_permissions`. El trigger `permission_tree_cache_revision` llama a `security.bump_permission_tree_global_revision()`.

En las búsquedas de catálogo no aparecieron vistas o vistas materializadas ni funciones/procedimientos con referencias textuales a `menu_permissions`. Tampoco se observó una FK entrante desde otra tabla hacia `menu_permissions`. La dependencia de base de datos que sí se confirmó es el trigger de invalidación global de snapshots.

La migración de snapshots revisada crea ese trigger junto con las tablas/funciones de revisión del árbol: [20261201035236_phase_0_5_tree_snapshots.sql](../supabase/migrations/20261201035236_phase_0_5_tree_snapshots.sql). No se identificó en las migraciones inspeccionadas una migración de creación de `menu_permissions`; su esquema vigente se verificó en el catálogo, no se reconstruyó a partir de una migración histórica.

### 4.3 Viabilidad y límites del backfill

Un cruce exploratorio de `menu_permissions` con `role_permissions` encontró 7 pares rol/item si se usa solo el identificador de permiso; el resultado baja a 2 pares al exigir coincidencia de aplicación y a 2 al exigir coincidencia de recurso del módulo. En la consulta de pares candidatos aparecieron `guest` con los items `Inicio` y `Sobre Mi`; no es evidencia suficiente para aprobar el mapeo global.

Los conteos muestran que no se debe migrar con un `INSERT ... JOIN permission_id` sin reglas adicionales. Hay que resolver las dos discrepancias de aplicación y definir la relación entre el permiso del rol, el recurso del módulo y cada item. Los conteos exploratorios tampoco prueban paridad de navegación para todos los usuarios.

## 5. Auditoría backend, archivo por archivo

Se enumeran las referencias de código encontradas por búsqueda de `menu_permissions`, `MenuPermission` y `MENU_PERMISSION`. Los archivos de pruebas indican también dependencias que deberán actualizarse junto con producción.

| Archivo | Dependencia encontrada |
|---|---|
| `src/common/constants/audit-actions.constant.ts` | Acciones de asignación, baja lógica y reactivación de MenuPermission. |
| `src/common/constants/audit-entities.constant.ts` | Nombre de entidad `MENU_PERMISSION`. |
| `src/common/services/audit-log.service.ts` | Normaliza `menu_permissions` y sus acciones históricas. |
| `src/modules/audit/audit-rbac.integration.spec.ts` | Comprueba normalización y autorización de eventos de MenuPermission. |
| `src/modules/catalog-insights/catalog-insights.controllers.spec.ts` | Prueba el endpoint de impacto de relaciones del menú. |
| `src/modules/catalog-insights/catalog-relations.service.ts` | SQL que deriva roles, recursos, permisos, usuarios y relaciones de menú a través de `menu_permissions`. |
| `src/modules/navigation/entities/menu-permission.entity.ts` | Mapeo TypeORM directo de `public.menu_permissions`. |
| `src/modules/navigation/dto/create-menu-permission.dto.ts` | Entrada de asignación por item, permiso y aplicación. |
| `src/modules/navigation/dto/assign-menu-permission-to-menu.dto.ts` | Entrada para asociar un permiso a los items activos de un menú. |
| `src/modules/navigation/dto/update-menu-permissions.dto.ts` | Reemplazo de permisos de un item; los omitidos se desactivan lógicamente. |
| `src/modules/navigation/dto/update-menu-permissions-to-menu.dto.ts` | Entrada de reemplazo/impacto para los items de un menú. |
| `src/modules/navigation/dto/menu-permission-assignment-response.dto.ts` | Contrato de respuesta de asignación masiva. |
| `src/modules/navigation/navigation.module.ts` | Registra la entidad TypeORM y el servicio actual. |
| `src/modules/navigation/navigation.service.ts` | Calcula menús; mantiene CRUD, reemplazo, estado, exportación, simulación y auditoría de MenuPermissions. |
| `src/modules/navigation/navigation.service.spec.ts` | Prueba asignación, impacto y ciclo de vida de esas relaciones. |
| `src/modules/navigation/navigation.controller.ts` | Expone cálculo de menú, simulaciones, lectura/escritura y cambio de estado de MenuPermissions. |
| `src/modules/navigation/menus-catalog.controller.ts` | Expone asignación de permiso al menú, cambio de estado e impacto sin mutación. |
| `src/modules/navigation/menus-catalog.controller.spec.ts` | Prueba las delegaciones del controlador a los métodos de MenuPermissions. |
| `src/modules/users/users.module.ts` | Registra `MenuPermissionEntity` para el árbol de usuario. |
| `src/modules/users/users.service.ts` | Construye `access-tree` y agrega `requiredPermissions` a los items desde las asociaciones activas. |
| `src/modules/users/users.service.spec.ts` | Inyecta y prueba dependencias de MenuPermissions en el servicio de usuarios. |
| `src/modules/navigation/dto/update-navigation.dto.ts` | Documentación del impacto de cambios de navegación; describe el flujo actual vía módulos/permisos. |

`src/modules/roles/roles.controller.ts` también se inspeccionó. Sus rutas de impacto de permisos son de `RolePermissions`; no son una implementación de MenuPermissions. No se encontraron referencias de MenuPermissions en jobs o archivos de seed consultados. La búsqueda de fuente no encontró `RoleMenus` ni `UserMenus`.

## 6. Auditoría de APIs y contratos

### 6.1 Endpoints de navegación afectados

| Endpoint | Comportamiento actual y posible impacto |
|---|---|
| `GET /navigation/my-menu` | Calcula el menú del usuario autenticado a partir de permisos de `permission_cache`, módulos accesibles y `menu_permissions`. Es la API principal de navegación y requerirá una fuente nueva de asignaciones. |
| `GET /navigation/user/:userId/menu` | Simulación administrativa del menú del usuario; depende del cálculo actual. |
| `GET /navigation/role/:roleId/menu` | Simulación por rol; combina `RolePermissions`, `RoleModules` y `MenuPermissions`. Debe cambiar a la lectura de `RoleMenus`. |
| `POST /navigation/menu-permissions` | Crea/reactiva una asociación actual; candidato a deprecación o reemplazo por API de `RoleMenus`. |
| `GET /navigation/menu-items/:id/permissions` | Expone las asociaciones de permiso de un item. Su contrato no puede simplemente desaparecer si hay consumidores administrativos. |
| `PUT /navigation/menu-items/:id/permissions` | Reemplaza asociaciones y registra auditoría; debe deprecarse o conservar compatibilidad deliberada. |
| `PATCH /navigation/menu-permissions/:id/status` | Activa/desactiva una asociación; depende de la tabla y auditoría actuales. |
| Antiguas rutas de `menus-catalog.controller.ts` para asignación, estado e impacto (`/menus/:id/permissions...`) | Históricamente gestionaban la asociación permiso→items del menú; fueron retiradas y no están registradas. |
| Endpoints de catálogo de menús (`relations`, `users`, `diagram`, impacto) | `CatalogRelationsService` calcula relaciones derivadas de MenuPermissions; hay que reemplazar o redefinir esas vistas del catálogo. |
| Exportación de navegación del servicio | Incluye información de MenuPermissions y forma parte del contrato de exportación existente. |

### 6.2 Árboles del usuario y endpoints cercanos

- `GET /users/:id/access-tree` incorpora menús y enriquece sus items con `requiredPermissions`.
- `GET /users/:id/menu-tree` expone el árbol de navegación en una forma distinta.
- `GET /users/:id/system-tree` reutiliza la información del árbol y agrega datos de sistema.
- `GET /auth/me` expone al usuario y sus claims, no construye por sí solo el menú.
- `GET /sessions/me` corresponde a sesiones, no a navegación.

`GET /navigation/my-menu` devuelve `MenuResponseDto` (`id`, `name`, `icon`, `items`; cada item tiene `id`, `name`, `route`, `icon`). `access-tree` tiene una estructura más amplia de aplicaciones, roles, módulos, recursos, permisos y menús. Su enriquecimiento `requiredPermissions` es una dependencia semántica adicional: debe decidirse si se conserva como metadato descriptivo migrado a otro catálogo, se depreca o se elimina en una versión contractual posterior.

No se encontró código frontend que permita confirmar el uso efectivo de estos endpoints por aplicaciones consumidoras externas. Mantener rutas y formas de respuesta durante una etapa de compatibilidad es necesario hasta obtener confirmación de los consumidores.

## 7. Autorización y cálculo actual de navegación

El flujo observado es:

1. `UserRoles` determina los roles activos del usuario.
2. `RolePermissions` alimenta `security.permission_cache`; esa tabla es una proyección de autorización por usuario y no contiene columnas de menú.
3. `NavigationService` obtiene identificadores de permiso del cache y módulos asociados a cualquiera de los roles activos del usuario.
4. Busca `menu_permissions` activas que coincidan con esos permisos.
5. La construcción final conserva los items activos cuyo `module_id` está entre los módulos accesibles y cuyo menú está activo.

En el flujo de usuario, permisos y módulos se agregan por usuario antes de cruzarlos con los items. En consecuencia, un permiso aportado por un rol y un módulo aportado por otro rol pueden contribuir conjuntamente a mostrar el item. La simulación por rol, en cambio, calcula permisos y módulos para ese rol. Esta diferencia impide asumir que el backfill por rol reproducirá automáticamente todos los resultados por usuario.

La autorización de endpoints está separada: `PermissionsGuard` evalúa los permisos incluidos en `request.user.permissions` del JWT y no consulta `menu_permissions`. Por tanto, MenuPermissions controla actualmente visibilidad/metadata de navegación; no es la regla de autorización de las rutas protegidas. Sustituirla por RoleMenus no debe convertir la visibilidad de un menú en autorización ni viceversa.

Referencias: [navigation.service.ts](../src/modules/navigation/navigation.service.ts), [users.service.ts](../src/modules/users/users.service.ts), [permission-cache.service.ts](../src/modules/permissions/permission-cache.service.ts), [permission.guard.ts](../src/modules/auth/guards/permission.guard.ts).

## 8. Auditoría de caches e invalidación

### `security.permission_cache`

- Contiene permisos efectivos por usuario, rol, aplicación, recurso y permiso.
- Se genera a partir de `UserRoles` y `RolePermissions`.
- No almacena menús ni IDs de `menu_items`.
- La mutación de `RoleMenus` no debería reconstruir este cache, porque no cambia las autorizaciones.
- Hoy la consulta de menú lee `permission_id` de `permission_cache`; ese acoplamiento debe desaparecer al desacoplar navegación.

### Permission Tree Cache / snapshots

`TreeSnapshotService` compara revisiones globales y de usuario para reutilizar el payload almacenado en `security.permission_tree_snapshots`. El payload de árbol incluye navegación además de permisos. La migración de FASE 0.5 incrementa revisión global ante cambios de `menus`, `menu_items` y `menu_permissions`; las revisiones por usuario se actualizan para `user_roles`, `role_modules`, `role_permissions`, `module_resources` y `permission_cache`.

Al incorporar `role_menus` será necesario:

- Invalidar el snapshot global por cambios estructurales de asignaciones de menú.
- Incrementar revisión de cada usuario asignado al rol afectado para que no reutilice un árbol obsoleto.
- Mantener invalidación de permisos independiente: no reconstruir `permission_cache` cuando solo cambia visibilidad de menú.
- Revisar `requiredPermissions` si se conserva: los cambios de sus fuentes también deben invalidar el árbol que lo contiene.

No se encontró un cache de navegación separado en el código inspeccionado; el cache persistente directamente relevante es el snapshot de árbol y el permiso efectivo tiene su propio cache.

## 9. Evaluación de `RoleMenus` y `UserMenus`

### `RoleMenus`: recomendación

Se recomienda una relación explícita `RoleMenus` a nivel de `menu_item_id` (más estado y campos de auditoría según el patrón de relaciones existente), con claves foráneas e índices para consultas por rol e item. El menú padre se deriva de los items visibles activos.

**Ventajas**

- Separa navegación de autorización.
- Permite que un rol controle su navegación sin conceder o retirar operaciones protegidas.
- Hace explícita la asignación del elemento navegable y reduce el cálculo indirecto por permisos.
- Simplifica la simulación por rol y las explicaciones de por qué un item aparece.

**Riesgos y desventajas**

- Cambia la semántica actual de navegación; requiere backfill validado, pruebas y compatibilidad temporal.
- Los items con `module_id` nulo y las asociaciones con aplicación inconsistente requieren una regla de producto.
- Las APIs, exports, auditoría y consultas del catálogo actuales dependen de la relación anterior.
- Los cambios de asignación deben invalidar snapshots por rol/usuario.
- Los consumidores externos pueden depender de `requiredPermissions` o endpoints de administración, aunque el repositorio no contiene su frontend.

### `UserMenus`: no justificado por la evidencia actual

El modelo ya permite que usuarios hereden asignaciones mediante `UserRoles`. No se encontró una entidad, endpoint o flujo que necesite personalizar la navegación individualmente por fuera de los roles. No se recomienda crear `UserMenus` en esta migración.

Solo debería reconsiderarse si se aprueba un caso de uso específico de excepciones por usuario (por ejemplo, personalización individual persistente). Si ese caso aparece, se deben definir explícitamente precedencia, auditoría e invalidación; no anticiparlo como una segunda fuente de asignación.

## 10. Viabilidad de eliminar `MenuPermissions`

**Conclusión: no puede eliminarse sin afectar el comportamiento y los contratos actuales.**

Hay dependencias funcionales que deben migrarse primero:

- Cálculo de menú de usuario y simulación por usuario/rol.
- Enriquecimiento `requiredPermissions` de `access-tree`.
- CRUD y estado de asociaciones en endpoints de navegación.
- Endpoints de asignación/impacto de los catálogos de menú.
- Consultas de relaciones, usuarios y exportación del catálogo.
- Entidad, módulos TypeORM, DTOs y pruebas.
- Normalización de eventos y entidades históricas de auditoría.
- Trigger de revisión global de snapshots.

La eliminación física solo será segura después de reemplazar estas referencias, decidir el contrato de `requiredPermissions`, comprobar a los consumidores, validar la paridad o aprobar las diferencias funcionales y retirar el trigger asociado. Los eventos históricos deben seguir siendo interpretables aunque ya no se emitan eventos nuevos de MenuPermissions.

## 11. Plan de transición recomendado

El siguiente plan es una propuesta, no una ejecución. No se creó migración en esta etapa.

### Fase 0 — Decisiones y baseline

1. Aprobar si las asignaciones serán por `menu_item_id` y si se consideran los items con `module_id` nulo.
2. Resolver las dos discrepancias de `application_id`.
3. Definir qué significa `requiredPermissions` después del desacoplamiento.
4. Capturar para cada usuario el conjunto actual de pares usuario/item y compararlo con la regla objetivo por roles; documentar excepciones y diferencias intencionales.

### Fase 1 — Crear `role_menus`

Crear la tabla/entidad con FK a `roles` y `menu_items`, unicidad de la relación, columna de estado, auditoría e índices. Definir RLS/policies y grants según el acceso real; no asumir que exponer el esquema `public` equivale a habilitar acceso seguro.

### Fase 2 — Backfill controlado

Generar candidatos mediante relaciones activas de menú, rol, módulo y permisos usando las reglas acordadas. Revisar filas con discrepancias de aplicación o módulo antes de insertar. El backfill debe ser idempotente y producir un reporte de filas insertadas, omitidas y ambiguas. Mantener `menu_permissions` sin cambios durante la etapa de comparación.

### Fase 3 — Servicios y simulaciones

Cambiar el cálculo de visibilidad para consultar `RoleMenus` heredados por `UserRoles`; mantener `RolePermissions` y `permission_cache` dedicados a autorización. Actualizar simulación por rol y usuario, relaciones del catálogo y exportación.

### Fase 4 — Endpoints y contratos

Agregar las operaciones administrativas de `RoleMenus`. Mantener temporalmente rutas de lectura existentes o marcarlas deprecadas con una política de retiro. Las operaciones de escritura antiguas no deben fingir equivalencia con asignaciones de rol: deben tener una transición explícita. Preservar el formato de menú existente mientras se migran consumidores.

### Fase 5 — Caches

Actualizar triggers/revisiones del snapshot para `role_menus`, incluyendo revisión por usuario para usuarios de los roles modificados. No reconstruir `permission_cache` por cambios exclusivamente de navegación. Verificar hit, invalidación y regeneración del snapshot.

### Fase 6 — Pruebas y documentación

Probar paridad o diferencias aprobadas para usuarios con uno y varios roles, roles sin permisos, roles sin módulos, items sin módulo, permisos cruzados entre roles, múltiples aplicaciones, estados inactivos y cambios de asignación. Actualizar DTOs, Swagger, auditoría, API docs y procedimientos operativos.

### Fase 7 — Deprecación y retiro

Retirar controladamente endpoints, entidad, DTOs, servicios, tests, consultas de catálogo y normalizadores de eventos en desuso. Confirmar que no quedan referencias en código, consultas, rutinas, policies, triggers, exportaciones ni consumidores. Solo entonces retirar `menu_permissions`, sus índices/FKs y el trigger de invalidación; preservar la lectura histórica de auditoría.

## 12. ADR propuesto

### ADR-0.6 — Asignación de navegación por rol

- **Estado:** propuesta; pendiente de aprobación de producto y plan de migración.
- **Contexto:** la navegación se deriva actualmente de permisos, módulos y MenuPermissions; autorización HTTP se decide aparte mediante permisos del JWT.
- **Decisión:** adoptar `RoleMenus` por `menu_item_id` como fuente de visibilidad de navegación. Mantener `RolePermissions` como fuente exclusiva de autorización de acciones. Los usuarios heredan ambos mediante `UserRoles`. No crear `UserMenus` sin un caso de uso individual aprobado.
- **Consecuencias:** se requiere migración gradual y compatibilidad temporal; los snapshots deben invalidarse por cambios de RoleMenus; se deben resolver los datos ambiguos y el contrato `requiredPermissions`.
- **Retiro de MenuPermissions:** permitido únicamente después de migrar sus dependencias y verificar contratos/paridad; no como parte inmediata de la decisión arquitectónica.

## 13. Dictamen del análisis previo a la implementación

### Dictamen solicitado: **APROBADO CON MIGRACIÓN**

La arquitectura objetivo `Role` → `RolePermissions` + `RoleMenus`, heredada por `UserRoles`, es viable y proporciona una separación más clara entre autorización y navegación. La evidencia no justifica `UserMenus`.

**No se aprueba eliminar `MenuPermissions` en el estado actual.** El sistema la consume en servicios, APIs, árboles, catálogo, exportación, auditoría y revisión de snapshots. La retirada debe ser el último paso de una migración compatible, después de resolver el mapeo de datos y el contrato de `requiredPermissions`.

**Condiciones de aprobación antes de implementar:** acordar granularidad por item, tratar las discrepancias de aplicación y los items sin módulo, medir la paridad usuario/item (incluidos usuarios con varios roles), definir consumidores externos y establecer pruebas/invalidez de snapshots. Hasta completar esas condiciones, el dictamen aprueba la dirección arquitectónica, no un despliegue ni un borrado de tabla.

## 14. Actualización con evidencia de usuarios y decisión aprobada

La evidencia aportada para esta fase cambia la recomendación de granularidad del análisis anterior:

- **IAM (`admin@crm.com`):** opera con roles, módulos, recursos y permisos sin menús, items ni `MenuPermissions`. Confirma que autorización es funcional sin navegación configurada.
- **School Portfolio (`ricardo.flores@example.com`):** el rol `role_portfolio_e_guest` tiene `Home` y `About Me` ligados al mismo permiso `440`. Esa relación se estaba usando como señal de visibilidad, no como una regla de autorización de navegación.

Se aprueba el modelo `Role -> RoleMenus` y se rechaza `UserMenus`. La asignación queda al nivel de `menu_id` (no `menu_item_id`) según la decisión de implementación de FASE 0.6. Los items activos de un menú activo se muestran juntos. `RolePermissions` permanece como única fuente de autorización.

La migración genera asignaciones iniciales a partir de relaciones activas coincidentes de `MenuPermissions` y `RolePermissions`, restringidas a la misma aplicación, y después guarda cuáles filas activas va a desactivar. El cruce no usa permiso para el cálculo futuro de navegación. Las discrepancias de aplicación o las filas sin pareja RBAC no se convierten; deben revisarse como diferencias de datos durante el despliegue.

La evidencia detallada de implementación, endpoints, pruebas, despliegue y rollback está en [FASE-0.6.md](./FASE-0.6.md). La propuesta histórica de `RoleMenus` por `menu_item_id` en las secciones anteriores queda sustituida por la decisión final de asignación por `menu_id`.

## 15. FASE 0.6.7.1 — Ajuste de invalidación de snapshots para RoleMenus

### Hallazgos de la revisión

La infraestructura de FASE 0.5 usa `security.permission_tree_cache_state` para la revisión global, `security.permission_tree_user_state` para revisiones por usuario y `security.permission_tree_snapshots` para guardar el payload junto a ambas revisiones. `TreeSnapshotService` reutiliza un snapshot solo cuando coinciden ambas revisiones; `UsersService` usa ese servicio para `access-tree` y `menu-tree`, mientras `system-tree` reutiliza `access-tree`.

La definición original de FASE 0.5 invalidaba globalmente cambios en `menus`, `menu_items` y `menu_permissions`, y por usuario cambios en `user_roles`, `role_modules`, `role_permissions`, `module_resources` y `permission_cache`. La primera versión de FASE 0.6 ya incluía `role_menus` en la función por usuario y agregó invalidación global, pero no tenía un trigger TRUNCATE independiente ni una prueba transaccional de extremo a extremo.

El impacto potencial era servir árboles cacheados con navegación desactualizada después de asignar, desactivar o eliminar `RoleMenus`. `menu_permissions` no debe seguir siendo fuente operativa de navegación, aunque su trigger histórico de revisión se conserva: los datos y la auditoría histórica no se eliminan, y la desactivación de registros durante la migración puede invalidar snapshots globalmente.

### Corrección y responsabilidades

```text
User -> UserRoles -> RoleMenus -> Menus -> MenuItems
                         |
                         +-> snapshot global y revisiones por usuario

RolePermissions -> PermissionCache -> autorización / PermissionGuard
```

La función `security.bump_permission_tree_user_revision()` procesa `role_menus` junto con `role_modules` y `role_permissions`: INSERT toma `NEW.role_id`, DELETE toma `OLD.role_id` y UPDATE toma ambos. Resuelve los usuarios relacionados mediante `public.user_roles`. DML incrementa la revisión global por sentencia y las revisiones por cada fila/usuario relacionado. TRUNCATE tiene un trigger global dedicado para invalidar todos los snapshots, sin duplicar el incremento por una segunda trigger definition.

La corrección se hizo en `20261202120000_phase_0_6_role_menus.sql`, porque la migración 0.6 todavía estaba pendiente de aplicación. No se alteró la migración histórica de FASE 0.5 ni se agregó una migración posterior; el CLI de Supabase no está instalado en este entorno. Si la migración 0.6 ya se hubiera aplicado en otro entorno, ese entorno debe tratarla como inmutable y desplegar una migración correctiva nueva que reproduzca la definición final de funciones y triggers.

Las funciones trigger son `SECURITY DEFINER`, mantienen `SET search_path = ''` y tienen ejecución directa revocada a roles API. Esto es necesario porque el acceso directo a las tablas privadas `security.permission_tree_*` permanece revocado; los triggers actualizan solo contadores y no reconstruyen el cache de permisos.

La tabla `role_menus` inicializa `created_at` y `updated_at` como `timestamptz NOT NULL DEFAULT now()`. Un trigger `BEFORE UPDATE` asigna `pg_catalog.now()` a `updated_at` en cada modificación, también cuando el cambio viene de SQL directo y no pasa por la capa de auditoría de NestJS.

### Verificación de caches y superficies

- `RolesService` no llama `PermissionCacheService` en asignación, reemplazo o cambio de estado de `RoleMenus`; las pruebas del servicio verifican esa separación.
- Los triggers de `role_menus` actualizan únicamente `permission_tree_cache_state` y `permission_tree_user_state`.
- `PermissionCacheService` sigue generando permisos desde `UserRoles` + `RolePermissions`; no fue modificado.
- `PermissionGuard` mantiene su autorización existente basada en permisos del usuario, sin consultar `RoleMenus`.
- `NavigationService` y las simulaciones por usuario/rol consultan el estado actual de `RoleMenus`. No existe un cache independiente de simulaciones; los árboles persistidos se regeneran por revisión.
- `menu_permissions` conserva su trigger global histórico; no se elimina tabla, trigger ni auditoría.

### Consultas de validación en Supabase/Postgres

Ejecutar después de aplicar las migraciones en la base objetivo:

```sql
SELECT trigger_name,
       event_object_table
FROM information_schema.triggers
WHERE trigger_name LIKE '%permission_tree%'
ORDER BY event_object_table;

SELECT proname
FROM pg_proc
JOIN pg_namespace n
ON n.oid = pg_proc.pronamespace
WHERE n.nspname = 'security'
AND proname LIKE '%permission_tree%';

SELECT *
FROM security.permission_tree_cache_state;

SELECT *
FROM security.permission_tree_user_state
LIMIT 50;

SELECT *
FROM security.permission_tree_snapshots
LIMIT 20;
```

La prueba transaccional `supabase/tests/phase_0_6_role_menus_snapshot_invalidation.sql` valida INSERT/UPDATE/DELETE/TRUNCATE, revisiones y snapshots obsoletos, cache de permisos sin cambios y la revisión individual previa de `RolePermissions`. Debe ejecutarse solo en una base aislada: usa `TRUNCATE` dentro de una transacción y termina con `ROLLBACK`. No fue ejecutada porque no hay instancia Postgres/Supabase local ni CLI disponible.
