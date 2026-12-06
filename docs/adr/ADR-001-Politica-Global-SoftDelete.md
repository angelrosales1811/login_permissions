# ADR-001: Política Global de Estado y Soft Delete

- **Estado:** Aceptado
- **Fecha:** 2026-11-29

## Contexto

La auditoría de endpoints identificó diferencias en la documentación sobre el estado de las entidades y la eliminación física. La mayoría de los recursos ya utiliza operaciones `PATCH` de estado, pero no había una política global que definiera el comportamiento para toda la API pública.

## Problema

La falta de un estándar explícito puede producir estados gestionados de distintas maneras, eliminación física expuesta accidentalmente y pérdida de relaciones o antecedentes necesarios para auditoría. GAP-005 señala la falta de uniformidad en las convenciones de estado; GAP-006 plantea si la ausencia de `DELETE` para la navegación es intencional.

## Decisión

Se establece como estándar que todas las entidades funcionales del sistema utilizan `active:boolean` y que su activación o desactivación se realiza mediante el endpoint de estado correspondiente.

El alcance incluye:

- Applications
- Roles
- Modules
- Resources
- Permissions
- Menus
- MenuItems
- MenuPermissions
- Users
- UserRoles
- UserProfiles
- RoleModules
- RolePermissions
- ModuleResources
- Sessions

Las relaciones funcionales también forman parte de esta política. En
particular, `UserRoles`, `RoleModules`, `RolePermissions`, `ModuleResources` y
`MenuPermissions` conservan una fila histórica por clave de relación. No se
eliminan ni se vuelven a crear para cambiar su vigencia; se actualiza
`active:boolean` y su auditoría.

`active = true` indica que la entidad está activa; `active = false` indica que está desactivada. La desactivación conserva el registro y sus referencias.

`DELETE` no forma parte de la API pública. La eliminación física de entidades incluidas en este alcance solo podrá realizarse mediante procesos administrativos excepcionales, controlados y fuera de la API pública. Esos procesos deben contar con autorización, justificación documentada y evidencia auditable; no constituyen una operación ordinaria de gestión.

Como excepción más restrictiva para `Roles`, no se permite eliminación física
ni siquiera como operación ordinaria de base de datos. El rol se desactiva con
`active = false`; la base de datos rechaza `DELETE` directo.

Menus, MenuItems y MenuPermissions siguen la misma política que Applications, Roles, Modules, Resources, Permissions y Users, así como las demás entidades enumeradas en este ADR.

## Justificación

La política uniforme:

- Conserva el historial necesario para auditoría y revisión de cambios de acceso.
- Preserva referencias y relaciones, evitando pérdida de contexto o registros huérfanos.
- Distingue la vigencia operativa de la existencia histórica de una entidad.
- Mantiene un contrato consistente para clientes y módulos, incluidos los recursos de navegación y las asignaciones.
- Reserva la eliminación física para casos excepcionales que requieren control administrativo, sin exponerla como capacidad general de la API.

## Consecuencias

### Ventajas

- Los consumidores de la API cuentan con un mecanismo consistente para activar y desactivar entidades.
- Las entidades desactivadas y sus relaciones pueden conservarse para consultas históricas y auditoría.
- La ausencia de `DELETE` en la API pública reduce el riesgo de eliminación accidental o irreversible desde clientes.

### Riesgos

- Los registros desactivados permanecen almacenados, lo que puede incrementar el volumen de datos y requerir políticas de retención.
- Las consultas y verificaciones de autorización deben considerar `active`; omitir ese filtro puede mostrar entidades inactivas o conceder acceso indebidamente.
- La reactivación puede hacer vigente nuevamente una entidad cuyas relaciones o condiciones hayan cambiado, por lo que debe respetar las reglas de negocio y autorización.
- Los procesos administrativos de eliminación física pueden comprometer integridad o trazabilidad si no se autorizan, documentan y auditan adecuadamente.

### Efectos operativos

- Las lecturas funcionales y los flujos de autorización deben tratar las entidades inactivas como no vigentes.
- Cambiar `active` no elimina relaciones ni historial.
- La eliminación física excepcional debe ejecutarse fuera de la API pública y no debe implementarse como endpoint `DELETE`.
- Los cambios de estado deben respetar los controles de autorización y auditoría aplicables.
- Las asignaciones incrementales deben ser idempotentes y no crear una segunda
  fila para una clave de relación existente.
- Los `PUT` de reemplazo son compatibles como contrato de estado final, pero
  deben aplicar diferencias y desactivar lógicamente solo las relaciones
  omitidas. Las consultas de impacto son previas y no modifican datos.

## Convención de endpoints

La activación y desactivación se realiza con `PATCH /:id/status` en el recurso correspondiente. Para recursos anidados, se conserva el contexto de la relación, por ejemplo `PATCH /:id/permissions/:resourceId/status`.

El cuerpo de la solicitud contiene el booleano `active`:

```json
{
  "active": false
}
```

- `false` desactiva lógicamente la entidad.
- `true` la activa o reactiva, sujeto a las reglas del dominio.
- El endpoint cambia el estado y no elimina físicamente el registro.
- No se exponen endpoints `DELETE` en la API pública para las entidades de este ADR.

Para relaciones anidadas se conserva la clave de negocio de la asociación,
como `PATCH /roles/:id/modules/:moduleId/status` o
`PATCH /users/:id/roles/:roleId/status`. En RolePermissions, la ruta existente
usa `resourceId`, que identifica la relación por rol y recurso.

## Relación con GAP-005

GAP-005 identifica que la convención de soft delete mediante `PATCH .../status` no estaba documentada uniformemente, incluso para asignaciones. Este ADR establece `active:boolean` y `PATCH /:id/status` como estándar global y resuelve el hallazgo.

## Relación con GAP-006

GAP-006 pregunta si la ausencia de `DELETE` para Menus, MenuItems y MenuPermissions debe mantenerse para preservar la auditoría y la navegación histórica. Este ADR confirma que esa ausencia es intencional: dichos recursos siguen la política global y no exponen eliminación física mediante la API pública. El hallazgo queda resuelto; cualquier eliminación física excepcional queda restringida a procesos administrativos fuera de la API pública.

## Relación con FASE 0.3

FASE 0.3 implementa operaciones incrementales, reactivación y reemplazo
diferencial para relaciones RBAC sin alterar esta decisión. Los endpoints
`POST .../impact` son de solo lectura y los `PUT` conservados desactivan
relaciones omitidas mediante `active=false`; ninguno expone eliminación física.
