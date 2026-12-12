# Análisis previo: filtros de estado en `GET /navigation/menus/:id/items`

## Situación actual
- Controller (`navigation.controller.ts`): solo recibe `id` (UUID); sin `@Query`, sin `@ApiQuery`.
- Service (`NavigationService.findMenuItems`): fija `active: true` en la relación `menu_menu_items` y en `menu_items`. No es posible ver registros inactivos (soft delete, reactivación, auditoría).

## Patrón de referencia (`GET /navigation/menus`)
- `@Query() query: CatalogFilterDto` (`active`, `includeInactive`).
- Por defecto solo activos; `?active=false` solo inactivos; `?includeInactive=true` todos (prevalece sobre `active`).
- Documentación Swagger con `@ApiOperation` detallado, `@ApiResponse` y `@ApiQuery`.

## Cambio propuesto (sin archivos ni controllers nuevos)
1. Controller: añadir `@Query() query: CatalogFilterDto`, `@ApiQuery` para `active` e `includeInactive`, y descripción ampliada. Se conserva el `type: [MenuItemWithNamesResponseDto]`, el permiso `444` y `ParseUUIDPipe`.
2. Service: `findMenuItems(menuId, query?)` construye el filtro de estado con la misma lógica de `findMenus` y lo aplica tanto a la relación menú-item como al Menu Item.
3. Se mantienen: validación de existencia del menú, orden por `displayOrder ASC`, validación de misma aplicación y contrato homologado (`id`, `internal_name`, `nombre`).

## Compatibilidad y riesgos
- Sin parámetros el comportamiento es idéntico al actual (solo activos): sin ruptura.
- El estado se evalúa en relación e ítem de forma consistente; con `active=false` se listan solo pares inactivos en ambos lados (ítems cuya relación o ítem esté activo no aparecen). Para ver todo, usar `includeInactive=true`.
- Reutiliza `CatalogFilterDto`, ya validado globalmente.

## Validación
- Pruebas unitarias del service (`navigation.service.spec.ts`) y compilación `tsc`.
