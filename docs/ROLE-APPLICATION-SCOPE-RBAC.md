# Role ownership by Application

## Modelo ER

```mermaid
erDiagram
    APPLICATIONS ||--o{ ROLES : owns
    APPLICATIONS ||--o{ MODULES : owns
    APPLICATIONS ||--o{ RESOURCES : owns
    APPLICATIONS ||--o{ MENUS : owns
    USERS ||--o{ USER_ROLES : assigned
    ROLES ||--o{ USER_ROLES : receives
    ROLES ||--o{ ROLE_MODULES : contains
    MODULES ||--o{ ROLE_MODULES : grants
    ROLES ||--o{ ROLE_PERMISSIONS : contains
    RESOURCES ||--o{ ROLE_PERMISSIONS : scopes
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : grants
    ROLES ||--o{ ROLE_MENUS : contains
    MENUS ||--o{ ROLE_MENUS : exposes

    APPLICATIONS {
        uuid id PK
        boolean active
    }
    ROLES {
        uuid id PK
        uuid application_id FK
        varchar internal_name
        varchar external_name
        boolean active
    }
    ROLE_MODULES {
        uuid role_id FK
        uuid module_id FK
        uuid application_id FK
        boolean active
    }
    ROLE_PERMISSIONS {
        uuid role_id FK
        uuid resource_id FK
        uuid permission_id FK
        uuid application_id FK
        boolean active
    }
    ROLE_MENUS {
        uuid role_id FK
        uuid menu_id FK
        uuid application_id FK
        boolean active
    }
```

`Role.application_id` is required and immutable after creation. Every role-module, role-permission and role-menu association must carry the same application as its role and target module/resource/menu. `Permission` itself has no `application_id`; the resource owns that scope. The service validates these rules for useful API errors, while database triggers enforce them for direct SQL writes.

## Diagrama RBAC

```mermaid
flowchart TD
    A[Application] --> R[Role]
    A --> M[Module]
    M --> RS[Resource]
    RS --> P[Permission]
    R -->|same application_id| RM[RoleModule]
    M --> RM
    R -->|same application_id| RP[RolePermission]
    RS --> RP
    P --> RP
    R -->|same application_id| RME[RoleMenu]
    MN[Menu] --> RME
    U[User] --> UR[UserRole]
    R --> UR
    UR --> PC[Permission cache]
    RP --> PC
    PC --> PG[PermissionsGuard]
```

## Flujo de creación de roles

1. El cliente selecciona una aplicación activa y consulta `GET /roles?applicationId=<uuid>`.
2. `POST /roles` exige `applicationId` UUID y la aplicación existente/activa.
3. La unicidad de `internal_name` y `external_name` se valida por aplicación, ignorando diferencias de mayúsculas; índices únicos repiten la garantía en PostgreSQL.
4. Se crea el rol activo. La aplicación propietaria no se puede cambiar mediante PUT/PATCH.
5. Las asignaciones de módulos, permisos y menús se aceptan solo si el elemento relacionado pertenece a la misma aplicación.
6. La aplicación no se puede desactivar mientras contenga roles activos; desactivar primero los roles.

## Flujo de autorización

1. JWT identifica usuario y permisos efectivos.
2. `PermissionsGuard` resuelve los permisos usando la aplicación/recurso/código declarados por endpoint.
3. La caché RBAC se reconstruye solo con roles activos y enlaces donde `role.application_id = role_permissions.application_id`.
4. Al desactivar/reactivar un rol, se reconstruye la caché de usuarios asignados.

Los valores `roles: string[]` de JWT y el antiguo `RolesGuard` comparan nombres globales y no expresan aplicación. No se encontraron rutas actuales con `@Roles(...)`; la autorización de endpoints existente utiliza `PermissionsGuard`. No usar roles por nombre como autorización multiaplicación nueva; cualquier futura adopción del guard debe incorporar identidad/scope de aplicación.

## Administración de sesiones

- `GET /sessions/me` requiere autenticación y devuelve únicamente las sesiones del usuario autenticado. Las listas generales, activas, estadísticas y el detalle requieren lectura sobre `app_aim/resource_iam_user_sessions` (`444`, `644`, `755` o `777`).
- `PATCH /sessions/:id/revoke` requiere `777` sobre ese recurso y no permite revocar la sesión actual. El cierre de sesión normal mantiene su flujo independiente.
- Los permisos se incorporan al JWT desde `permission_cache` al iniciar sesión o renovar el token. Después de cambiar asignaciones y actualizar la caché, puede ser necesario renovar el JWT y recargar la aplicación o iniciar sesión de nuevo para actualizar también el perfil usado por la interfaz.
- El borrador `database/migrations/DRAFT-user-sessions-resource.sql` no debe ejecutarse sin aprobación y respaldo. Incluye la estrategia de reversión; no asigna permisos ni modifica relaciones IAM.

## Contratos HTTP

| Operación | Contrato |
|---|---|
| `POST /roles` | `applicationId` requerido; devuelve el rol con `applicationId`. |
| `GET /roles` | Opcionales `applicationId`, `active`, `includeInactive`, `search`; activos por defecto. Conserva respuesta como array. |
| `GET /users/:id/roles` | Acepta `applicationId` para filtrar asignaciones del usuario por la aplicación propietaria del rol. `id` es la llave primaria de `user_roles`, `role_id` identifica el rol, `user_name` contiene el correo del perfil y `role_name` el nombre visible del rol. No incluye `internal_name` ni `external_name`. El mismo formato se utiliza en `roles` de `GET /users/:id`. |
| `GET /roles/:id/modules` | Devuelve asignaciones de `role_modules`: `id` es la llave primaria y `module_id` identifica el módulo. Agrega `role_name`, `module_name` y `application_name` de los registros vinculados; no incluye `internal_name` ni `external_name`. |
| `GET /roles/:id/menus` | Devuelve asignaciones de `role_menus`: `id` es la llave primaria de la asignación y `menu_id` identifica el menú. No incluye `internal_name` ni `external_name`. |
| `GET /roles/:id/permissions` | Devuelve asignaciones de `role_permissions`: `id` es la llave primaria y `permission_id` identifica el permiso. Conserva `permission_code` y agrega `resource_name`, `role_name` y `application_name` de los registros vinculados; no incluye `internal_name` ni `external_name`. |
| `GET /modules/:id/resources` | Devuelve asignaciones de `module_resources`: `id` es la llave primaria y `resource_id` identifica el recurso. Agrega `module_name` y `resource_name` de los registros vinculados; no incluye `internal_name` ni `external_name`. |
| `GET /navigation/menus/:id/items` | Devuelve `id` y `menu_item_id` de `menu_items`, `menu_id`, los nombres visibles `menu_name` y `menu_item_name`, y `description`, `display_order` y `active` de la asociación `menu_menu_items`. No incluye `internal_name`, `external_name` ni `nombre`. |
| `GET /roles/:id` | Acepta UUID y devuelve `applicationId`. |
| `PUT /roles/:id` | Alias de actualización compatible con DTO parcial; la aplicación propietaria no se puede cambiar. |
| `PATCH /roles/:id` | Conserva contrato existente; la aplicación propietaria no se puede cambiar. |
| `PATCH /roles/:id/status` | Soft delete/re-activación. No hay `DELETE` físico. |
| `GET /roles/permission-matrix?applicationId=...` | Filtro de aplicación opcional para la matriz consolidada. |

## Matriz de dependencias impactadas

| Área | Regla o cambio |
|---|---|
| Application / Role | FK restrictiva, ManyToOne unidireccional, aplicación activa al crear/reactivar y guard al desactivar Application. |
| Role DTO / API | UUID obligatorio al crear; filtro `applicationId`, `active` y `search`; respuesta añade `applicationId`; PUT y PATCH. |
| RoleModules / Module | Rechazo de módulo de otra aplicación y sincronización de `application_id` en reactivación/reemplazo. |
| RolePermissions / Resource / Permission | Rechazo de recurso de otra aplicación; permiso activo y existente; aplicación heredada del rol en SQL. |
| RoleMenus / Menu | Rechazo de menú de otra aplicación; `application_id` heredado del rol en SQL. |
| UserRoles / usuarios | Solo roles activos asignables; árbol de acceso agrupa roles bajo su aplicación propietaria. |
| Cache RBAC / PermissionTree | Caché filtra roles activos y aplicación consistente; invalidación existente sigue disparándose por cambios de relaciones/roles. |
| Auth / Guards / Decorators | `guest` se busca dentro de la aplicación IAM; `PermissionsGuard` conserva aislamiento; `RolesGuard` heredado no es app-scoped. |
| SQL / migración | Preflight de asociaciones; mapeo manual para roles sin asociaciones; abortar ante propiedad ambigua o duplicados normalizados; triggers y FK. |
| Pruebas | Unitarias de creación/validación/duplicados/asignaciones y script SQL transaccional para reglas en base de datos. |
| Documentación | Este diagrama y `IMPACTO-TECNICO-ROLE-APPLICATION-ID.md` describen modelo, riesgo, despliegue y rollback. |

## Ejecución y recuperación de migración

Revisar el preflight sobre una copia de la base destino antes de desplegar. La migración no selecciona una aplicación arbitraria: si un rol carece de módulos, recursos o menús, agregar su UUID/application UUID aprobados al bloque de mapeo temporal de la migración. Deben corregirse asociaciones cruzadas antes de reintentar. No eliminar `application_id` durante rollback; restaurar primero versión de aplicación y constraints según el plan del documento de impacto.
