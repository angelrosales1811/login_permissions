# Validación final — FASE 0.5 Optimización de rendimiento

**Actualización de evidencia:** 2026-12-01.

## Resumen ejecutivo

**Resultado: NO CERRAR FASE 0.5.**

La suite automatizada existente y el build pasan. La base contiene un snapshot
vigente y la lectura usa sus índices de clave primaria. Las pruebas HTTP
originales no se autenticaron; posteriormente se recibió evidencia aportada por
el usuario con cuerpos JSON de `access-tree`, `menu-tree` y `system-tree`, que
coinciden funcionalmente con el payload persistido. El adjunto no incluye
status HTTP, tiempos ni una segunda lectura del árbol. Tampoco se ejecutó el
cambio RBAC: los triggers eliminan filas de `security.permission_cache` y no se
completó el rebuild oficial. Siguen sin probarse la invalidación, la
regeneración, el fallback y una comparación independiente live-vs-snapshot.

La auditoría de índices encontró candidatos duplicados y claves foráneas sin
índice de soporte; no se crearon migraciones ni se modificaron índices.

## Ejecución y entorno

- **Fecha local:** 2026-11-30.
- **Ventana observada:** 22:23:11–22:32:49, zona `-06:00`.
- **Reloj de PostgreSQL:** `2026-12-01 04:24:47+00`, equivalente a
  `2026-11-30 22:24:47-06:00`.
- **Base consultada:** `postgres`, PostgreSQL `17.11`, rol SQL `postgres`,
  zona horaria `UTC`, tamaño reportado `13 MB`.
- **Entorno de API local:** `NODE_ENV=development`, puerto `3000`,
  `APP_NAME=SecurityRBACApi`, `APP_VERSION=1.0.0`; Swagger también declara
  versión `1.0.0`. `package.json` informa `0.0.1`.
- **Contexto del destino:** el proyecto Supabase conectado había sido
  identificado previamente como producción. El listener local respondió, pero
  no se verificó aquí que su conexión de aplicación use el mismo destino MCP.
- **Usuario candidato:** `abc97121-c050-4bbe-a6e1-b39ccb68da0b`, con los roles
  activos `ADMINISTRADOR`, `IAM_ADMIN` y `TESTER`. `TESTER` tiene un único
  usuario activo en el catálogo consultado.
- **Alcance de cambios:** no se ejecutó DML manual, migración ni cambio de
  código. Dos solicitudes exitosas de `GET /api/v1` sí dispararon el
  `AccessAuditInterceptor` y dejaron dos registros `ACCESS/UNKNOWN/GET` en
  `security.user_access_log`, observados a las `04:24:15.485374+00` y
  `04:32:18.436657+00`. Las solicitudes de árboles devolvieron 401 y no
  llegaron al `tap` de éxito del interceptor en esa ejecución. Después, el
  usuario aportó cuerpos JSON de las tres rutas, sin metadata HTTP que permita
  confirmar status o tiempos. No se alteraron filas RBAC ni snapshots. El
  documento es el archivo nuevo solicitado; se conservaron los demás cambios
  existentes del worktree.

## Evidencias SQL

### Snapshot y revisiones

La consulta inicial devolvió `snapshot_count = 1`. El snapshot ya existía antes
de invocar una ruta HTTP autenticada, por lo que su presencia no demuestra que
esta ejecución lo haya generado.

```sql
SELECT
    (SELECT count(*) FROM security.permission_tree_snapshots) AS snapshot_count,
    s.user_id,
    s.global_revision,
    s.user_revision,
    s.generated_at,
    g.revision AS current_global_revision,
    COALESCE(u.revision, 0) AS current_user_revision,
    s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0) AS revisions_current
FROM security.permission_tree_snapshots s
CROSS JOIN security.permission_tree_cache_state g
LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
WHERE g.singleton_id = 1;
```

Resultado observado:

| snapshot_count | user_id | global_revision | user_revision | generated_at (UTC) | revisión global actual | revisión usuario actual | vigente |
|---:|---|---:|---:|---|---:|---:|---|
| 1 | `abc97121-c050-4bbe-a6e1-b39ccb68da0b` | 1 | 0 | `2026-12-01 04:16:53.522338+00` | 1 | 0 | Sí |

El `generated_at` equivale a `2026-11-30 22:16:53.522338-06:00`. La misma
consulta, repetida después de las comprobaciones de solo lectura, devolvió el
mismo conteo, usuario, fecha y revisiones. No se observó regeneración en esta
ejecución.

### Auditoría de índices

Se consultó el catálogo completo de `pg_indexes` en `public` y `security`, y
`pg_stat_user_indexes` en todo el proyecto; la tabla siguiente resume los
índices/FKs de `user_roles`, `role_permissions`, `role_modules`,
`module_resources`, `menu_permissions` y `security.permission_cache`.
`stats_reset` fue `2026-10-02 17:54:14.04364+00`; `idx_scan` es acumulado desde
ese reset y no prueba por sí solo que un índice sea prescindible.

```sql
SELECT schemaname, tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname IN ('public', 'security');

SELECT relname, indexrelname, idx_scan
FROM pg_stat_user_indexes
ORDER BY idx_scan DESC;
```

La cobertura de FK se contrastó con `pg_constraint` y los advisors:

```sql
SELECT
    n.nspname AS schema_name,
    t.relname AS table_name,
    c.conname AS fk_name,
    pg_get_constraintdef(c.oid, true) AS fk_definition
FROM pg_constraint c
JOIN pg_class t ON t.oid = c.conrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE c.contype = 'f'
  AND n.nspname IN ('public', 'security')
  AND t.relname IN (
      'user_roles', 'role_permissions', 'role_modules',
      'module_resources', 'menu_permissions', 'permission_cache'
  )
ORDER BY n.nspname, t.relname, c.conname;
```

| Tabla | FK | Índice / `idx_scan` | Estado observado | Acción |
|---|---|---|---|---|
| `user_roles` | `user_id` | `user_roles_user_id_role_id_key` / 1284 | Correcto; cubre el prefijo `user_id` | Mantener |
| `user_roles` | `role_id` | No hay índice con `role_id` como primera clave; el índice compuesto empieza por `user_id` | Sin cobertura; advisor INFO | Medir consultas antes de proponer índice |
| `user_roles` | — | `user_roles_user_id_role_id_key` / 1284 y `uq_user_roles_user_role` / 5 | Par duplicado reportado | Reconciliar constraint/dependencias; no borrar en esta fase |
| `role_permissions` | `application_id` | `idx_role_permissions_application` / 1 | Correcto | Mantener y medir uso |
| `role_permissions` | `role_id` | `role_permissions_role_id_resource_id_key` / 69 | Prefijo cubierto | Mantener |
| `role_permissions` | — (par sobre `(role_id, resource_id)`) | `uq_role_permissions_role_resource` / 0 | Duplicado del índice de constraint anterior; no cubre `resource_id` como primera clave | Reconciliar constraint/dependencias; no borrar |
| `role_permissions` | `resource_id` | Ningún índice con `resource_id` como primera clave | Sin cobertura; advisor INFO | Medir consultas antes de proponer índice |
| `role_permissions` | `permission_id` | Ningún índice de soporte reportado | Sin cobertura; advisor INFO | Medir consultas antes de proponer índice |
| `role_modules` | `role_id` | `role_modules_role_id_module_id_key` / 148 | Prefijo cubierto | Mantener |
| `role_modules` | `application_id`, `module_id` | Sin índice con esas columnas como primera clave | Sin cobertura; advisor INFO | Medir consultas antes de proponer índices |
| `role_modules` | — | `uq_role_modules_role_module` / 0, duplicado del índice de constraint | Duplicado reportado | Reconciliar constraint/dependencias; no borrar |
| `module_resources` | `module_id` | `module_resources_module_id_resource_id_key` / 55 | Prefijo cubierto | Mantener |
| `module_resources` | `resource_id` | Ningún índice con `resource_id` como primera clave | Sin cobertura; advisor INFO | Medir consultas antes de proponer índice |
| `module_resources` | — | `uq_module_resources_module_resource` / 0, duplicado del índice de constraint | Duplicado reportado | Reconciliar constraint/dependencias; no borrar |
| `menu_permissions` | `application_id` | Sin índice de soporte reportado | Sin cobertura; advisor INFO | Medir consultas antes de proponer índice |
| `menu_permissions` | `menu_item_id` | `idx_menu_permissions_item` / 5; `uq_menu_permissions_item_permission` / 0 | Cobertura por prefijo; el índice único no registra escaneos | Conservar hasta revisar constraint y workload |
| `menu_permissions` | `permission_id` | `idx_menu_permissions_permission` / 113 | Correcto | Mantener |
| `menu_permissions` | — | `idx_menu_permissions_created_by` / 0 | Sin escaneos desde el reset; también advisor de índice no usado | No eliminar solo por `idx_scan=0` |
| `security.permission_cache` | `application_id` | `idx_permission_cache_application` / 4 | Correcto para la FK observada | Mantener |
| `security.permission_cache` | — | `idx_permission_cache_user` / 41; `idx_permission_cache_role` / 10; `idx_permission_cache_resource` / 5; índice único compuesto / 31 | Índices existentes con uso observado | Mantener; no se propusieron cambios |
| `security.permission_cache` | — | `permission_cache_pkey` / 0 | PK; cero escaneos no es motivo de retiro | Mantener |

Los advisors de rendimiento reportaron **9 FKs sin índice de cobertura**, **6
pares duplicados** y **9 índices sin uso**. De las FKs sin cobertura, siete
corresponden a las seis tablas solicitadas: `user_roles.role_id`,
`role_permissions.permission_id`, `role_permissions.resource_id`,
`role_modules.application_id`, `role_modules.module_id`,
`module_resources.resource_id` y `menu_permissions.application_id`. Las otras
dos son `menu_items.fk_menu_item_application` y
`security.user_access_log.fk_user_access_log_application`.

Los seis pares duplicados del advisor son los de `applications`,
`module_resources`, `modules`, `role_modules`, `role_permissions` y
`user_roles`. No se retiró ni creó ningún índice. Los hallazgos de advisor son
prioridades para medir y reconciliar, no evidencia suficiente para cambiar el
esquema.

### Seguridad de las tablas de snapshots

Se consultaron `pg_class`, `has_schema_privilege` y `has_table_privilege` para:

- `security.permission_tree_cache_state`
- `security.permission_tree_user_state`
- `security.permission_tree_snapshots`

En las tres tablas: `relrowsecurity = true`, `relforcerowsecurity = false`; los
roles `anon`, `authenticated` y `service_role` no tienen `USAGE` en el esquema
`security` ni privilegios de tabla de lectura/escritura.

La comprobación de catálogo y privilegios se hizo con:

```sql
SELECT
    table_schema,
    table_name,
    relrowsecurity AS rls_enabled,
    relforcerowsecurity AS rls_forced,
    has_schema_privilege('anon', table_schema, 'USAGE') AS anon_schema_usage,
    has_schema_privilege('authenticated', table_schema, 'USAGE')
      AS authenticated_schema_usage,
    has_schema_privilege('service_role', table_schema, 'USAGE')
      AS service_role_schema_usage,
    has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      AS anon_table_privilege,
    has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      AS authenticated_table_privilege,
    has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      AS service_role_table_privilege
FROM (VALUES
    ('security','permission_tree_cache_state'),
    ('security','permission_tree_user_state'),
    ('security','permission_tree_snapshots')
) AS v(table_schema, table_name)
JOIN pg_class c
  ON c.oid = to_regclass(format('%I.%I', v.table_schema, v.table_name));
```

Una petición `HEAD` al Data API con clave anónima y
`Accept-Profile: security` devolvió **HTTP 406**, consistente con que el esquema
`security` no está expuesto por PostgREST. No se leyó contenido de la tabla
mediante el Data API.

Los advisors también reportan RLS habilitado sin políticas en 18 tablas,
incluidas estas tres tablas internas; sin grants ni `USAGE` a los roles API,
esto no constituye acceso directo para esos roles. Además, el advisor reportó
`public.applications` con RLS deshabilitado (ERROR) y cinco funciones de
invalidación de caché con `search_path` mutable. Son hallazgos adicionales que
requieren evaluación del responsable de seguridad; no se modificaron.

## Evidencias HTTP

El listener local respondió **HTTP 200** en `GET /api/v1`. Para las tres rutas
de árboles, sin credenciales, se observaron:

| Ruta | Estado | Tiempo cliente |
|---|---:|---:|
| `GET /api/v1/users/abc97121-c050-4bbe-a6e1-b39ccb68da0b/access-tree` | 401 | 34 ms |
| `GET /api/v1/users/abc97121-c050-4bbe-a6e1-b39ccb68da0b/menu-tree` | 401 | 2 ms |
| `GET /api/v1/users/abc97121-c050-4bbe-a6e1-b39ccb68da0b/system-tree` | 401 | 1 ms |

Se comprobó el efecto del interceptor para las dos respuestas 200:

```sql
SELECT created_at, action, module_name, method
FROM security.user_access_log
WHERE endpoint = '/api/v1'
  AND method = 'GET'
  AND created_at >= TIMESTAMPTZ '2026-12-01 04:20:00+00'
ORDER BY created_at DESC
LIMIT 10;
```

Devolvió dos filas `ACCESS / UNKNOWN / GET`, a las `04:24:15.485374+00` y
`04:32:18.436657+00`. No se intentó borrar registros de auditoría.

Los 401 corresponden a la ejecución original sin una credencial aceptada; no
son tiempos de ejecución de los árboles. En una evidencia posterior aportada
por el usuario se recibieron cuerpos JSON de `access-tree`, `menu-tree` y
`system-tree`. El adjunto no contiene status HTTP, tiempos ni tamaño, así que
se registra el contenido como evidencia funcional, sin atribuirle HTTP 200 ni
mediciones.

Los cuerpos recibidos muestran el usuario objetivo, las aplicaciones CRM e IAM,
los tres roles esperados, tres módulos, dos recursos y los permisos `810` y
`400`; `menu-tree` devuelve `Administración General` y un elemento. El
`system-tree` agrega `generatedAt = 2026-12-01T16:23:57.346Z`. Los campos de
acceso/menús coinciden funcionalmente con la fila snapshot entregada en el
mismo material. Ese `generatedAt` pertenece a la respuesta, no al
`generated_at` persistido (`2026-12-01 04:16:53.522338+00`).

## Plan de ejecución disponible

No hay un único `EXPLAIN` que represente cada endpoint completo: la construcción
live coordina varias consultas TypeORM, la caché y auditoría. Sí se ejecutó
`EXPLAIN (ANALYZE, BUFFERS)` sobre el `SELECT` de snapshot/revisiones que usa
`TreeSnapshotService`, con el usuario existente.

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT
    global_state.revision::text AS global_revision,
    COALESCE(user_state.revision, 0)::text AS user_revision,
    snapshot.global_revision::text AS snapshot_global_revision,
    snapshot.user_revision::text AS snapshot_user_revision,
    snapshot.payload
FROM security.permission_tree_cache_state global_state
LEFT JOIN security.permission_tree_user_state user_state
  ON user_state.user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b'::uuid
LEFT JOIN security.permission_tree_snapshots snapshot
  ON snapshot.user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b'::uuid
WHERE global_state.singleton_id = 1;
```

Resultado resumido del plan JSON:

| Medida | Resultado |
|---|---:|
| Plan | Nested Loop; index scans sobre las PK de estado global, estado de usuario y snapshots |
| Filas reales / estimadas en la raíz | 1 / 1 |
| Coste total estimado | 7.15 |
| `Execution Time` | 4.409 ms |
| `Planning Time` | 6.861 ms |
| Buffers compartidos en ejecución | 9 hit, 0 read, 0 dirtied, 0 written |

Este resultado caracteriza únicamente la lectura de snapshot para una fila
existente; no es una comparación HTTP live-vs-cache ni una medición de carga.
No se ejecutaron planes de las consultas live que construyen `access-tree` y
`menu-tree`, ni se atribuye una mejora de rendimiento a esta cifra.

## Resultados por prueba solicitada

| Prueba | Resultado | Evidencia / limitación |
|---|---|---|
| 1. Login/token | Parcial | En la ejecución original, la firma no coincidió con el secreto local; la sesión DB existía activa. Los cuerpos posteriores no incluyen token ni metadatos de autenticación. |
| 2. Snapshot inicial | Verificada | Snapshot existente, revisiones `1/0` vigentes, `generated_at` `2026-12-01 04:16:53.522338+00`. No se demuestra que esta ejecución lo generara. |
| 3. Access tree | Parcial | Cuerpo JSON posterior recibido con aplicaciones, roles, módulos, recursos y permisos. HTTP status, latencia y tamaño no fueron incluidos. |
| 4. Snapshot posterior | Parcial | Payload snapshot coincide funcionalmente con el cuerpo proporcionado. No hay secuencia SQL pre/post asociada a la petición posterior. |
| 5. Reutilización | No verificada | Solo hay un cuerpo posterior de `access-tree`; faltan una segunda llamada, tiempos y comparación temporal de `generated_at`. |
| 6. Menu tree | Parcial | Cuerpo JSON posterior recibido con un menú y un elemento; faltan status y tiempo. |
| 7. System tree | Parcial | Cuerpo JSON posterior consistente con `access-tree`; falta status. `generatedAt` no es la fecha del snapshot. |
| 8. Invalidación RBAC | No ejecutada | Cualquier `UPDATE` dispara triggers que eliminan filas de `security.permission_cache`; no hubo mutación ni evidencia before/after. |
| 9. Permission cache | Parcial | En la comprobación previa: 11 claves esperadas, 0 faltantes y 0 adicionales. No se ejecutó el rebuild oficial. |
| 10. Regeneración posterior | No ejecutada | No hubo invalidación de RBAC; la fecha antigua del snapshot no demuestra regeneración. |
| 11. Paridad live/snapshot | Parcial | El cuerpo entregado coincide funcionalmente con el payload persistido; no es una comparación independiente con una construcción live. |
| 12. Planes | Parcial | Hay plan de lectura del snapshot y plan representativo de joins. El segundo no es el conjunto exacto de consultas TypeORM del endpoint. |
| Índices | Cerrada para acción inmediata | No se justifica un cambio inmediato con los planes puntuales; duplicados/FKs pendientes siguen documentados y requieren revisión con carga real. |
| Seguridad | Parcial | Se comprobó el control de acceso de las tablas snapshot; los hallazgos generales de advisors requieren seguimiento separado. |

## Pruebas automatizadas

Ejecuciones realizadas sin cambios de código:

- `npm test -- --runInBand`: **16 suites aprobadas, 69 pruebas aprobadas**.
- `npm run build`: **aprobado**.

Estas pruebas son la suite Jest del repositorio; no sustituyen integración
contra PostgreSQL ni pruebas HTTP autenticadas. No se ejecutó una carga
representativa ni una comparación p50/p95 antes/después.

## Estado final por subfase

### FASE 0.5.1 — Permission Cache: NO CERRADA

La suite automatizada y el build pasan, pero esta ejecución no validó
regeneración funcional contra PostgreSQL, concurrencia real ni rendimiento
representativo antes/después. Falta completar esas evidencias para el criterio
de cierre.

### FASE 0.5.2 — Índices: CERRADA para el criterio de acción inmediata

Los hallazgos de FKs sin cobertura e índices duplicados están documentados y
justificados como trabajo diferido; los planes puntuales no evidencian una
acción de índice obligatoria inmediata. No se hicieron cambios de esquema. El
cierre se limita a ese criterio y no certifica el rendimiento bajo carga futura.

### FASE 0.5.3 — Árboles: NO CERRADA

Existe un snapshot vigente y su consulta usa índices PK; los cuerpos
proporcionados de los tres endpoints coinciden funcionalmente con el payload
persistido. Aún no se verificaron reutilización HTTP, invalidación,
reconstrucción/regeneración ni paridad independiente live-vs-cache. El fallback
está cubierto por pruebas unitarias con mocks, no por una prueba de integración
en esta ejecución.

## Conclusiones y recomendación

**RESULTADO FINAL**

- **FASE 0.5: NO CERRADA**
- **Riesgos abiertos:**
  - Los cuerpos posteriores no incluyen status, tiempos ni una repetición que
    demuestre hit/reutilización del snapshot.
  - La mutación de `user_roles` o `role_permissions` invalida también
    `security.permission_cache`; cualquier prueba controlada debe restaurar y
    comparar esa caché derivada.
  - Falta probar en PostgreSQL los triggers de invalidación y la regeneración
    posterior del snapshot.
  - Faltan paridad funcional live-vs-snapshot y medidas de latencia con carga
    representativa.
  - Hay FKs sin índice de soporte y pares duplicados pendientes de correlación
    con constraints y consultas reales.
  - El advisor informa `public.applications` con RLS deshabilitado y funciones
    de invalidación con `search_path` mutable; requieren seguimiento separado.
- **Acciones recomendadas:**
  1. Repetir las llamadas autenticadas capturando status, tiempos, tamaños y
     dos lecturas de `access-tree` con `generated_at` antes/después.
  2. Antes de probar invalidación, definir un procedimiento transaccional y
     reversible que reconstruya `permission_cache`; comparar sus concesiones
     antes/después.
  3. Probar hit, miss, error de lectura/escritura, invalidación y regresión de
     snapshot con PostgreSQL, incluyendo comparación profunda de los tres DTO.
  4. Completar planes y métricas p50/p95 de los SQL reales de `permission_cache`
     y árboles con volumen representativo; no inferir mejoras desde la consulta
     puntual de snapshot.
  5. Resolver o justificar los hallazgos de índices y obtener aceptación del
     responsable de seguridad para los findings generales.
- **Resumen para el roadmap:** la implementación de caché/snapshots y la
  migración existen y las respuestas de árboles aportadas coinciden con el
  snapshot; aun así, la FASE 0.5 permanece en avance parcial hasta validar
  reutilización, invalidación/rebuild, regeneración y fallback end-to-end. No
  se recomienda marcarla como completada.
- **Evidencia E2E detallada:** [FASE-0.5-VALIDACION-E2E.md](./FASE-0.5-VALIDACION-E2E.md).
