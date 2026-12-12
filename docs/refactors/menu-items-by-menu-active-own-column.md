# Análisis previo: `findMenuItems` y estado solo por `menu_items.active`

> Corrección posterior: el estado requerido para `GET /navigation/menus/:id/items`
> es el de la asociación `menu_menu_items.active`, no el del catálogo
> `menu_items.active`. Tanto el filtro como el campo `active` de la respuesta
> corresponden a la asociación; el estado del ítem no limita los resultados.
> Las secciones siguientes documentan el análisis inicial, ya sustituido.

## Situación actual
`NavigationService.findMenuItems` (la función vive en `navigation.service.ts`, no en `menu-menu-items.service.ts`) aplica el mismo `statusFilter` a `menu_menu_items.active` y a `menu_items.active`. Un Menu Item activo cuya relación esté inactiva (o viceversa) se oculta/aparece según la columna de la relación, mezclando estados de tablas distintas. Además no soporta `search` ni `applicationId` como `GET /navigation/menu-items`.

## Cambio
- El estado (`active` / `includeInactive`) se calcula únicamente con `menu_items.active`. La relación se consulta solo por `menuId` y aporta el orden (`displayOrder`).
- Se adoptan los parámetros de `MenuItemFilterDto`: `active`, `includeInactive`, `search` (nombre interno/visible, ILIKE escapado) y `applicationId` (si no coincide con la aplicación del menú retorna `[]`).
- Se conserva la validación de misma aplicación entre menú, relación e ítem (integridad, no estado) y el contrato homologado.
- Swagger: `@ApiQuery` de los cuatro parámetros y descripción actualizada. Sin archivos ni controllers nuevos.

## Riesgos
- Cambio de comportamiento: relaciones inactivas ya no ocultan ítems activos. Sin parámetros, el resultado es solo ítems activos.
