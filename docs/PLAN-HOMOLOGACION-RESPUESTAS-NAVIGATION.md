# Plan tecnico - Homologacion de respuestas de navegacion

## Alcance confirmado

El analisis verifico que el modulo de navegacion expone entidades y DTOs con tres
formas inconsistentes:

- `internalName` / `externalName` en las entidades de menus y Menu Items.
- `internal_name_item` / `external_name_item` en la resolucion de items asociados.
- `id`, `internalName` y `externalName` en respuestas personalizadas.

El esquema fisico de PostgreSQL y las propiedades internas de TypeORM no se modifican.

## Contrato de presentacion

Para entidades principales:

1. `id`
2. `internal_name`
3. `nombre`

Los demas atributos conservan su nombre actual de API, usando snake_case cuando ya
forman parte del contrato auditado.

Las respuestas de un item asociado a un menu utilizan el nombre principal:

```json
{
  "id": "uuid",
  "internal_name": "menu_item_ejemplo",
  "nombre": "Ejemplo"
}
```

No se devolvera simultaneamente `internalName`, `externalName`,
`internal_name_item` o `external_name_item`.

## Implementacion

- Agregar un mapper explicito para convertir entidades principales sin inferir
  relaciones por nombre de propiedad.
- Actualizar los DTOs Swagger de Menu y Menu Item.
- Mapear las respuestas publicas de navegacion en la capa de servicio.
- Conservar las entidades internas para consultas, auditoria y reglas de negocio.
- Actualizar los ejemplos Swagger y las pruebas unitarias afectadas.

## Validacion

- Construccion TypeScript.
- Prueba unitaria del modulo de navegacion.
- Revision de ausencia de aliases duplicados en las respuestas modificadas.
- No se modifican permisos, JWT, RBAC, navegacion dinamica, esquemas ni relaciones.
