# FASE 0.9 - MENU_MENU_ITEMS (estado después de la refactorización)

> Actualización posterior: este documento conserva el estado histórico de la
> fase de expansión. `menu_items.menu_id` se retiró en la fase 1.1 y
> `menu_items.display_order` en la fase 1.2. El contrato vigente crea la
> asociación mediante `POST /navigation/menu-menu-items`; el orden pertenece a
> `menu_menu_items.display_order`. Consulta los informes de
> [desacoplamiento de menu_id](./refactors/remove-menu-id-from-menu-items.md) y
> [retiro del orden del item](./refactors/remove-display-order-from-menu-items.md)
> para el estado actual.
>
> Las secciones siguientes describen el diseño y despliegue históricos de
> expansión. Cualquier afirmación sobre columnas legacy de `menu_items` o la
> ruta de asociación debe leerse como contexto histórico, no como contrato
> vigente.

## 0.1. Contrato desacoplado de Menu Item

La refactorización posterior a la expansión completa el desacoplamiento:

**Antes**

```text
menu_item
 ├── menu_id
 └── display_order
```

**Después**

```text
menu
 └── menu_menu_items
      ├── display_order
      └── menu_item
```

`POST /navigation/menu-items` ahora crea solo el elemento de catálogo
(`module_id`, nombres, `route`, `icon` y `application_id`). No recibe un menú ni
un orden, no crea una asociación y no refleja valores en las columnas legacy.
La asociación se crea después con
`POST /navigation/menu-menu-items` y el orden vive exclusivamente en
`menu_menu_items.display_order`.

El DTO de actualización tampoco permite mover el elemento ni asignarle orden;
la actualización de asociación se administra desde las rutas
`/navigation/menus/:menuId/items/...`. La ruta legacy
`PATCH /navigation/menu-items/:id/order` requiere ahora `menuId` como query y
actualiza la asociación correspondiente; se documenta como deprecated. No hay
lecturas ni escrituras funcionales de `menu_items.menu_id` o
`menu_items.display_order` en el backend.

La nueva migración `20261203180612_phase_1_0_decouple_menu_item.sql` mantiene las
columnas físicas, las hace nullable, agrega comentarios deprecados y crea un
índice único para `internal_name`. Sus operaciones son repetibles. Debe
aplicarse antes de desplegar esta versión del backend.

## 1. Resumen ejecutivo

La fase desacopla la pertenencia de un `menu_item` a un menú mediante
`public.menu_menu_items`. `menu_items.menu_id` y `menu_items.display_order`
siguen presentes solo como columnas de compatibilidad, ahora nullable y
excluidas de consultas TypeORM normales. No se eliminan `role_menus` ni se
introduce autorización mediante `menu_permissions`.

La navegación, árboles, diagramas, exportaciones y Monitoring consultan la
asociación. Los elementos son reutilizables entre menús y cada asociación tiene
su propio orden. Los contratos Create/Update de `menu_items` ya no aceptan
`menu_id` ni `display_order`.

La migración expand `20261203153624_phase_0_9_menu_menu_items_expand.sql` ya
está aplicada en la base informada. No se modificó ni se volvió a ejecutar.

## 2. Problema y limitaciones del modelo anterior

El campo `menu_items.menu_id` modelaba una relación uno-a-muchos: un elemento
solo podía pertenecer a un menú. Reutilizarlo implicaba duplicar el elemento y
dispersar su identidad, auditoría y configuración. Además, `display_order`
vivía en `menu_items`, por lo que un mismo elemento no podía ocupar posiciones
distintas en menús diferentes.

La relación antigua también mezclaba el catálogo de elementos con su posición
de navegación. FASE 0.9 separa ambas responsabilidades sin retirar las
columnas antiguas durante el período de expansión.

## 3. Diseño aprobado

```mermaid
erDiagram
  MENUS ||--o{ MENU_MENU_ITEMS : contiene
  MENU_ITEMS ||--o{ MENU_MENU_ITEMS : reutiliza
  APPLICATIONS ||--o{ MENU_MENU_ITEMS : delimita
  ROLES ||--o{ ROLE_MENUS : asigna
  MENUS ||--o{ ROLE_MENUS : recibe

  MENU_MENU_ITEMS {
    uuid id PK
    uuid menu_id FK
    uuid menu_item_id FK
    uuid application_id FK
    varchar description
    integer display_order
    boolean active
    uuid created_by
    timestamptz created_at
    varchar ip_creation
    uuid updated_by
    timestamptz updated_at
    varchar ip_update
  }
```

La base impone claves foráneas compuestas `(menu_id, application_id)` y
`(menu_item_id, application_id)`, además de `UNIQUE(menu_id, menu_item_id)`.
Un índice único parcial mantiene `display_order` no repetido entre las
asociaciones activas de cada menú. Los índices adicionales soportan búsqueda
por menú, elemento, aplicación y estado.

### Decisiones arquitectónicas

1. `display_order` pertenece a `menu_menu_items`; cada menú ordena sus
   asociaciones independientemente.
2. `description` es un snapshot exclusivamente visual. Al crear la asociación
   se inicializa con `menu.internal_name/menu_item.internal_name`. No se usa
   para búsquedas, claves, joins, validaciones, autorización ni lógica de
   negocio. UUID y FK son la única fuente de identidad.
3. Las columnas `menu_items.menu_id` y `menu_items.display_order` y la tabla
   `role_menus` permanecen durante esta fase.
4. `menu_item.active` expresa el estado global del catálogo; `menu_menu_items.active`
   expresa el estado de una asignación concreta.
5. Se usa el patrón real del proyecto (`AuditableEntity` y `AuditEntityService`)
   en lugar de introducir una clase `BaseEntity` que el resto de estas entidades
   no utiliza.
6. La autorización continúa en el RBAC existente. La asociación de navegación
   no concede permisos y no se consulta `menu_permissions`.
7. El API y la entidad mantienen las columnas antiguas solo por compatibilidad
   de esquema; las columnas son nullable y `select: false`. La futura
   contracción podrá eliminarlas después de drenar los consumidores legacy.

## 4. Flujo de navegación y regla funcional

```mermaid
flowchart LR
  UR[UserRole activo] --> R[Role activo]
  R --> RM[RoleMenu activo]
  RM --> M[Menu activo]
  M --> MMI[MenuMenuItem activo]
  MMI --> MI[MenuItem activo]
  MI -. module_id .-> MOD[Module / RBAC existente]
```

La construcción de menús deduplica las asignaciones por pareja
`(menu_id, menu_item_id)`, filtra asociaciones y elementos inactivos y valida la
aplicación. Los árboles de usuario (`menu-tree`, `access-tree` y `system-tree`)
reciben el menú actualizado a través de `NavigationService`; el trigger de la
migración incrementa la revisión global del snapshot al cambiar la tabla nueva.
La pertenencia al módulo y los permisos RBAC continúan resolviéndose por los
flujos existentes: esta fase no agrega filtrado de navegación por permisos ni
convierte la asociación en una concesión de autorización.

**Regla de negocio:** antes de crear o activar un `role_menu`, el menú debe
tener al menos una asociación activa con un `menu_item` activo de la misma
aplicación. Si no la tiene, se devuelve HTTP 409. No se permite quitar la
última asociación visible de un menú que ya esté asignado activamente a un rol,
ni desactivar globalmente su último elemento visible.

El menú debe estar activo para crear/reactivar la asignación `role_menu`, según
la validación previa ya existente. La validación añadida no cambia el modelo
RBAC ni reconstruye cachés de permisos.

## 5. Endpoints nuevos

Todos se publican bajo `/navigation` y usan los guards/permisos de navegación
existentes. Los UUID de ruta se validan con `ParseUUIDPipe`; los DTOs documentan
Swagger y validan orden, estado y duplicados.

| Método y ruta                                              | Permiso | Descripción                                                                                      |
| ---------------------------------------------------------- | ------: | ------------------------------------------------------------------------------------------------ |
| `POST /navigation/menus/:menuId/items`                     |   `755` | Crea o reactiva una asociación. La aplicación se deriva del menú y se valida contra el elemento. |
| `GET /navigation/menus/:menuId/items/:menuItemId`          |   `444` | Consulta la asociación, incluso si está inactiva.                                                |
| `PATCH /navigation/menus/:menuId/items/:menuItemId`        |   `644` | Actualiza el orden o snapshot descriptivo.                                                       |
| `PATCH /navigation/menus/:menuId/items/:menuItemId/status` |   `777` | Activa/desactiva solo la asociación.                                                             |
| `GET /navigation/menu-items/:menuItemId/menus`             |   `444` | Lista las asociaciones activas del elemento.                                                     |
| `PUT /navigation/menus/:menuId/items`                      |   `644` | Reemplaza el conjunto activo de asociaciones en una transacción. Conserva filas desactivadas.    |

La creación genera `description` en el servidor; el cliente no define la
identidad ni la aplicación de la relación. `PUT` rechaza IDs u órdenes
duplicados y conflictos con la regla de visibilidad.

## 6. Endpoints existentes afectados y compatibilidad

### Navegación y administración de Menu Items

- `GET /navigation/menus/:id/items`: lista elementos activos a través de
  `menu_menu_items`, ordenados por `associationDisplayOrder` derivado de la
  relación; no lee ni expone las columnas antiguas del elemento.
- `POST /navigation/menu-items`: crea un elemento independiente. El payload
  contiene `module_id`, `internal_name`, `external_name`, `route`, `icon` y
  `application_id`; no contiene `menu_id` ni `display_order`. El endpoint
  valida el módulo/aplicación y la unicidad de `internal_name`, audita la
  creación y no crea una asociación.
- `PATCH /navigation/menu-items/:id`: actualiza solo los datos del elemento.
  `UpdateMenuItemDto` hereda el contrato parcial actualizado y no permite
  asignar menú u orden. Cambios en `module_id`/`application_id` se validan
  contra el módulo y las asociaciones existentes.
- `PATCH /navigation/menu-items/:id/order`: ruta legacy deprecated. Requiere
  `menuId` como query para desambiguar la asociación y actualiza
  `menu_menu_items.display_order`. El contrato preferido es
  `PATCH /navigation/menus/:menuId/items/:menuItemId`.
- `PATCH /navigation/menu-items/:id/status`: sigue cambiando el estado global
  del elemento, no el estado individual de cada asociación.
- `GET /navigation/my-menu`, `GET /navigation/user/:userId/menu` y
  `GET /navigation/role/:roleId/menu`: resuelven asociaciones activas y no
  duplican elementos aunque varias asignaciones de rol apunten al mismo menú.
- `GET /navigation/export`: conserva `menus`, `menuItems` y `roleMenus`; los
  formatos tabulares conservan `format`, `rows` y `data`. Añade
  `menuItemAssociations`.
- `GET /navigation/history`: conserva la consulta existente; ahora incluye las
  acciones auditadas de `MENU_MENU_ITEM` y elimina los campos deprecados de
  snapshots históricos de `MENU_ITEM`.

### RoleMenus

Se conservan las rutas existentes de administración:

- `POST /roles/:id/menus`
- `PUT /roles/:id/menus`
- `PATCH /roles/:id/menus/:menuId/status`

Crear, reemplazar o reactivar una asignación valida que exista al menos un
elemento visible. Un incumplimiento devuelve conflicto HTTP 409. `role_menus`
no se elimina ni se rediseña.

### Árboles, catálogos y diagramas

- `GET /users/:id/menu-tree`
- `GET /users/:id/access-tree`
- `GET /users/:id/system-tree`
- Endpoints de relaciones y diagramas de Catalog Insights

Los árboles obtienen navegación por `NavigationService`. Catalog Insights
resuelve los elementos de menús mediante `menu_menu_items`; las consultas
basadas solo en identidad de `menu_item` permanecen a nivel de catálogo. Los
nodos se deduplican por ID.

### Monitoring

El dashboard y el catálogo por aplicación exponen métricas separadas:

- `menuItems`: cantidad de filas únicas activas en `menu_items`.
- `menuItemAssociations`: cantidad de filas de asociación con `active = true`,
  independientemente del estado global del elemento. La misma semántica se usa
  en dashboard y catálogo por aplicación.

`menusWithoutItems` ahora comprueba asociaciones activas y elementos activos,
no `menu_items.menu_id`. Reutilizar un mismo elemento no infla `menuItems`;
cada ubicación sí cuenta como asociación.

### Integridad y compatibilidad de esquema

Las columnas legacy permanecen, reciben comentarios deprecados en base de
datos y se marcan `select: false` en TypeORM. La migración nueva elimina su
`NOT NULL` para permitir crear elementos independientes; `menu_id` y
`display_order` no forman parte de los DTOs Create/Update ni de respuestas
basadas en consultas normales de la entidad. La validación global del proyecto
usa `whitelist` y `forbidNonWhitelisted`, por lo que ambos campos se rechazan
como propiedades extra en el body.

## 7. Archivos afectados

### Creados para la implementación

1. `src/modules/navigation/entities/menu-menu-item.entity.ts`
2. `src/modules/navigation/dto/create-menu-menu-item.dto.ts`
3. `src/modules/navigation/dto/update-menu-menu-item.dto.ts`
4. `src/modules/navigation/dto/update-menu-menu-item-status.dto.ts`
5. `src/modules/navigation/dto/replace-menu-menu-items.dto.ts`
6. `src/modules/navigation/dto/menu-menu-item-response.dto.ts`
7. `src/modules/navigation/menu-menu-items.service.ts`
8. `src/modules/navigation/menu-menu-items.service.spec.ts`
9. `docs/FASE-0.9.md`

### Modificados para la implementación

10. `src/modules/navigation/navigation.controller.ts`
11. `src/modules/navigation/navigation.module.ts`
12. `src/modules/navigation/navigation.service.ts`
13. `src/modules/navigation/navigation.service.spec.ts`
14. `src/modules/roles/roles.service.ts`
15. `src/modules/roles/roles.service.spec.ts`
16. `src/common/constants/audit-actions.constant.ts`
17. `src/common/constants/audit-entities.constant.ts`
18. `src/modules/catalog-insights/catalog-relations.service.ts`
19. `src/modules/catalog-insights/catalog-relations.service.spec.ts`
20. `src/modules/catalog-insights/diagram-builder.service.spec.ts`
21. `src/modules/monitoring/dto/monitoring-response.dto.ts`
22. `src/modules/monitoring/services/monitoring-catalogs.service.ts`
23. `src/modules/monitoring/services/monitoring-catalogs.service.spec.ts`
24. `src/modules/monitoring/services/monitoring-overview.service.ts`
25. `src/modules/monitoring/services/monitoring-overview.service.spec.ts`

### Artefactos de esquema y análisis ya existentes en el worktree

26. `supabase/migrations/20261203153624_phase_0_9_menu_menu_items_expand.sql`
    — migración expand reportada como aplicada; no se alteró.
27. `supabase/tests/phase_0_9_menu_menu_items_migration.sql`
    — verificación SQL posterior a la migración.
28. `docs/ANALISIS-RELACION-MENU-MENU-ITEMS.md`
    — análisis de viabilidad y contrato previo.

### Adicionales de la refactorización desacoplada

- `supabase/migrations/20261203180612_phase_1_0_decouple_menu_item.sql`
  — relaja las columnas legacy para aceptar `NULL`, conservándolas y
  comentándolas como deprecadas; añade unicidad de `internal_name`.
- `src/modules/navigation/dto/create-menu-item.dto.ts` — elimina
  `menu_id`/`display_order` del contrato de alta. `UpdateMenuItemDto` hereda
  automáticamente el contrato parcial permitido y también excluye esos campos.
- `src/modules/navigation/dto/create-menu-item.dto.spec.ts` — valida body
  independiente, rechazo de propiedades legacy y validación de `route`.
- `src/modules/navigation/entities/menu-item.entity.ts` — mantiene las columnas
  nullable como deprecated y no seleccionables.
- `src/modules/navigation/entities/menu-item.entity.spec.ts` — comprueba que
  TypeORM conserve tipos PostgreSQL explícitos en esas columnas.
- `src/modules/navigation/navigation.service.ts`,
  `src/modules/navigation/navigation.controller.ts` y
  `src/modules/navigation/navigation.service.spec.ts` — desacoplan CRUD y
  reordenamiento; las pruebas cubren creación independiente y validación de
  aplicación/unicidad.

`DiagramBuilderService` ya deduplicaba nodos por ID; se añadió una prueba de
regresión, sin cambio de implementación. `UsersService` tampoco requirió
modificación directa: sus árboles consumen el resultado actualizado de
`NavigationService`.

## 8. Migración, despliegue y rollback

### Estado de la migración expand

El script aplicado crea la tabla, constraints, índices, trigger de `updated_at`,
trigger de invalidación de snapshots, grants/RLS y backfill. No elimina las
columnas legacy. La verificación de solo lectura contra la base reportada
confirmó:

- `menu_items`: 3 filas; `menu_menu_items`: 3 filas activas.
- Cero asociaciones con aplicaciones inconsistentes.
- Cero asociaciones legacy sin backfill.
- Cero `role_menus` activos sin un elemento visible.
- `menu_items.menu_id` y `menu_items.display_order` siguen presentes.
- RLS está habilitado y `service_role` tiene acceso a la tabla.

La migración `20261203180612_phase_1_0_decouple_menu_item.sql` se generó después
de la expansión para permitir crear items desacoplados: ambas columnas legacy
se vuelven nullable, reciben comentarios deprecados y se crea un índice único
global para `internal_name`. La consulta de solo lectura al esquema reportó
cero grupos duplicados antes de introducirlo. El índice y los cambios de
nullability/comentarios son idempotentes. No se aplicó a ninguna base en esta
tarea. Aplicarla antes de desplegar el backend refactorizado y verificar que no
haya nombres duplicados en cada entorno.

La prueba SQL con fixtures no se ejecutó contra una base compartida; la
verificación remota de la expansión fue de solo lectura. Ejecutar las
migraciones y pruebas SQL en una base aislada antes de desplegar.

**Nota sobre repetibilidad:** el archivo expand ya aplicado contiene
operaciones de creación y `ADD CONSTRAINT` que no son todas idempotentes frente
a una re-ejecución manual. No se modificó un archivo aplicado ni se volvió a
ejecutar; el historial de migraciones debe controlar que se aplique una sola
vez. Para recuperación de un entorno parcialmente migrado, preparar una nueva
migración de reparación idempotente y específica, no editar la migración
aplicada.

### Despliegue recomendado

1. Verificar que la expansión está aplicada, que el backfill no tiene
   discrepancias y que `internal_name` no tiene duplicados.
2. Aplicar `20261203180612_phase_1_0_decouple_menu_item.sql`.
3. Desplegar el backend nuevo coordinadamente y retirar/drenar instancias
   antiguas. El contrato Create/Update ya no acepta campos legacy y el nuevo
   backend no hace dual-write; no mantener clientes/instancias de versiones
   incompatibles durante el corte.
4. Confirmar que POST crea items sin asociación y que POST de asociación los
   incorpora a la navegación; observar errores de aplicación, unicidad,
   auditoría y métricas.
5. Habilitar el uso de asociaciones múltiples desde los clientes nuevos.
6. Mantener columnas legacy y `role_menus` durante toda la fase.
7. No ejecutar la contracción hasta una fase futura con plan de compatibilidad,
   inventario de escritores y ventana aprobada.

### Rollback

- Revertir el binario a la versión anterior sin `DROP TABLE`, sin borrar filas
  y sin retirar columnas.
- Pausar altas independientes y asociaciones nuevas antes del rollback. La
  versión anterior exige una asociación legacy para mostrar los elementos; los
  items creados sin menú necesitan una estrategia explícita de reasignación
  antes de volver a esa versión.
- Mantener `menu_items.menu_id`, `menu_items.display_order`,
  `menu_menu_items` y `role_menus`. La tabla nueva puede permanecer sin afectar
  el binario antiguo.
- Tras corregir el problema, reactivar el backend nuevo y comprobar
  asociaciones, auditoría y snapshots antes de reabrir las escrituras.

### Contracción futura

Solo después de retirar todos los consumidores/escritores legacy y comprobar
paridad de datos se podrá planificar otra fase para eliminar
`menu_items.menu_id` y `menu_items.display_order`, junto con sus constraints,
índices, campos de entidad y DTOs legacy. Esa migración requerirá respaldo,
validación de exportaciones y rollback propio. `role_menus` no forma parte de
esa eliminación.

## 9. Riesgos, mitigaciones y recomendaciones

| Riesgo                                                                     | Mitigación aplicada / recomendada                                                                                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Versiones API incompatibles durante despliegue mixto.                      | Despliegue coordinado; actualizar clientes para quitar `menu_id` y `display_order` del body de creación/actualización y usar la API de asociaciones.                                                    |
| Conflicto de orden al reutilizar un elemento.                              | Orden por asociación, índice único parcial y validación HTTP 409.                                                                                                                                       |
| Cruce entre aplicaciones.                                                  | Validación de servicio y FK compuestas de la base.                                                                                                                                                      |
| Menú asignado sin elementos visibles.                                      | Validación en creación/reactivación/reemplazo de RoleMenu y protección al retirar el último elemento; HTTP 409.                                                                                         |
| Cambio concurrente o escritura directa que evita validaciones de servicio. | La FK/índices protegen integridad estructural. Para garantía absoluta de la regla condicional de visibilidad, recomendar un trigger/lock transaccional en una fase posterior y pruebas de concurrencia. |
| Rollback pierde visibilidad de asociaciones nuevas o items sin menú.       | Pausar altas/asociaciones y reasignar los items sin menú antes de volver al binario antiguo.                                                                                                            |
| Re-ejecución manual de la expansión ya aplicada.                           | La migración FASE 0.9 no es reejecutable completa; respetar el historial. La migración nullable FASE 1.0 sí usa operaciones idempotentes.                                                               |

## 10. Pruebas ejecutadas y criterios de aceptación

Verificaciones realizadas:

- `npm run build`: correcto.
- Construcción de metadata TypeORM PostgreSQL: `menu_id=uuid` y
  `display_order=integer`, ambas nullable y no seleccionables.
- ESLint y Prettier focalizados sobre los archivos modificados: correctos.
- Validación final focalizada de navegación, relaciones, roles, diagramas,
  Monitoring y árboles de usuario: 11 suites y 50 pruebas pasaron.
- Se ejecutaron aparte dos suites preexistentes que no pasan:  
  `catalog-insights.controllers.spec.ts` espera HTTP 401 pero recibe 404;
  `menus-catalog.controller.spec.ts` no compila porque referencia
  `getPermissionImpact` y `updatePermissionStatus`, métodos que no existen en su
  controlador. Esos controladores no fueron modificados.
- Consulta remota de solo lectura: tabla aplicada, 3/3 filas backfilled,
  0 discrepancias de aplicación y 0 asignaciones activas de RoleMenu sin
  elemento visible.

Criterios:

- [x] Crear Menu Item sin `menu_id` ni `display_order`; ValidationPipe rechaza
      ambos campos en Create y Update.
- [x] Crear asociaciones después del elemento y permitir reutilización con
      orden por menú.
- [x] Sin lecturas/escrituras runtime a las columnas legacy en el backend.
- [x] Reutilización de un mismo `menu_item` entre menús con órdenes distintos.
- [x] Soft delete/reactivación y validación de aplicación/unicidad.
- [x] Navegación por asociaciones y deduplicación entre roles.
- [x] Validación de asignación RoleMenu con conflicto controlado.
- [x] Exportación aditiva, relaciones de catálogo, nodos de diagrama y métricas
      separadas.
- [x] Auditoría de las mutaciones de asociación.
- [x] Compatibilidad de rutas y columnas legacy; sin cambios a `role_menus`.
- [ ] Ejecutar el script de pruebas SQL en una base aislada.
- [ ] Verificar concurrencia con pruebas de integración contra PostgreSQL.

## 11. Conclusión

La relación muchos-a-muchos está habilitada por la tabla ya aplicada y por el
backend nuevo. Los Menu Items se crean independientes y la relación/posición
solo se administran mediante `menu_menu_items`. RBAC permanece separado, los
consumidores resuelven la navegación por asociación y Monitoring distingue
elementos únicos de ubicaciones.

Se recomienda desplegar de forma coordinada, conservar la migración y columnas
expandidas durante la observación, ejecutar los SQL tests en una instancia
aislada y no iniciar la contracción hasta que no existan escritores legacy y
se confirme la estrategia de rollback.
