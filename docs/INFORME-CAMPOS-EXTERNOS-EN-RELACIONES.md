# Informe: ¿qué datos vienen de otras tablas en las 6 consultas de relaciones?

Fecha del análisis: 2026-12-14

## 1. La pregunta

> ¿Solo los campos que terminan en `_name` vienen de otras tablas, o hay otros campos "prestados" que no pertenecen a la tabla de la relación?

## 2. Respuesta corta

**No. Casi todos los `_name` vienen de otras tablas, pero hay un campo más que también es "prestado" y NO termina en `_name`:**

| Consulta | Campo prestado que no termina en `_name` |
|---|---|
| `/roles/:role_id/permissions` | **`permission_code`** (viene de la tabla de permisos) |

Además, hay un detalle importante sobre **`user_name`**: aunque termina en `_name`, en realidad muestra el **correo electrónico** del usuario.

En las otras 5 consultas, los únicos campos prestados son los que terminan en `_name`.

## 3. Cómo leer este informe (sin tecnicismos)

Imagina que una **relación** es una hoja de asignaciones, por ejemplo: *"a Juan se le dio el rol Administrador"*.
Esa hoja guarda solo **claves** (números de identificación largos), no nombres:

- clave de Juan, clave del rol Administrador, si está activa, quién la creó y cuándo.

Para que una persona vea *"Juan"* y *"Administrador"* en lugar de claves, el sistema **va a buscar el nombre a otra tabla** (la de usuarios, la de roles…) y lo **agrega a la respuesta**.

- **Campo propio** = viene guardado en la hoja de la relación.
- **Campo prestado (externo)** = el sistema lo busca en otra tabla y lo pega en la respuesta; no está guardado en la relación.

## 4. Resultado por consulta

### 4.1 `/users/:user_id/roles` — Roles de un usuario
Tabla de la relación: **user_roles**

| Campo | ¿De dónde viene? | Origen |
|---|---|---|
| id, user_id, role_id, active | Propio | Relación |
| created_by, created_at, updated_by, updated_at, ip_creation, ip_update (auditoría) | Propio | Relación |
| **user_name** | **Externo** | Correo (email) del usuario |
| **role_name** | **Externo** | Nombre visible del rol |

### 4.2 `/roles/:role_id/modules` — Módulos de un rol
Tabla de la relación: **role_modules**

| Campo | ¿De dónde viene? | Origen |
|---|---|---|
| id, role_id, module_id, application_id, active | Propio | Relación |
| Auditoría (created_*, updated_*, ip_*) | Propio | Relación |
| **role_name** | **Externo** | Nombre visible del rol |
| **module_name** | **Externo** | Nombre visible del módulo |
| **application_name** | **Externo** | Nombre de la aplicación |

### 4.3 `/modules/:module_id/resources` — Recursos de un módulo
Tabla de la relación: **module_resources**

| Campo | ¿De dónde viene? | Origen |
|---|---|---|
| id, module_id, resource_id, active | Propio | Relación |
| Auditoría (created_*, updated_*, ip_*) | Propio | Relación |
| **module_name** | **Externo** | Nombre visible del módulo |
| **resource_name** | **Externo** | Nombre visible del recurso |

### 4.4 `/roles/:role_id/permissions` — Permisos de un rol
Tabla de la relación: **role_permissions**

| Campo | ¿De dónde viene? | Origen |
|---|---|---|
| id, role_id, resource_id, permission_id, application_id, active | Propio | Relación |
| Auditoría (created_*, updated_*, ip_*) | Propio | Relación |
| **permission_code** | **Externo (¡no termina en _name!)** | Código del permiso (tabla de permisos) |
| **resource_name** | **Externo** | Nombre visible del recurso |
| **role_name** | **Externo** | Nombre visible del rol |
| **application_name** | **Externo** | Nombre de la aplicación |

### 4.5 `/roles/:role_id/menus` — Menús de un rol
Tabla de la relación: **role_menus**

| Campo | ¿De dónde viene? | Origen |
|---|---|---|
| id, role_id, menu_id, application_id, active | Propio | Relación |
| Auditoría (created_*, updated_*, ip_*) | Propio | Relación |
| **role_name** | **Externo** | Nombre visible del rol |
| **menu_name** | **Externo** | Nombre visible del menú |
| **application_name** | **Externo** | Nombre de la aplicación |

### 4.6 `/navigation/menus/:menu_id/items` — Elementos de un menú
Tabla de la relación: **menu_menu_items**

| Campo | ¿De dónde viene? | Origen |
|---|---|---|
| id, menu_id, menu_item_id, applicationId, display_order, description, active | Propio | Relación |
| Auditoría (created_*, updated_*, ip_*) | Propio | Relación (ajustado en esta revisión) |
| **menu_name** | **Externo** | Nombre visible del menú |
| **menu_item_name** | **Externo** | Nombre visible del elemento de menú |
| **application_name** | **Externo** | Nombre de la aplicación |

Esta es la consulta que ya quedó alineada con el criterio: *solo los `_name` son externos; todo lo demás es de la relación*. Antes mezclaba datos propios del elemento de menú (ruta, ícono, módulo, auditoría del elemento); eso ya se eliminó o se cambió a los datos de la relación.

## 5. Resumen general

| Consulta | Campos externos | ¿Todos terminan en `_name`? |
|---|---|---|
| Roles de un usuario | user_name, role_name | Sí (pero `user_name` es un correo) |
| Módulos de un rol | role_name, module_name, application_name | Sí |
| Recursos de un módulo | module_name, resource_name | Sí |
| Permisos de un rol | permission_code, resource_name, role_name, application_name | **No: `permission_code`** |
| Menús de un rol | role_name, menu_name, application_name | Sí |
| Elementos de un menú | menu_name, menu_item_name, application_name | Sí |

## 6. Hallazgos y recomendaciones

1. **`permission_code` es la única excepción de nombre.** Es externo pero no lleva el sufijo `_name`. Es un código (por ejemplo, "644"), no un nombre. Si se quiere una regla uniforme, puede conservarse como está (tiene sentido que sea "código") o documentarse como excepción.
2. **`user_name` muestra un correo.** Puede confundir a quien espere un nombre de persona. Opciones: dejarlo documentado o renombrarlo a `user_email` en una futura revisión (cambiaría el contrato de la consulta).
3. **Los campos de auditoría y las claves (`*_id`) siempre son propios de la relación** en las 6 consultas.
4. **Ninguna consulta mezcla otros datos externos** además de los listados arriba.

## 7. Cómo se verificó

Se revisó el código de cada consulta (servicio que arma la respuesta) y la definición de cada tabla de relación, comparando los campos guardados en la tabla contra los campos que aparecen en la respuesta. Todo campo de la respuesta que no existe en la tabla de la relación se marcó como externo.
