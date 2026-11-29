# Subfase 0.1.1 - Matriz de cobertura

**Alcance:** endpoints existentes de Applications, Roles, Modules, Resources, Permissions, Menus, MenuItems y Users.

**Prefijo global:** `/api/v1`

## Leyenda

- **Cubierto:** operación implementada y expuesta por un controlador registrado.
- **Parcial:** operación disponible con limitaciones o sin completar.
- **Ausente:** operación esperada que no fue encontrada.

| Entidad | Crear | Listar | Consultar por ID | Actualizar | Estado soft-delete | Relaciones/asignaciones | Cobertura |
|---|---|---|---|---|---|---|---|
| Applications | `POST /applications` | `GET /applications` | `GET /applications/:id` | `PATCH /applications/:id` | `PATCH /applications/:id/status` | N/A | Cubierto |
| Roles | `POST /roles` | `GET /roles` | `GET /roles/:id` | `PATCH /roles/:id` | `PATCH /roles/:id/status` | Módulos y permisos: asignación incremental, `PATCH .../status`, reemplazo diferencial e impacto previo | Cubierto |
| Modules | `POST /modules` | `GET /modules` | `GET /modules/:id` | `PATCH /modules/:id` | `PATCH /modules/:id/status` | Recursos: asignación incremental, `PATCH .../status`, reemplazo diferencial e impacto previo | Cubierto |
| Resources | `POST /resources` | `GET /resources` | `GET /resources/:id` | `PATCH /resources/:id` | `PATCH /resources/:id/status` | Asociaciones gestionadas desde Modules | Cubierto |
| Permissions | `POST /permissions` | `GET /permissions` | `GET /permissions/:id` | `PATCH /permissions/:id` | `PATCH /permissions/:id/status` | Permisos efectivos y reconstrucción de cache | Cubierto |
| Menus | `POST /navigation/menus` | `GET /navigation/menus` | `GET /navigation/menus/:id` | `PATCH /navigation/menus/:id` | `PATCH /navigation/menus/:id/status` | Items, simulaciones y exportación | Cubierto |
| MenuItems | `POST /navigation/menu-items` | `GET /navigation/menus/:id/items` | `GET /navigation/menu-items/:id` | `PATCH /navigation/menu-items/:id` | `PATCH /navigation/menu-items/:id/status` | Reordenar y gestionar permisos asociados | Cubierto |
| Users | `POST /users` (reservado; aprovisionamiento automático) | `GET /users` | `GET /users/:id` | `PATCH /users/:id` | `PATCH /users/:id/status` | Roles: asignación incremental, `PATCH .../status`, reemplazo diferencial e impacto previo | Cubierto según ADR-008 |

## Fases transversales de catálogos

| Fase | Entidades y rutas | Estado |
|---|---|---|
| FASE 0.2.2 — Consulta de relaciones | `GET /applications/:id/relations`, `/roles/:id/relations`, `/modules/:id/relations`, `/resources/:id/relations`, `/permissions/:id/relations`, `/menus/:id/relations` | Completada |
| FASE 0.2.3 — Usuarios relacionados | `GET /applications/:id/users`, `/roles/:id/users`, `/menus/:id/users` | Completada |
| FASE 0.7 — Diagramación base (capa API) | `GET /applications/:id/diagram`, `/roles/:id/diagram`, `/modules/:id/diagram`, `/resources/:id/diagram`, `/menus/:id/diagram` | Implementada |
| FASE 0.3 — Protección contra reemplazos accidentales | Asignación individual y estado para UserRoles, RoleModules, RolePermissions, ModuleResources y MenuPermissions; impactos previos en los cinco `PUT`; reemplazos diferenciales y auditoría | Completada |

## Cobertura adicional

| Grupo | Operaciones especializadas |
|---|---|
| Roles | Matriz RBAC global y por rol |
| Modules | Gestión completa de la relación módulo-recurso |
| Permissions | Cache health, permisos efectivos, rebuild por usuario y rebuild masivo |
| Navigation | Menú del usuario autenticado, simulación por usuario/rol, módulos efectivos por rol, historial y exportación |
| Users | Consulta individual con roles, estado y sesiones; asignación/reemplazo de roles y tres árboles de diagnóstico |
| Catálogos | Relaciones y diagramas agregados; usuarios relacionados para Applications, Roles y Menus |
| FASE 0.3 | `POST /users/:id/roles/impact`, `POST /roles/:id/modules/impact`, `POST /roles/:id/permissions/impact`, `POST /modules/:id/resources/impact`, `POST /menus/:id/permissions/impact`; asociación individual de permisos a MenuItems activos desde la ruta de Menu |

## Resultado

- **Cobertura alta:** Applications, Roles, Modules, Resources, Permissions y Navigation.
- **Cobertura con alcance restringido:** Users implementa consulta y actualización individual; creación administrativa permanece reservada y eliminación física está prohibida por decisión arquitectónica (ADR-008).
- **FASES 0.2.2 y 0.2.3:** completadas. **FASE 0.7:** capa API de diagramación implementada; la visualización gráfica queda a cargo del cliente.
- **FASE 0.3:** completada sin endpoints `DELETE`; relaciones omitidas por `PUT` se desactivan y se preservan históricamente conforme a ADR-001.
- **Registro y compilación:** el proyecto compila con `npm run build`.
