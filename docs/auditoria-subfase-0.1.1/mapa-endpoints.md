# Subfase 0.1.1 - Mapa de endpoints

Todos los endpoints documentados a continuación quedan debajo de `/api/v1`.

## Applications

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/applications` | `IAM/APPLICATIONS/755` |
| GET | `/applications` | `IAM/APPLICATIONS/444` |
| GET | `/applications/:id` | `IAM/APPLICATIONS/444` |
| PATCH | `/applications/:id` | `IAM/APPLICATIONS/644` |
| PATCH | `/applications/:id/status` | `IAM/APPLICATIONS/777` |
| GET | `/applications/:id/relations` | `IAM/APPLICATIONS/444` |
| GET | `/applications/:id/users` | `IAM/APPLICATIONS/444` |
| GET | `/applications/:id/diagram` | `IAM/APPLICATIONS/444` |

## Roles

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/roles` | `IAM/ROLES/755` |
| GET | `/roles` | `IAM/ROLES/444` |
| GET | `/roles/permission-matrix` | `IAM/ROLES/444` |
| GET | `/roles/:id/permission-matrix` | `IAM/ROLES/444` |
| GET | `/roles/:id` | `IAM/ROLES/444` |
| PATCH | `/roles/:id` | `IAM/ROLES/644` |
| PATCH | `/roles/:id/status` | `IAM/ROLES/777` |
| GET | `/roles/:id/permissions` | `IAM/ROLES/444` |
| POST | `/roles/:id/permissions` | `IAM/ROLES/644` |
| PATCH | `/roles/:id/permissions/:resourceId/status` | `IAM/ROLES/777` |
| PUT | `/roles/:id/permissions` | `IAM/ROLES/644` |
| POST | `/roles/:id/permissions/impact` | `IAM/ROLES/644` |
| GET | `/roles/:id/modules` | `IAM/ROLES/444` |
| POST | `/roles/:id/modules` | `IAM/ROLES/644` |
| PATCH | `/roles/:id/modules/:moduleId/status` | `IAM/ROLES/777` |
| PUT | `/roles/:id/modules` | `IAM/ROLES/644` |
| POST | `/roles/:id/modules/impact` | `IAM/ROLES/644` |
| GET | `/roles/:id/relations` | `IAM/ROLES/444` |
| GET | `/roles/:id/users` | `IAM/ROLES/444` |
| GET | `/roles/:id/diagram` | `IAM/ROLES/444` |

## Modules

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/modules` | `IAM/MODULES/755` |
| GET | `/modules` | `IAM/MODULES/444` |
| GET | `/modules/:id` | `IAM/MODULES/444` |
| GET | `/modules/:id/resources` | `IAM/MODULES/444` |
| POST | `/modules/:id/resources` | `IAM/MODULES/755` |
| PATCH | `/modules/:id/resources/:resourceId/status` | `IAM/MODULES/777` |
| PUT | `/modules/:id/resources` | `IAM/MODULES/644` |
| POST | `/modules/:id/resources/impact` | `IAM/MODULES/644` |
| PATCH | `/modules/:id` | `IAM/MODULES/644` |
| PATCH | `/modules/:id/status` | `IAM/MODULES/777` |
| GET | `/modules/:id/relations` | `IAM/MODULES/444` |
| GET | `/modules/:id/diagram` | `IAM/MODULES/444` |

## Resources

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/resources` | `IAM/RESOURCES/755` |
| GET | `/resources` | `IAM/RESOURCES/444` |
| GET | `/resources/:id` | `IAM/RESOURCES/444` |
| PATCH | `/resources/:id` | `IAM/RESOURCES/644` |
| PATCH | `/resources/:id/status` | `IAM/RESOURCES/777` |
| GET | `/resources/:id/relations` | `IAM/RESOURCES/444` |
| GET | `/resources/:id/diagram` | `IAM/RESOURCES/444` |

## Permissions

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/permissions` | `IAM/PERMISSIONS/755` |
| GET | `/permissions` | `IAM/PERMISSIONS/444` |
| GET | `/permissions/cache-health` | `IAM/PERMISSIONS/444` |
| GET | `/permissions/effective` | JWT; sin permiso explícito |
| GET | `/permissions/:id` | `IAM/PERMISSIONS/444` |
| PATCH | `/permissions/:id` | `IAM/PERMISSIONS/644` |
| PATCH | `/permissions/:id/status` | `IAM/PERMISSIONS/777` |
| POST | `/permissions/cache/rebuild-user/:userId` | `IAM/PERMISSIONS/777` |
| POST | `/permissions/cache/rebuild-all` | `IAM/PERMISSIONS/777` |
| GET | `/permissions/:id/relations` | `IAM/PERMISSIONS/444` |

## Menus y MenuItems

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/navigation/menus` | `IAM/NAVIGATION/755` |
| GET | `/navigation/menus` | `IAM/NAVIGATION/444` |
| GET | `/navigation/menus/:id` | `IAM/NAVIGATION/444` |
| PATCH | `/navigation/menus/:id` | `IAM/NAVIGATION/644` |
| PATCH | `/navigation/menus/:id/status` | `IAM/NAVIGATION/777` |
| POST | `/navigation/menu-items` | `IAM/NAVIGATION/755` |
| POST | `/navigation/menu-permissions` | `IAM/NAVIGATION/755` |
| GET | `/navigation/menu-items/:id/permissions` | `IAM/NAVIGATION/444` |
| GET | `/navigation/menus/:id/items` | `IAM/NAVIGATION/444` |
| GET | `/navigation/menu-items/:id` | `IAM/NAVIGATION/444` |
| PATCH | `/navigation/menu-items/:id` | `IAM/NAVIGATION/644` |
| PATCH | `/navigation/menu-items/:id/order` | `IAM/NAVIGATION/644` |
| PATCH | `/navigation/menu-items/:id/status` | `IAM/NAVIGATION/777` |
| PUT | `/navigation/menu-items/:id/permissions` | `IAM/NAVIGATION/644` |
| PATCH | `/navigation/menu-permissions/:id/status` | `IAM/NAVIGATION/777` |

### Consultas y permisos top-level de Menus

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/menus/:id/relations` | `IAM/NAVIGATION/444` |
| GET | `/menus/:id/users` | `IAM/NAVIGATION/444` |
| GET | `/menus/:id/diagram` | `IAM/NAVIGATION/444` |
| POST | `/menus/:id/permissions` | `IAM/NAVIGATION/644` |
| PATCH | `/menus/:id/permissions/:permissionId/status` | `IAM/NAVIGATION/777` |
| POST | `/menus/:id/permissions/impact` | `IAM/NAVIGATION/644` |

## Navegación especializada

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/navigation/my-menu` | JWT; sin permiso explícito |
| GET | `/navigation/user/:userId/menu` | `IAM/NAVIGATION/444` |
| GET | `/navigation/role/:roleId/menu` | `IAM/NAVIGATION/444` |
| GET | `/navigation/role/:roleId/modules` | `IAM/NAVIGATION/444` |
| GET | `/navigation/history` | `IAM/NAVIGATION/444` |
| GET | `/navigation/export` | `IAM/NAVIGATION/444` |

## Users

| Método | Ruta | Permiso |
|---|---|---|
| POST | `/users` (reservado; responde 501) | `IAM/USERS/755` |
| GET | `/users` | `IAM/USERS/444` |
| GET | `/users/:id` | `IAM/USERS/444` |
| PATCH | `/users/:id` | `IAM/USERS/644` |
| PATCH | `/users/:id/status` | `IAM/USERS/777` |
| GET | `/users/:id/sessions` | `IAM/USERS/444` |
| PATCH | `/users/:id/revoke-all-sessions` | `IAM/USERS/777` |
| GET | `/users/:id/roles` | `IAM/USERS/444` |
| GET | `/users/:id/access-tree` | `IAM/USERS/444` |
| GET | `/users/:id/menu-tree` | `IAM/USERS/444` |
| GET | `/users/:id/system-tree` | `IAM/USERS/444` |
| POST | `/users/:id/roles` | `IAM/USERS/644` |
| PATCH | `/users/:id/roles/:roleId/status` | `IAM/USERS/777` |
| PUT | `/users/:id/roles` | `IAM/USERS/644` |
| POST | `/users/:id/roles/impact` | `IAM/USERS/644` |

`POST /users` queda reservado al aprovisionamiento administrativo futuro; el flujo actual crea usuarios durante la autenticación. No existe `DELETE /users/:id`; la baja se realiza mediante `PATCH /users/:id/status`.

Las rutas de consulta aceptan `?includeInactive=true`; por defecto excluyen registros y asociaciones inactivos. La lista completa de rutas transversales y el comportamiento de diagramación se documentan en `docs/roadmap-arquitectonico.md`.

Los cinco endpoints `POST .../impact` de reemplazo son de solo lectura y
calculan el impacto antes de los `PUT`. Los `PUT` aplican diferencias y
desactivan lógicamente solo las relaciones omitidas; ningún endpoint `DELETE`
se agrega para estas asociaciones.

## Sessions

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/sessions` | `IAM/USERS/444` |
| GET | `/sessions/active` | `IAM/USERS/444` |
| GET | `/sessions/stats` | `IAM/USERS/444` |
| GET | `/sessions/me` | JWT; solo sesiones propias |
| GET | `/sessions/:id` | `IAM/USERS/444` |
| PATCH | `/sessions/:id/revoke` | `IAM/USERS/777` |
