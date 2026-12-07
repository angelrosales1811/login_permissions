# Refactor: retirar `display_order` de `menu_items`

## Diagnóstico

El esquema documentado en `docs/database/Supabase Snippet Base Completa.csv`
define `public.menu_items` con exactamente 14 columnas y no incluye
`display_order`. El orden visual pertenece a `menus.display_order` y a
`menu_menu_items.display_order`. Sin embargo, la entidad y contratos de Menu
Item todavía reflejaban el orden como un atributo propio, lo que podía hacer
que TypeORM emitiera consultas contra una columna inexistente.

## Causa raíz

La fase de expansión de la relación desacoplada copió inicialmente el orden
desde `menu_items` a `menu_menu_items`. La contracción que eliminó
`menu_items.menu_id` no había retirado también el antiguo mapeo de orden.
Como resultado, entidad, respuesta y servicio mezclaban datos del catálogo con
el orden específico de una asociación.

## Referencias encontradas

- En el runtime de navegación, `display_order` se conserva para `menus` y
  `menu_menu_items`; se retiró de `MenuItemEntity`, sus DTOs y la lógica de
  creación, actualización y respuesta de Menu Item.
- `findMenuItems()` continúa respetando el orden de las asociaciones, sin
  adjuntar `displayOrder` a los items retornados.
- Las migraciones históricas de expansión aún mencionan la antigua columna
  para construir/backfillear el esquema de esa época. No son consultas del
  runtime y se mantienen para poder reconstruir la historia de migraciones.
- Las notas de diseño históricas se identificaron como tales y enlazan a este
  estado vigente.

## Archivos modificados

- `src/modules/navigation/entities/menu-item.entity.ts`
- `src/modules/navigation/entities/menu-item.entity.spec.ts`
- `src/modules/navigation/dto/create-menu-item.dto.ts`
- `src/modules/navigation/dto/create-menu-item.dto.spec.ts`
- `src/modules/navigation/dto/menu-item-response.dto.ts`
- `src/modules/navigation/navigation.service.ts`
- `src/modules/navigation/navigation.service.spec.ts`
- `src/modules/navigation/navigation.controller.ts`
- `src/modules/navigation/menu-menu-items.service.ts`
- `src/modules/navigation/menu-menu-items.service.spec.ts`
- `src/modules/navigation/dto/create-menu-menu-item.dto.ts`
- `src/modules/navigation/dto/create-menu-menu-item.dto.spec.ts`
- `docs/database/Supabase Snippet Base Completa.csv`
- `docs/FASE-0.9.md`
- `docs/ANALISIS-RELACION-MENU-MENU-ITEMS.md`
- `docs/refactors/remove-menu-id-from-menu-items.md`
- `supabase/migrations/20261207062557_phase_1_2_remove_menu_item_display_order.sql`
- `supabase/tests/phase_1_2_menu_items_schema.sql`

## Cambios realizados

- `MenuItemEntity` representa únicamente las 14 columnas de `menu_items`;
  ya no declara `displayOrder` ni una relación con `Menu`.
- Los DTOs de crear, actualizar y responder Menu Item ya no exponen
  `display_order` ni `displayOrder`. Las respuestas de asociación sí conservan
  su orden.
- Crear y actualizar un item no asigna ni calcula orden. La lista de items
  toma su secuencia de `menu_menu_items.display_order`.
- Swagger documenta el orden únicamente en menús y asociaciones.
- El CSV ahora documenta los 14 campos de `menu_items` y los 13 campos de
  `menu_menu_items`, incluidos `description`, `application_id` y
  `display_order` en esta última.
- Se agregó una migración de contracción con
  `ALTER TABLE public.menu_items DROP COLUMN IF EXISTS display_order`.
- La prueba SQL verifica el conjunto de columnas de `menu_items` y las
  columnas requeridas de la tabla puente, incluido `id`.
- Las referencias en notas de expansión y migraciones antiguas se conservan
  como contexto histórico; la migración nueva elimina la columna del esquema
  final. No se aplicó la migración a una base de datos.

## Validaciones ejecutadas

- `npm run build`: correcto.
- Pruebas focalizadas de navegación: 5 suites, 24 pruebas correctas.
- ESLint sobre los archivos TypeScript modificados: correcto.
- Suite unitaria completa: 29 suites y 153 pruebas correctas; 3 suites fallan
  por problemas ajenos a este cambio:
  - `catalog-insights.controllers.spec.ts`: esperaba 401 y recibió 404.
  - `menus-catalog.controller.spec.ts`: llama a métodos ausentes en el
    controlador.
  - `sessions.controller.spec.ts`: falta registrar
    `SystemTreeTxtExporterService` en el módulo de prueba.
- E2E: una prueba falla porque espera `Hello World!` en `/`, que actualmente
  responde con la página HTML de la API. Durante el cierre de la prueba
  también terminó la conexión a la base configurada.
- ESLint global: reporta 22 errores y 1 warning en archivos no modificados;
  no se ejecutó autofix global.
- OpenAPI generado en memoria: 19 rutas de navegación. Los schemas de
  `CreateMenuItemDto`, `UpdateMenuItemDto` y `MenuItemResponseDto` no contienen
  campos de orden; `CreateMenuMenuItemDto` y `MenuMenuItemResponseDto`
  conservan el orden del vínculo.
- SQL TypeORM generado sin conexión a la base:

  ```sql
  INSERT INTO "public"."menu_items"("id", "internal_name", "external_name", "route", "icon", "active", "module_id", "application_id", "created_by", "created_at", "updated_by", "updated_at", "ip_creation", "ip_update")
  VALUES (DEFAULT, :orm_param_0, :orm_param_1, DEFAULT, DEFAULT, :orm_param_2, DEFAULT, :orm_param_3, DEFAULT, DEFAULT, DEFAULT, DEFAULT, DEFAULT, DEFAULT);
  ```

  El `SELECT` generado selecciona esas mismas 14 columnas. Ni el `INSERT` ni el
  `SELECT` incluyen `display_order` o `menu_id`.
- Validación del CSV: los registros tienen 19 campos y se encontraron
  exactamente 14 columnas para `menu_items` y 13 para `menu_menu_items`.
- La prueba SQL no se ejecutó contra PostgreSQL/Supabase; no se aplicó ninguna
  migración.

## Riesgos identificados

- La migración elimina permanentemente los valores de la columna retirada.
  Antes de aplicarla en cada entorno debe comprobarse que el orden existente
  ya fue transferido y validado en `menu_menu_items`.
- Debe desplegarse después de las versiones que consumen el orden desde la
  tabla puente; no es compatible con instancias antiguas que aún lean
  `menu_items.display_order`.
- Las migraciones de expansión históricas conservan referencias a la columna
  para backfill y reconstrucción del esquema anterior; no deben confundirse
  con el contrato final.

## Resultado final

`menu_items` queda alineada con el esquema documentado: carece de
`display_order` y `menu_id`. El orden visual se mantiene exclusivamente en
`menus` y `menu_menu_items`, y el runtime, los contratos de navegación, el
snapshot del esquema y OpenAPI reflejan esa separación.
