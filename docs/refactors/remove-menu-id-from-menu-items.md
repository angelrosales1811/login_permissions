# Refactor: retirar `menu_id` de `menu_items`

> Seguimiento posterior: este informe conserva el resultado histórico de la
> eliminación de `menu_id`. El esquema vigente también excluye
> `menu_items.display_order`; su implementación actual está en
> [el informe de retiro del orden](./remove-display-order-from-menu-items.md).

## Diagnóstico

`MenuItemEntity` todavía mapeaba `menu_id` como columna nullable y oculta. La
base ya no contiene esa columna, por lo que cualquier INSERT/UPDATE de TypeORM
podía referenciar una columna inexistente. Además, el historial de navegación
filtraba campos legacy de snapshots de Menu Item, el contrato de asociación
dependía del menú en la ruta y la migración existente solo había hecho nullable
la columna, sin cerrar la transición.

## Causa raíz

La migración de expansión creó `menu_menu_items`, pero la contracción quedó
pendiente. El mapeo de entidad y las notas de despliegue no se actualizaron al
modelo final. La asociación estaba implementada, pero sobrevivía una
dependencia física y de auditoría en el código de Menu Item.

## Archivos modificados

- `src/modules/navigation/entities/menu-item.entity.ts`
- `src/modules/navigation/entities/menu-item.entity.spec.ts`
- `src/modules/navigation/dto/create-menu-item.dto.ts`
- `src/modules/navigation/dto/create-menu-item.dto.spec.ts`
- `src/modules/navigation/dto/create-menu-menu-item.dto.ts`
- `src/modules/navigation/dto/create-menu-menu-item.dto.spec.ts` (nuevo)
- `src/modules/navigation/dto/menu-item-response.dto.ts` (nuevo)
- `src/modules/navigation/navigation.service.ts`
- `src/modules/navigation/navigation.service.spec.ts`
- `src/modules/navigation/menu-menu-items.service.ts`
- `src/modules/navigation/menu-menu-items.service.spec.ts`
- `src/modules/navigation/navigation.controller.ts`
- `supabase/migrations/20261207060525_phase_1_1_drop_menu_item_legacy_columns.sql` (nuevo)
- `supabase/tests/phase_1_1_menu_items_without_menu_id.sql` (nuevo)
- `docs/database/Supabase Snippet Base Completa.csv`
- `docs/FASE-0.9.md`
- `docs/ANALISIS-RELACION-MENU-MENU-ITEMS.md`
- `docs/ENDPOINTS-RESPUESTAS-FECHA-HORA.md`

## Cambios realizados

- Se eliminó `menuId` y el mapeo `@Column({ name: 'menu_id' })` de
  `MenuItemEntity`. El orden del item fue retirado posteriormente; hoy el
  orden visual se almacena solo en `menus` y `menu_menu_items`.
- Se mantuvo la asociación en `MenuMenuItemEntity`/`menu_menu_items`. `menu_id`
  aparece en el contrato de asociación, no en los DTOs de crear o actualizar
  Menu Items.
- Se agregó `MenuItemResponseDto` y se actualizaron las respuestas y ejemplos
  Swagger para Menu Items.
- `POST /navigation/menu-items` crea un item independiente, sin campos de
  asociación ni de orden.
- El vínculo se crea mediante `POST /navigation/menu-menu-items` con
  `menu_id` y `menu_item_id`. Si no se especifica `display_order`, el servicio
  asigna el siguiente orden disponible al vínculo.
- Se retiró el saneamiento retroactivo de snapshots de auditoría para campos
  legacy de Menu Item.
- Se agregó una migración de contracción que elimina constraint, índices y
  columna `menu_items.menu_id`, sin modificar las migraciones históricas.
- Se actualizó el snapshot de esquema para omitir `menu_items.menu_id` y se
  añadieron notas que distinguen el estado histórico del estado vigente.

## Validaciones ejecutadas

- `npm run build`: correcto.
- Pruebas focalizadas de navegación: 5 suites, 24 pruebas correctas.
- SQL TypeORM generado en esa refactorización: incluía entonces
  `display_order` y excluía `menu_id`. Ese resultado quedó supersedido por la
  retirada posterior de `display_order`.
- Generación OpenAPI en memoria: correcta. El schema de `CreateMenuItemDto`
  no contiene `menu_id`; el endpoint
  `/navigation/menu-menu-items` y su DTO de asociación aparecen en el
  documento.
- ESLint sobre los archivos TypeScript modificados: correcto.
- Suite unitaria completa: 29 suites y 153 pruebas correctas; 3 suites fallaron
  por problemas ajenos a este cambio:
  - `catalog-insights.controllers.spec.ts`: esperaba 401 y recibió 404.
  - `menus-catalog.controller.spec.ts`: invoca métodos ausentes en
    `MenusCatalogController`.
  - `sessions.controller.spec.ts`: falta registrar
    `SystemTreeTxtExporterService` en el módulo de prueba.
- E2E: una prueba falló porque esperaba `Hello World!` y la ruta `/` devuelve
  la página HTML de la API; el proceso también reportó una conexión de base de
  datos terminada.
- ESLint global reporta errores previos en archivos no modificados. No se aplicó
  `--fix` global para evitar cambios no relacionados.
- La prueba SQL de migración no se ejecutó contra una base; la migración no se
  aplicó a ningún entorno.

## Riesgos identificados

- La migración debe aplicarse en cada base que aún conserve `menu_items.menu_id`.
  No se aplicó automáticamente.
- El endpoint de creación de asociación ahora usa el contrato
  `/navigation/menu-menu-items`; los clientes deben enviar `menu_id` en ese
  payload, en vez de incluirlo en un Menu Item o depender de la ruta anidada
  anterior.
- Las migraciones anteriores y documentos históricos todavía mencionan la
  columna para reconstruir el estado anterior y ejecutar el backfill. No son
  dependencias del runtime actual.
- El cálculo de orden predeterminado no sustituye la restricción única de la
  base para escrituras concurrentes.

## Resultado final

El mapeo TypeORM y los contratos de Menu Item ya no dependen de
`menu_items.menu_id`; la relación Menu ↔ MenuItem se gestiona mediante
`menu_menu_items`. La búsqueda del runtime confirma que los usos restantes de
`menu_id` en código fuente pertenecen a la entidad puente o a relaciones
distintas, no a `menu_items`.
