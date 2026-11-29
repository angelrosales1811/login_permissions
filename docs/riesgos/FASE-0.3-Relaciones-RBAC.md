# FASE 0.3 — Riesgos de relaciones RBAC

## Alcance

Este registro cubre `user_roles`, `role_modules`, `role_permissions`,
`module_resources` y `menu_permissions`, sus asignaciones incrementales,
reemplazos diferenciales, análisis de impacto y la migración de esquema de
FASE 0.3. La política normativa sigue siendo [ADR-001](../adr/ADR-001-Politica-Global-SoftDelete.md).

## Riesgos y mitigaciones

| Riesgo | Mitigación vigente | Consideración operativa |
|---|---|---|
| Una configuración de reemplazo omite relaciones por error | `POST .../impact` calcula diferencias y advertencias sin escribir; los `PUT` conservan relaciones iguales y desactivan solo las omitidas | Los clientes deben presentar el impacto y confirmar reemplazos con advertencias antes de invocar el `PUT` |
| Doble asignación concurrente | Los servicios son idempotentes y la migración agrega índices únicos sobre las claves de negocio, incluyendo relaciones inactivas | La migración se detendrá si ya existen duplicados; deben investigarse, no borrarse automáticamente |
| Rehabilitar una relación con entidades padre inactivas | La reactivación valida la vigencia de las entidades involucradas | Reactivar primero las entidades padre mediante sus rutas de estado |
| Cambios de permisos dejan una caché derivada desactualizada | UserRoles reconstruye la caché del usuario; RoleModules y RolePermissions reconstruyen los usuarios del rol afectado | No se ejecuta rebuild global. Las consultas de ModuleResources y MenuPermissions se resuelven desde las tablas fuente y no requieren invalidación de caché |
| Permisos de Menu aplicados con alcance inesperado | `/menus/:id/permissions` opera únicamente sobre MenuItems activos y el impacto enumera pares MenuItem-permiso afectados | Revisar el total de asociaciones mostrado por el endpoint de impacto |
| La estructura de auditoría existente no cumple el tipo UUID | La migración comprueba valores `updated_by` antes de convertirlos y falla explícitamente ante valores inválidos | Resolver los valores en el entorno de despliegue y volver a ejecutar la migración |
| Falla de auditoría o caché después de guardar una relación | Los servicios propagan errores; la repetición de asignaciones/estados es idempotente | La operación de datos puede haber persistido antes del error. Verificar el estado y reconciliar auditoría/caché antes de reintentar un reemplazo amplio |
| El contrato anterior `PUT` se interpreta como incremental | Se mantiene compatible como reemplazo total, documentando la lista como estado final y publicando rutas de impacto | Los consumidores deben usar las rutas `POST` individuales cuando pretendan agregar una relación sin reemplazar el conjunto |

## Controles arquitectónicos

- No se exponen rutas `DELETE` para estas relaciones.
- La desactivación y reactivación se realiza mediante `PATCH .../status` con
  `active: false` o `active: true`.
- Las filas históricas no se eliminan ni se recrean para reactivar una relación.
- La migración no depura duplicados ni corrige valores inválidos de forma
  silenciosa; se detiene y requiere revisión.
- `permission_cache` es una proyección derivada y se reconstruye únicamente
  para usuarios/roles alcanzados por los cambios que la afectan.

## Migración

Aplicar
[`2026-11-29-phase-0.3-relationship-lifecycle.sql`](../database/migrations/2026-11-29-phase-0.3-relationship-lifecycle.sql)
con respaldo y revisión previa de duplicados y de valores no UUID en
`updated_by`. El script es transaccional, idempotente para columnas e índices y
no elimina registros.
