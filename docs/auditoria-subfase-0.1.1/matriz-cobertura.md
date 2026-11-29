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
| Roles | `POST /roles` | `GET /roles` | `GET /roles/:id` | `PATCH /roles/:id` | `PATCH /roles/:id/status` | Módulos y permisos: asignar, consultar, reemplazar y cambiar estado | Cubierto |
| Modules | `POST /modules` | `GET /modules` | `GET /modules/:id` | `PATCH /modules/:id` | `PATCH /modules/:id/status` | Recursos: asignar, consultar, reemplazar y cambiar estado | Cubierto |
| Resources | `POST /resources` | `GET /resources` | `GET /resources/:id` | `PATCH /resources/:id` | `PATCH /resources/:id/status` | Asociaciones gestionadas desde Modules | Cubierto |
| Permissions | `POST /permissions` | `GET /permissions` | `GET /permissions/:id` | `PATCH /permissions/:id` | `PATCH /permissions/:id/status` | Permisos efectivos y reconstrucción de cache | Cubierto |
| Menus | `POST /navigation/menus` | `GET /navigation/menus` | `GET /navigation/menus/:id` | `PATCH /navigation/menus/:id` | `PATCH /navigation/menus/:id/status` | Items, simulaciones y exportación | Cubierto |
| MenuItems | `POST /navigation/menu-items` | `GET /navigation/menus/:id/items` | `GET /navigation/menu-items/:id` | `PATCH /navigation/menu-items/:id` | `PATCH /navigation/menu-items/:id/status` | Reordenar y gestionar permisos asociados | Cubierto |
| Users | `POST /users` (reservado; aprovisionamiento automático) | `GET /users` | `GET /users/:id` | `PATCH /users/:id` | `PATCH /users/:id/status` | Roles, sesiones y árboles de acceso/navegación/sistema | Cubierto según ADR-008 |

## Cobertura adicional

| Grupo | Operaciones especializadas |
|---|---|
| Roles | Matriz RBAC global y por rol |
| Modules | Gestión completa de la relación módulo-recurso |
| Permissions | Cache health, permisos efectivos, rebuild por usuario y rebuild masivo |
| Navigation | Menú del usuario autenticado, simulación por usuario/rol, módulos efectivos por rol, historial y exportación |
| Users | Consulta individual con roles, estado y sesiones; asignación/reemplazo de roles y tres árboles de diagnóstico |

## Resultado

- **Cobertura alta:** Applications, Roles, Modules, Resources, Permissions y Navigation.
- **Cobertura con alcance restringido:** Users implementa consulta y actualización individual; creación administrativa permanece reservada y eliminación física está prohibida por decisión arquitectónica (ADR-008).
- **Registro y compilación:** el proyecto compila con `npm run build`.
