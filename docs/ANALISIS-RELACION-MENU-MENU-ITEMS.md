# Análisis: relación `menu` → `menu_items`

> Este análisis documenta el diseño y despliegue históricos de expansión. Las
> contracciones posteriores retiraron `menu_items.menu_id` y
> `menu_items.display_order`; el orden vigente está en `menu_menu_items`.
> Consulta los informes de [desacoplamiento de menu_id](./refactors/remove-menu-id-from-menu-items.md)
> y [retiro de display_order del item](./refactors/remove-display-order-from-menu-items.md)
> para el estado actual.

## Alcance y conclusión ejecutiva

Se analizó el cambio de `menu_items.menu_id` a una relación muchos-a-muchos
mediante `public.menu_menu_items`. El modelo es viable y resuelve la duplicación
de `menu_items` cuando un mismo elemento debe aparecer en varios menús, pero la
tabla propuesta necesita representar también el orden y la aplicación de cada
asociación.

La migración incluida es **aditiva**: crea la relación, copia las asociaciones
existentes y conserva `menu_items.menu_id` y `menu_items.display_order` durante
la transición. No se debe eliminar esas columnas hasta que el backend nuevo
esté desplegado y se haya verificado. El bloque de migración de contracción
posterior se incluye más abajo.

## Hallazgos sobre el modelo actual

- `menu_items.menu_id` es `NOT NULL` y tiene FK a `menus`; cada elemento está
  atado a un solo menú.
- `menu_items.display_order` también es propiedad de esa asignación: existe el
  índice único parcial `ux_menu_items_menu_display_order`, que evita órdenes
  repetidos por menú para filas activas.
- `menu_items` tiene su propio `active`; por tanto, el estado del elemento no
  equivale al estado de su asignación a un menú.
- `role_menus` ya modela la relación rol-menú con `application_id`, auditoría,
  IP en `varchar(45)`, `updated_at` automático, RLS y unicidad de la pareja, y
  sirve de patrón local.
- En la base consultada, los tres elementos actuales tienen la misma
  aplicación que su menú y un orden no nulo. Este conteo puntual no reemplaza
  la validación en cada ambiente.
- `menu_permissions` sigue siendo una tabla separada y la migración de fase
  0.6 desactivó sus asignaciones. La nueva relación no debe volver a usarla
  como mecanismo de autorización.

## Diseño recomendado

`menu_menu_items` representa una **asignación**, no otro catálogo de elementos.
Se recomienda:

1. Incluir `application_id` y usar FKs compuestas contra
   `(menus.id, menus.application_id)` y
   `(menu_items.id, menu_items.application_id)`. Esto impide asociaciones
   entre aplicaciones distintas.
2. Mover `display_order` a la asociación. Un elemento compartido puede tener
   distinto orden en cada menú.
3. Mantener `menu_items.active` como estado global del elemento y
   `menu_menu_items.active` como estado de su asociación. La navegación solo
   mostrará elementos cuando ambas filas, el menú y la asignación estén
   activos.
4. Usar unicidad completa en `(menu_id, menu_item_id)`, acorde con `role_menus`:
   se conserva y reactiva la misma fila. El índice parcial de orden activo
   evita órdenes repetidos dentro de un menú.
5. Mantener `description` como etiqueta/snapshot opcional, no como identidad.
   La migración la inicializa con `menu_internal_name/menu_item_internal_name`;
   las FK y los UUID siguen siendo la fuente de verdad. Si se requiere que la
   etiqueta siempre refleje renombres, debe calcularse al consultar.
6. Copiar auditoría existente en el backfill como aproximación al momento de
   creación del vínculo. No se cuenta con un historial que pruebe cuándo se
   creó o cambió cada relación en el modelo antiguo.

Con el `application_id` actual de `menu_items`, esta propuesta permite
reutilización entre menús **de la misma aplicación**. Reutilizar un elemento
entre aplicaciones distintas requeriría volverlo neutral a la aplicación (y
revisar su `module_id`), lo cual excede este cambio de relación.

El backfill conserva el orden de los elementos actualmente activos. Los
elementos inactivos o sin orden reciben posiciones posteriores al máximo actual
del menú, evitando colisiones en el índice único de asignaciones activas.
Al reactivar un elemento antiguo, su posición puede quedar al final del menú.

## Migración y secuencia de despliegue

La migración expand está en
[`20261203153624_phase_0_9_menu_menu_items_expand.sql`](../supabase/migrations/20261203153624_phase_0_9_menu_menu_items_expand.sql).
Incluye preflight de consistencia, FKs, índices, backfill, auditoría, trigger
`updated_at`, invalidación del snapshot global del árbol, RLS y permisos
exclusivos para `service_role`. La prueba posterior a la migración está en
[`phase_0_9_menu_menu_items_migration.sql`](../supabase/tests/phase_0_9_menu_menu_items_migration.sql).
No se ha aplicado DDL a la base: se inspeccionó el esquema y se ejecutaron
consultas de preflight de solo lectura. La prueba se debe ejecutar en un
ambiente aislado después de aplicar la migración.

Secuencia recomendada:

1. Revisar y conciliar el historial de migraciones del proyecto antes de
   desplegar. La consulta del historial devolvió solo
   `20261201035236_phase_0_5_tree_snapshots`, mientras el repositorio también
   contiene migraciones de fase 0.6 y Monitoring y la base ya tiene `role_menus`.
   No ejecutar `db push` hasta resolver esa divergencia.
2. Ejecutar la migración expand en un ambiente aislado y verificar el backfill,
   FKs, índices, grants y triggers.
3. Desplegar el backend que lee y escribe `menu_menu_items`. Durante el
   despliegue, mantener las columnas antiguas para compatibilidad con
   instancias previas.
4. Confirmar que no hay procesos que consulten `menu_items.menu_id` ni
   `menu_items.display_order`, y que conteos y navegación coinciden.
5. En una migración de contracción independiente, retirar las columnas
   obsoletas:

   ```sql
   ALTER TABLE public.menu_items
     DROP CONSTRAINT IF EXISTS fk_menu_item_menu;

   DROP INDEX IF EXISTS public.idx_menu_items_menu;
   DROP INDEX IF EXISTS public.ux_menu_items_menu_display_order;

   ALTER TABLE public.menu_items
     DROP COLUMN menu_id,
     DROP COLUMN display_order;
   ```

   No agregar este bloque a la migración expand ni aplicarlo antes del paso 3:
   las versiones actuales de NestJS y sus endpoints aún dependen de esas
   columnas.

## Endpoints nuevos propuestos

Usar permisos existentes del recurso `resource_iam_navigation`: lectura `444`,
escritura `644` y cambio de estado `777`. Las rutas de administración nuevas
deben mantener guards JWT/permisos, validación UUID, auditoría y soft delete.

| Método y ruta propuesta                                    | Propósito                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `POST /navigation/menus/:menuId/items`                     | Asociar un `menu_item` existente; recibir `menu_item_id`, `display_order` y, si aplica, `description`.  |
| `GET /navigation/menus/:menuId/items/:menuItemId`          | Consultar la asignación específica.                                                                     |
| `PATCH /navigation/menus/:menuId/items/:menuItemId`        | Cambiar propiedades propias del vínculo, como orden o descripción.                                      |
| `PATCH /navigation/menus/:menuId/items/:menuItemId/status` | Desactivar/reactivar solo el vínculo, sin desactivar el elemento global.                                |
| `GET /navigation/menu-items/:menuItemId/menus`             | Consultar todos los menús que reutilizan un elemento.                                                   |
| `PUT /navigation/menus/:menuId/items`                      | Reemplazar asignaciones de forma transaccional; recomendado para operaciones masivas de administración. |

El `GET /navigation/menus/:menuId/items` existente debe pasar a consultar la
tabla relacional y devolver los metadatos de asignación. `POST /navigation/menu-items`
debe crear un elemento independiente, sin `menu_id` ni `display_order`.

## Endpoints existentes afectados

### Navegación efectiva y perfil

- `GET /navigation/my-menu`
- `GET /navigation/user/:userId/menu`
- `GET /navigation/role/:roleId/menu`
- `GET /users/:id/menu-tree`
- `GET /users/:id/access-tree`
- `GET /users/:id/system-tree`

Todos construyen o contienen el menú visible, por lo que deben combinar
`RoleMenu` con las asignaciones activas de `menu_menu_items`, el menú activo y
el elemento activo.

### Administración de elementos y exportación

- `POST /navigation/menu-items`: dejará de recibir `menu_id` y orden.
- `GET /navigation/menus/:id/items`: resolverá asociaciones.
- `GET /navigation/menu-items/:id`: ya no puede presentar `menu_id` como
  propiedad del elemento.
- `PATCH /navigation/menu-items/:id`: editará atributos del elemento, no los
  del vínculo.
- `PATCH /navigation/menu-items/:id/order`: debe migrar a una ruta anidada por
  menú y elemento, porque el orden es por asociación.
- `PATCH /navigation/menu-items/:id/status`: seguirá desactivando el elemento
  global; se necesita el endpoint de estado de asociación para ocultarlo solo
  en un menú.
- `GET /navigation/export` y `GET /navigation/history`: exportar y auditar los
  nuevos vínculos.
- `PATCH /navigation/menus/:id`: un cambio de aplicación debe respetar las FKs
  compuestas o devolver un conflicto claro si las asociaciones no coinciden.

### Relaciones, diagramas y monitoreo

Las consultas del servicio compartido `CatalogRelationsService` usan
`menu_items.menu_id`; deben recorrer `menu_menu_items`. Esto afecta:

- Menús: `GET /menus/:id/relations`, `/menus/:id/diagram`.
- Roles: `GET /roles/:id/relations`, `/roles/:id/diagram`.
- Módulos: `GET /modules/:id/relations`, `/modules/:id/diagram`.
- Recursos: `GET /resources/:id/relations`, `/resources/:id/diagram`.
- Permisos: `GET /permissions/:id/relations`.
- Aplicaciones: `GET /applications/:id/relations`, `/applications/:id/diagram`.
- `GET /monitoring/catalogs/by-application`: definir y documentar por separado
  el conteo de elementos únicos y el de asignaciones menú-elemento; no contar
  un elemento reutilizado como varios elementos del catálogo.

`GET /menus/:id/users` debe revisarse además: su descripción promete usuarios
con visibilidad efectiva, pero hoy depende de `role_menus`; si esa definición
requiere que el menú tenga al menos un elemento activo, deberá comprobar
también `menu_menu_items` y `menu_items`.

Los endpoints `GET/POST/PUT/PATCH /roles/:id/menus` gestionan `role_menus`,
cuya relación rol-menú no cambia. No necesitan cambiar su contrato salvo que
se decida impedir asignar menús sin elementos activos. La asignación de roles
a perfiles tampoco cambia; sí cambia el menú que recibe el perfil.

## Archivos que deberá afectar la implementación del backend

1. `src/modules/navigation/entities/menu-item.entity.ts`: retirar `menuId` y,
   después del corte, `displayOrder`.
2. `src/modules/navigation/entities/menu-menu-item.entity.ts`: nueva entidad
   TypeORM para el vínculo.
3. `src/modules/navigation/navigation.module.ts`: registrar la nueva entidad.
4. `src/modules/navigation/navigation.service.ts`: creación independiente de
   elementos, CRUD de vínculos, consultas de navegación, orden, exportación y
   auditoría.
5. `src/modules/navigation/navigation.controller.ts`: endpoints para las
   asociaciones y actualización de las rutas actuales.
6. `src/modules/navigation/dto/create-menu-item.dto.ts` y
   `src/modules/navigation/dto/update-menu-item.dto.ts`: quitar campos de
   relación/orden del elemento.
7. Nuevos DTOs de crear, actualizar, consultar y responder la asociación
   `MenuMenuItem`.
8. `src/modules/navigation/dto/reorder-menu-item.dto.ts` y
   `src/modules/navigation/dto/menu-response.dto.ts`: mover el orden y ajustar
   la respuesta de navegación si se exponen metadatos del vínculo.
9. `src/modules/navigation/navigation.service.spec.ts` y pruebas de controller
   nuevas: cobertura de reutilización, orden independiente, soft delete y
   filtro de inactivos.
10. `src/modules/catalog-insights/catalog-relations.service.ts`,
    `src/modules/catalog-insights/diagram-builder.service.ts` y sus pruebas:
    reemplazar joins, sin duplicar nodos cuando un elemento se reutilice.
11. `src/modules/monitoring/services/monitoring-catalogs.service.ts` y su
    prueba, además de `src/modules/monitoring/dto/monitoring-response.dto.ts`:
    separar conteos de elementos y asociaciones.
12. `src/common/constants/audit-entities.constant.ts`,
    `src/common/constants/audit-actions.constant.ts` y
    `src/common/services/audit-log.service.ts`: definir la entidad y eventos
    de asignación/reactivación/desactivación.
13. `src/common/dto/catalog-relations-response.dto.ts` y
    `src/common/dto/catalog-api-examples.ts` si la respuesta de relaciones
    expone metadatos del vínculo.
14. `src/modules/roles/roles.service.ts` y
    `src/modules/roles/roles.controller.ts` solo si se acuerda validar que un
    menú asignado al rol tenga al menos un elemento activo; de otro modo,
    `RoleMenu` permanece intacto.
15. La migración de contracción de Supabase, después de desplegar y verificar
    el nuevo backend.
16. `src/modules/users/users.controller.ts` y pruebas de árbol de usuario si
    se actualiza la documentación o el contrato de
    `GET /users/:id/menu-tree`, `/users/:id/access-tree` o
    `/users/:id/system-tree`; la resolución efectiva seguirá delegada a
    `NavigationService`.

## Riesgos, mitigación y recomendaciones

| Riesgo                                                                                       | Mitigación                                                                                               |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Eliminar `menu_id` antes del backend nuevo rompe endpoints y árboles de usuarios.            | Despliegue expand-contract; retirar columnas en una liberación posterior.                                |
| Usar el `active` equivocado oculta un elemento en todos sus menús o deja un vínculo visible. | Mantener estado global del elemento y estado por vínculo; filtrar ambos.                                 |
| Órdenes repetidos al reutilizar un elemento o durante actualizaciones concurrentes.          | Guardar el orden en la relación y protegerlo con índice único parcial; actualizar en transacción.        |
| Asociación entre aplicaciones.                                                               | FKs compuestas con `application_id`; el preflight aborta ante inconsistencias.                           |
| Cambios en `description` quedan obsoletos.                                                   | Tratarla como snapshot opcional o derivar la etiqueta desde los nombres actuales.                        |
| Cachés de árbol no reflejan nuevas asociaciones.                                             | Incrementar la revisión global en INSERT/UPDATE/DELETE/TRUNCATE y probar invalidación.                   |
| Diferencia entre historial de migraciones remoto y archivos locales.                         | Conciliar primero el historial; no aplicar `db push` hasta establecer qué cambios ya están desplegados.  |
| Pérdida de trazabilidad en soft delete o bulk replace.                                       | No borrar físicamente; guardar actor/IP/fechas y emitir audit events con identificadores de ambos lados. |

**Recomendación:** aprobar primero el contrato de `display_order`, el significado
de `description` y la política para menús sin elementos activos. Implementar la
fase expand, actualizar APIs y pruebas, y retirar las columnas antiguas solo
tras comprobar los consumidores y el historial de migraciones de cada ambiente.
