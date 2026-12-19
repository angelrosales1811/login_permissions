# Endpoints cuyas respuestas contienen fecha u hora

Inventario de respuestas HTTP inspeccionadas en el código del proyecto. Las
rutas se expresan relativas al prefijo global `/api/v1`; por ejemplo,
`GET /sessions` corresponde a `GET /api/v1/sessions`.

Se incluyen campos de fecha/hora explícitos en JSON y valores incluidos en
exportaciones. Los filtros de fecha recibidos por query string no cuentan si la
respuesta no devuelve una fecha.

## Convenciones de representación

- Las propiedades `Date` de las entidades y relaciones se serializan como
  cadenas ISO-8601 en UTC, normalmente con sufijo `Z`, por ejemplo
  `2026-11-30T16:00:00.000Z`. El nombre del campo depende del recurso:
  `created_at`, `updated_at`, `login_at`, etc.
- Los endpoints de Monitoring convierten las fechas a texto legible en la zona
  `America/Mexico_City`, por ejemplo `3 de diciembre de 2026 a las 14:51 horas`.
- El árbol de sistema devuelve `generatedAt` en ISO-8601. Su exportación TXT
  solo presenta ese dato en modo `extendido`.
- La introspección devuelve `exp` como segundos Unix. Las respuestas que
  incluyen JWT (`accessToken` o `refreshToken`) contienen los claims de tiempo
  `iat` y `exp` dentro del token; no son propiedades JSON de primer nivel.

## Endpoints inventariados

### 1. Autenticación

1. `POST /auth/login`, `POST /auth/google/callback` y `POST /auth/refresh`:
   los JWT incluidos en la respuesta llevan claims `iat` y `exp` codificados
   como segundos Unix.
2. `POST /auth/token/introspect`: propiedad `exp`, en segundos Unix; el valor
   es `0` cuando el token no está activo.

### 2. Perfiles, sesiones y árbol de sistema

3. `GET /users/:id`: `created_at` y `updated_at` del perfil, además de esos
   campos en cada elemento de `roles[]`.
4. `PATCH /users/:id` y `PATCH /users/:id/status`: `created_at` y `updated_at`
   del perfil devuelto.
5. `GET /users/:id/roles`, `POST /users/:id/roles` y
   `PATCH /users/:id/roles/:roleId/status`: `created_at` y `updated_at` de la
   relación usuario-rol.
6. `GET /sessions`, `GET /sessions/active`, `GET /sessions/me`,
   `GET /sessions/:id` y `GET /users/:id/sessions`: `login_at` y, cuando
   existe, `logout_at`.
7. `GET /users/:id/system-tree`: `generatedAt` en ISO-8601.
8. `GET /users/:id/system-tree/export/txt/extendido`: el texto del archivo
   contiene `Generated At` en ISO-8601. Los modos `simplificado` y `compacto`
   no incluyen ese campo.

### 3. Catálogos

Los siguientes endpoints devuelven entidades con `created_at` y `updated_at`
(los valores pueden ser nulos según el registro):

9. Aplicaciones: `POST /applications`, `GET /applications`,
   `GET /applications/:id`, `PATCH /applications/:id` y
   `PATCH /applications/:id/status`.
10. Módulos: `POST /modules`, `GET /modules`, `GET /modules/:id`,
    `PATCH /modules/:id` y `PATCH /modules/:id/status`.
11. Recursos: `POST /resources`, `GET /resources`, `GET /resources/:id`,
    `PATCH /resources/:id` y `PATCH /resources/:id/status`.
12. Permisos: `POST /permissions`, `GET /permissions`, `GET /permissions/:id`,
    `PATCH /permissions/:id` y `PATCH /permissions/:id/status`.
13. Roles: `POST /roles`, `GET /roles`, `GET /roles/:id`, `PUT /roles/:id`,
    `PATCH /roles/:id` y `PATCH /roles/:id/status`.

### 4. Relaciones RBAC

14. Recursos asociados a módulos: `GET /modules/:id/resources`,
    `POST /modules/:id/resources` y
    `PATCH /modules/:id/resources/:resourceId/status`.
15. Permisos asociados a roles: `GET /roles/:id/permissions`,
    `POST /roles/:id/permissions` y
    `PATCH /roles/:id/permissions/:resourceId/status`.
16. Menús asociados a roles: `GET /roles/:id/menus`,
    `POST /roles/:id/menus` y
    `PATCH /roles/:id/menus/:menuId/status`.
17. Módulos asociados a roles: `GET /roles/:id/modules`,
    `POST /roles/:id/modules` y
    `PATCH /roles/:id/modules/:moduleId/status`.
18. Roles asociados a usuarios: `GET /users/:id/roles`,
    `POST /users/:id/roles` y
    `PATCH /users/:id/roles/:roleId/status`.

Las respuestas de estas relaciones incluyen `created_at` y `updated_at`.
Las operaciones `PUT` de reemplazo de relaciones no se incluyen porque sus
servicios no devuelven un cuerpo con las entidades modificadas.

### 5. Navegación

19. Menús: `POST /navigation/menus`, `GET /navigation/menus`,
    `GET /navigation/menus/:id`, `PATCH /navigation/menus/:id` y
    `PATCH /navigation/menus/:id/status`; incluyen `created_at` y
    `updated_at`.
20. Asociaciones menú-elemento:
    `POST /navigation/menu-menu-items`,
    `GET /navigation/menus/:menuId/items/:menuItemId`,
    `PATCH /navigation/menus/:menuId/items/:menuItemId`,
    `PATCH /navigation/menus/:menuId/items/:menuItemId/status`,
    `GET /navigation/menu-items/:menuItemId/menus` y
    `PUT /navigation/menus/:menuId/items`; incluyen `created_at` y
    `updated_at`.
21. Elementos de menú:
    `POST /navigation/menu-items`,
    `GET /navigation/menus/:id/items`,
    `GET /navigation/menu-items/:id`,
    `PATCH /navigation/menu-items/:id` y
    `PATCH /navigation/menu-items/:id/status`; incluyen `created_at` y
    `updated_at`.
22. `PATCH /navigation/menu-items/:id/order` (ruta legacy): devuelve la
    asociación menú-elemento, con `created_at` y `updated_at`.
23. `GET /navigation/history`: los elementos de auditoría contienen
    `created_at`.
24. `GET /navigation/export`: la respuesta JSON contiene fechas en los
    menús, elementos y asociaciones exportados. La respuesta para
    `format=csv` también incluye asociaciones menú-elemento con sus fechas.

#### Filtros de exportación de navegación

`startDate`, `endDate` y `user_id` son opcionales y se pueden combinar.
Se aplican independientemente a `menus`, `menuItems`,
`menuItemAssociations` y `roleMenus`: las fechas filtran `created_at` y
`user_id` filtra el UUID de `created_by`. Por tanto, una asociación puede
aparecer sin su menú o elemento relacionado. Sin filtros se conserva la
exportación completa. Los formatos `json` (predeterminado) y `csv` conservan
su estructura actual.

Las fechas son UTC: `startDate` es inclusivo; `endDate` incluye el día
completo si se envía como `YYYY-MM-DD` y es exclusivo si se envía como
instante ISO 8601 terminado en `Z`. Las fechas inválidas, los rangos invertidos
y los UUID inválidos producen HTTP 400. La ruta requiere autenticación y
permiso de lectura de navegación.

Ejemplos:

- Sin filtros: `GET https://login-permissions.vercel.app/api/v1/navigation/export`
- Inicio: `GET https://login-permissions.vercel.app/api/v1/navigation/export?startDate=2026-12-01`
- Fin: `GET https://login-permissions.vercel.app/api/v1/navigation/export?endDate=2026-12-31`
- Usuario: `GET https://login-permissions.vercel.app/api/v1/navigation/export?user_id=123e4567-e89b-42d3-a456-426614174000`
- Combinados y CSV: `GET https://login-permissions.vercel.app/api/v1/navigation/export?format=csv&startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000`

### 6. Auditoría

25. `GET /audit/rbac`: `items[].createdAt`.
26. `GET /audit/rbac/entity/:entity/:id` y
    `GET /audit/rbac/entity/:entity`: `createdAt` en cada evento.
27. `GET /audit/history`: `items[].created_at` en la respuesta actual, que
    devuelve entidades `AuditLog` sin mapear.
28. `GET /audit/access-history` y `GET /audit/entity/:entity/:id`:
    `created_at`.

### 7. Monitoring

Todos los campos de fecha de esta sección se devuelven como texto local de
Ciudad de México:

29. `GET /monitoring/dashboard`: `generatedAt`.
30. `GET /monitoring/users/active`, `GET /monitoring/users/top` y
    `GET /monitoring/users/inactive`: `generatedAt` e `items[].lastAccess`;
    `lastAccess` puede ser `null`.
31. `GET /monitoring/catalogs/by-application` y
    `GET /monitoring/catalogs/orphans`: `generatedAt`.
32. `GET /monitoring/catalogs/top-used` y
    `GET /monitoring/applications/top-used`: `generatedAt` e
    `items[].lastAccess`.
33. `GET /monitoring/catalogs/recent`: `generatedAt` e
    `items[].createdAt`.

La conversión de Monitoring y sus formatos se describen también en
[`MONITORING-FORMATO-FECHA-CDMX.md`](./MONITORING-FORMATO-FECHA-CDMX.md).

## Rutas revisadas que no se listan

No se incluyen respuestas que solo reciben fechas como filtros, respuestas de
estadísticas sin marcas de tiempo, árboles/diagramas que proyectan únicamente
datos funcionales, ni endpoints que devuelven mensajes o resultados sin fecha.
Los campos de expiración embebidos en JWT se detallan por separado porque no
aparecen como propiedades JSON legibles sin decodificar el token.
