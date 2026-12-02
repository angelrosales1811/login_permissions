# Análisis de FASE 0.5 — Optimización de rendimiento

**Objetivo:** preparar la plataforma para crecimiento.  
**Estado:** avance parcial; 0.5.1 cuenta con generación agrupada y reemplazo
transaccional en el código, pendiente de pruebas de integración y medición.
0.5.3 tiene la implementación de snapshots JSONB en el código y su migración
aplicada en producción; faltan validar y desplegar el código de aplicación,
probar invalidación y medir con carga representativa. 0.5.2 sigue condicionada
a planes de consulta representativos.  
**Base del análisis:** revisión del código y migraciones del repositorio, más
el resultado de una consulta de catálogo PostgreSQL compartido para esta
actualización. No se ejecutaron pruebas de planes de consulta ni benchmarks.

## Validación de requerimiento vs. lo desarrollado

| Subfase | Requerimiento | Estado observado en el repositorio | Brecha |
|---|---|---|---|
| 0.5.1 — Permission Cache | Revisar `permission_cache` y `permission_log`; favorecer regeneración parcial y evitar un rebuild global por cambio. | `PermissionCacheService` reconstruye por usuario o rol con una consulta agrupada, reemplazo transaccional y bloqueo por usuario. El trabajo para roles y el rebuild global usan concurrencia acotada; el rebuild global devuelve errores por usuario. Los flujos normales mantienen la reconstrucción selectiva y existe un endpoint global explícito. | Hay pruebas unitarias focalizadas, pero faltan pruebas de integración de paridad/concurrencia y una línea base comparable de latencia y cantidad de consultas. No se encontró `permission_log` en el catálogo consultado, `src` ni las migraciones; confirmar si `security.audit_log` cubre esa necesidad. |
| 0.5.2 — Índices de base de datos | Validar índices para `role_id`, `user_id`, `module_id`, `resource_id`, `permission_id` y `application_id`. | La consulta de catálogo compartida reporta índices válidos que contienen las seis columnas objetivo; además, encontró índices simples para cada atributo en al menos una tabla. | La presencia de un índice no demuestra que optimice las consultas del sistema. Falta verificar cobertura por tabla/orden de columnas, revisar índices duplicados y medir planes de ejecución. |
| 0.5.3 — Materialización de árboles | Crear estructuras cacheadas `access-tree`, `menu-tree` y `system-tree` para exportaciones. | El código de los endpoints conserva sus formas públicas y usa un snapshot JSONB privado por usuario; `system-tree` deriva de `access-tree`. El snapshot guarda acceso y menús por separado, hidrata el perfil en vivo y mantiene la auditoría de navegación. La migración crea revisiones globales y por usuario con triggers transaccionales y ya se aplicó en producción. | Falta desplegar/validar el código de aplicación, probar contra PostgreSQL la invalidación/paridad y medir p50/p95 con carga representativa. Los fallos de lectura/escritura del snapshot hacen fallback a construcción live. |

### Cobertura de índices declarados en migraciones

La siguiente matriz describe únicamente los índices compuestos encontrados en
las entidades/migraciones revisadas. Un atributo situado después de la primera
columna no equivale automáticamente a un índice utilizable para consultas que
filtran solo por ese atributo.

| Atributo solicitado | Cobertura encontrada | Evaluación preliminar |
|---|---|---|
| `role_id` | Prefijo en `role_modules(role_id, module_id)` y `role_permissions(role_id, resource_id)`; segunda columna en `user_roles(user_id, role_id)`. | Parcial: una búsqueda de `user_roles` solo por rol no queda cubierta por ese orden compuesto. |
| `user_id` | Prefijo en `user_roles(user_id, role_id)` y `permission_cache(user_id, application_id, resource_id, permission_code)`. | Tiene cobertura de prefijo en los índices revisados. |
| `module_id` | Prefijo en `module_resources(module_id, resource_id)`; segunda columna en `role_modules(role_id, module_id)`. | Parcial: el índice de `role_modules` no inicia por módulo. |
| `resource_id` | Segunda columna en `module_resources(module_id, resource_id)` y `role_permissions(role_id, resource_id)`; tercera en la clave compuesta de `permission_cache`. | No se encontró un índice revisado que inicie por recurso. |
| `permission_id` | Segunda columna en `menu_permissions(menu_item_id, permission_id)`. | No se encontró un índice revisado que inicie por permiso. |
| `application_id` | Segunda columna en `permission_cache(user_id, application_id, resource_id, permission_code)`. | No se encontró un índice revisado que inicie por aplicación. |

La matriz describe únicamente los índices declarados en las entidades y
migraciones revisadas. El inventario de catálogo compartido más reciente se
documenta a continuación y muestra una cobertura más amplia en el entorno
consultado.

### Consulta de catálogo PostgreSQL y resultado

El 2026-11-30 se compartió la siguiente consulta, ejecutada contra los esquemas
`public` y `security`, para identificar índices que contengan las columnas
objetivo:

```sql
WITH target_columns AS (
    SELECT *
    FROM (VALUES
        ('role_id'),
        ('user_id'),
        ('module_id'),
        ('resource_id'),
        ('permission_id'),
        ('application_id')
    ) AS t(column_name)
),
indexed_columns AS (
    SELECT
        ns.nspname AS schema_name,
        tbl.relname AS table_name,
        att.attname AS column_name,
        idx.relname AS index_name,
        i.indisunique AS is_unique,
        i.indisprimary AS is_primary,
        i.indisvalid AS is_valid,
        i.indnkeyatts AS key_columns,
        pg_get_indexdef(idx.oid) AS index_definition
    FROM pg_index i
    INNER JOIN pg_class tbl
        ON tbl.oid = i.indrelid
    INNER JOIN pg_namespace ns
        ON ns.oid = tbl.relnamespace
    INNER JOIN pg_class idx
        ON idx.oid = i.indexrelid
    INNER JOIN pg_attribute att
        ON att.attrelid = tbl.oid
    WHERE att.attnum = ANY(i.indkey)
      AND att.attnum > 0
      AND ns.nspname IN ('public', 'security')
)
SELECT
    tc.column_name AS target_column,
    ic.schema_name,
    ic.table_name,
    ic.index_name,
    ic.is_unique,
    ic.is_primary,
    ic.is_valid,
    ic.key_columns,
    ic.index_definition,
    CASE
        WHEN ic.index_name IS NOT NULL THEN 'INDEXADO'
        ELSE 'SIN INDICE'
    END AS index_status
FROM target_columns tc
LEFT JOIN indexed_columns ic
    ON ic.column_name = tc.column_name
ORDER BY
    tc.column_name,
    ic.table_name,
    ic.index_name;
```

#### Resultado resumido

| Columna objetivo | Resultado de catálogo | Ejemplos de índices reportados |
|---|---|---|
| `application_id` | INDEXADO; todos los registros devueltos aparecen válidos. | `security.audit_log`, `security.permission_cache`, `public.menus`, `public.modules`, `public.resources`, `public.role_permissions`. |
| `module_id` | INDEXADO; todos los registros devueltos aparecen válidos. | Índice simple en `public.menu_items`; índices compuestos en `public.module_resources` y `public.role_modules`. |
| `permission_id` | INDEXADO; todos los registros devueltos aparecen válidos. | Índice simple y compuesto en `public.menu_permissions`; índice compuesto en `public.role_permissions`. |
| `resource_id` | INDEXADO; todos los registros devueltos aparecen válidos. | Índice simple en `security.permission_cache`; índices compuestos en `public.module_resources` y `public.role_permissions`. |
| `role_id` | INDEXADO; todos los registros devueltos aparecen válidos. | Índice simple en `security.permission_cache`; índices compuestos en `public.role_modules`, `public.role_permissions` y `public.user_roles`. |
| `user_id` | INDEXADO; todos los registros devueltos aparecen válidos. | Índice simple y compuesto en `security.permission_cache`; índices compuestos en `public.user_roles`. |

No se reportó `SIN INDICE` para ninguna de las seis columnas objetivo. El
resultado también expuso índices con definiciones duplicadas o equivalentes,
entre ellos:

- `public.module_resources(module_id, resource_id)`:
  `module_resources_module_id_resource_id_key` y
  `uq_module_resources_module_resource`.
- `public.role_modules(role_id, module_id)`:
  `role_modules_role_id_module_id_key` y `uq_role_modules_role_module`.
- `public.user_roles(user_id, role_id)`:
  `user_roles_user_id_role_id_key` y `uq_user_roles_user_role`.
- `public.role_permissions(role_id, resource_id)`:
  `role_permissions_role_id_resource_id_key` y
  `uq_role_permissions_role_resource`.
- `public.modules(application_id, internal_name)`:
  `uq_modules_app_internal_name` y `uq_modules_application_internal_name`.

#### Interpretación y límites

La consulta confirma existencia de índices válidos que contienen cada columna
en el catálogo del entorno consultado; no confirma que todas las tablas que usan
esas columnas tengan índice apropiado. Como busca la columna en `i.indkey`, una
columna puede aparecer por ser parte de un índice compuesto o una columna
`INCLUDE`, y no necesariamente ser la primera clave. Por eso `INDEXADO` no
significa que el índice sea eficaz para una consulta filtrada solo por esa
columna. El resultado tampoco mide selectividad, uso, costo de escritura ni
planes de ejecución.

Los índices duplicados deben revisarse antes de retirarse: algunos pueden estar
asociados a constraints y requieren confirmar dependencias, definición,
duplicidad real y estrategia de despliegue. Esta consulta es un inventario
inicial, no una recomendación automática de borrar o crear índices.

### Consultas para completar el inventario y caracterizar la base

Las siguientes consultas son de lectura y están orientadas a PostgreSQL/Supabase.
Ejecutarlas con un rol que pueda consultar los catálogos y estadísticas. Los
resultados dependen del entorno y del momento de captura; registrar fecha,
entorno, versión y `stats_reset`. El CSV describe parte del esquema, pero no
sustituye estas consultas contra la base activa.

#### 1. Versión y parámetros relevantes

```sql
SELECT
    current_database() AS database_name,
    current_user AS executing_role,
    current_setting('server_version') AS server_version,
    current_setting('server_version_num') AS server_version_num,
    current_setting('TimeZone') AS timezone,
    current_setting('block_size') AS block_size,
    current_setting('shared_buffers', true) AS shared_buffers,
    current_setting('work_mem', true) AS work_mem,
    current_setting('effective_cache_size', true) AS effective_cache_size,
    pg_size_pretty(pg_database_size(current_database())) AS database_size;
```

#### 2. Columnas, tipos, nullabilidad y defaults del alcance RBAC

```sql
SELECT
    table_schema,
    table_name,
    ordinal_position,
    column_name,
    data_type,
    udt_name,
    character_maximum_length,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema IN ('public', 'security')
  AND table_name IN (
      'applications',
      'menu_items',
      'menu_permissions',
      'menus',
      'module_resources',
      'modules',
      'permissions',
      'resources',
      'role_modules',
      'role_permissions',
      'roles',
      'user_profiles',
      'user_roles',
      'permission_cache',
      'permission_cache_backup_20261122',
      'permission_log'
  )
ORDER BY table_schema, table_name, ordinal_position;
```

Una tabla inexistente simplemente no produce filas. Comparar especialmente
`security.permission_cache` con su entidad TypeORM: `application_id`,
`permission_id`, `active` y `calculated_at` aparecen nullable en el snapshot
CSV, aunque la entidad no los declara como nullable.

#### 3. Constraints PK, UNIQUE, FK y CHECK

```sql
SELECT
    ns.nspname AS schema_name,
    tbl.relname AS table_name,
    con.conname AS constraint_name,
    CASE con.contype
        WHEN 'p' THEN 'PRIMARY KEY'
        WHEN 'u' THEN 'UNIQUE'
        WHEN 'f' THEN 'FOREIGN KEY'
        WHEN 'c' THEN 'CHECK'
        WHEN 'x' THEN 'EXCLUSION'
        ELSE con.contype::text
    END AS constraint_type,
    con.convalidated AS is_validated,
    con.condeferrable AS is_deferrable,
    pg_get_constraintdef(con.oid, true) AS definition,
    CASE
        WHEN con.contype IN ('p', 'u', 'x') AND con.conindid <> 0
            THEN pg_get_indexdef(con.conindid)
        ELSE NULL
    END AS backing_index
FROM pg_constraint con
JOIN pg_class tbl
    ON tbl.oid = con.conrelid
JOIN pg_namespace ns
    ON ns.oid = tbl.relnamespace
WHERE ns.nspname IN ('public', 'security')
ORDER BY ns.nspname, tbl.relname, con.contype, con.conname;
```

Esta consulta permite determinar qué índices respaldan constraints PK/UNIQUE/
EXCLUSION. Para una FK, `conindid` referencia el índice único de la tabla
referenciada; no es un índice de soporte en la tabla hija.

#### 4. Inventario detallado de índices

La consulta separa claves de índice de columnas `INCLUDE`, muestra índices
parciales/no válidos, constraints asociados, tamaño y contadores de uso
disponibles desde el último reset de estadísticas.

```sql
WITH index_columns AS (
    SELECT
        i.indexrelid,
        i.indrelid,
        array_agg(
            pg_get_indexdef(i.indexrelid, pos.n::integer, true)
            ORDER BY pos.n
        ) FILTER (WHERE pos.n <= i.indnkeyatts) AS key_columns,
        array_agg(
            pg_get_indexdef(i.indexrelid, pos.n::integer, true)
            ORDER BY pos.n
        ) FILTER (WHERE pos.n > i.indnkeyatts) AS include_columns
    FROM pg_index i
    CROSS JOIN LATERAL generate_series(1, i.indnatts) AS pos(n)
    GROUP BY i.indexrelid, i.indrelid, i.indnkeyatts, i.indnatts
)
SELECT
    ns.nspname AS schema_name,
    tbl.relname AS table_name,
    idx.relname AS index_name,
    am.amname AS access_method,
    i.indisprimary AS is_primary,
    i.indisunique AS is_unique,
    i.indisvalid AS is_valid,
    i.indisready AS is_ready,
    i.indislive AS is_live,
    cols.key_columns,
    cols.include_columns,
    pg_get_expr(i.indpred, i.indrelid, true) AS predicate,
    pg_get_expr(i.indexprs, i.indrelid, true) AS expressions,
    pg_get_indexdef(i.indexrelid) AS full_definition,
    (
        SELECT string_agg(
            con.conname || ' (' || con.contype::text || ')',
            ', ' ORDER BY con.conname
        )
        FROM pg_constraint con
        WHERE con.conindid = i.indexrelid
          AND con.contype IN ('p', 'u', 'x')
    ) AS associated_constraints,
    pg_size_pretty(pg_relation_size(idx.oid)) AS index_size,
    COALESCE(stat.idx_scan, 0) AS index_scans,
    COALESCE(stat.idx_tup_read, 0) AS index_tuples_read,
    COALESCE(stat.idx_tup_fetch, 0) AS index_tuples_fetched
FROM pg_index i
JOIN pg_class tbl
    ON tbl.oid = i.indrelid
JOIN pg_namespace ns
    ON ns.oid = tbl.relnamespace
JOIN pg_class idx
    ON idx.oid = i.indexrelid
JOIN pg_am am
    ON am.oid = idx.relam
JOIN index_columns cols
    ON cols.indexrelid = i.indexrelid
LEFT JOIN pg_stat_user_indexes stat
    ON stat.indexrelid = i.indexrelid
WHERE ns.nspname IN ('public', 'security')
  AND tbl.relkind IN ('r', 'p')
ORDER BY ns.nspname, tbl.relname, idx.relname;
```

No usar `index_scans = 0` como motivo único para borrar un índice: los
contadores pueden haberse reiniciado, el periodo puede ser corto o el índice
puede ser requerido por un constraint.

#### 5. Candidatos a índices estructuralmente duplicados

Este resultado genera candidatos por tabla, método, unicidad, columnas clave e
incluidas, predicado y opciones de orden. Confirmar cada grupo con la consulta
de constraints anterior y revisión manual antes de cualquier cambio.

```sql
WITH definitions AS (
    SELECT
        ns.nspname AS schema_name,
        tbl.relname AS table_name,
        idx.relname AS index_name,
        am.amname AS access_method,
        i.indisunique AS is_unique,
        i.indnkeyatts,
        i.indnatts,
        i.indoption::text AS index_options,
        i.indclass::text AS operator_classes,
        i.indcollation::text AS collations,
        pg_get_expr(i.indpred, i.indrelid, true) AS predicate,
        (
            SELECT array_agg(
                pg_get_indexdef(i.indexrelid, pos.n::integer, true)
                ORDER BY pos.n
            )
            FROM generate_series(1, i.indnkeyatts) AS pos(n)
        ) AS key_columns,
        (
            SELECT array_agg(
                pg_get_indexdef(i.indexrelid, pos.n::integer, true)
                ORDER BY pos.n
            )
            FROM generate_series(i.indnkeyatts + 1, i.indnatts) AS pos(n)
        ) AS include_columns
    FROM pg_index i
    JOIN pg_class tbl
        ON tbl.oid = i.indrelid
    JOIN pg_namespace ns
        ON ns.oid = tbl.relnamespace
    JOIN pg_class idx
        ON idx.oid = i.indexrelid
    JOIN pg_am am
        ON am.oid = idx.relam
    WHERE ns.nspname IN ('public', 'security')
      AND tbl.relkind IN ('r', 'p')
)
SELECT
    schema_name,
    table_name,
    access_method,
    is_unique,
    key_columns,
    include_columns,
    predicate,
    index_options,
    operator_classes,
    collations,
    array_agg(index_name ORDER BY index_name) AS candidate_indexes,
    count(*) AS index_count
FROM definitions
GROUP BY
    schema_name,
    table_name,
    access_method,
    is_unique,
    key_columns,
    include_columns,
    predicate,
    index_options,
    operator_classes,
    collations
HAVING count(*) > 1
ORDER BY schema_name, table_name, candidate_indexes;
```

La equivalencia estructural no demuestra que ambos índices sean prescindibles:
constraints, propiedades de nulabilidad, dependencias y políticas de despliegue
deben revisarse antes de proponer una migración.

#### 6. Tamaño, estimación de filas y actividad de tablas

`reltuples`, `n_live_tup` y `n_dead_tup` son estimaciones, no conteos exactos.
Consultar también cuándo se actualizaron las estadísticas.

```sql
SELECT
    s.schemaname AS schema_name,
    s.relname AS table_name,
    CASE
        WHEN c.reltuples >= 0 THEN c.reltuples::bigint
        ELSE NULL
    END AS estimated_rows,
    s.n_live_tup AS estimated_live_rows,
    s.n_dead_tup AS estimated_dead_rows,
    pg_size_pretty(pg_relation_size(c.oid)) AS table_size,
    pg_size_pretty(pg_indexes_size(c.oid)) AS indexes_size,
    pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
    s.seq_scan,
    s.seq_tup_read,
    s.idx_scan,
    s.idx_tup_fetch,
    s.last_analyze,
    s.last_autoanalyze,
    s.last_vacuum,
    s.last_autovacuum
FROM pg_stat_user_tables s
JOIN pg_class c
    ON c.oid = s.relid
WHERE s.schemaname IN ('public', 'security')
ORDER BY pg_total_relation_size(c.oid) DESC;
```

Para contextualizar los contadores de uso:

```sql
SELECT datname, stats_reset
FROM pg_stat_database
WHERE datname = current_database();
```

#### 7. Nulos y referencias no resueltas del permission cache

Ejecutar después de confirmar que las columnas existen en el esquema activo.

```sql
SELECT
    count(*) AS total_rows,
    count(*) FILTER (WHERE application_id IS NULL) AS null_application_id,
    count(*) FILTER (WHERE permission_id IS NULL) AS null_permission_id,
    count(*) FILTER (WHERE active IS NULL) AS null_active,
    count(*) FILTER (WHERE calculated_at IS NULL) AS null_calculated_at
FROM security.permission_cache;
```

Para identificar referencias no resueltas en columnas sin FK declarada:

```sql
SELECT
    count(*) FILTER (
        WHERE pc.user_id IS NOT NULL AND u.id IS NULL
    ) AS orphan_user_id,
    count(*) FILTER (
        WHERE pc.role_id IS NOT NULL AND r.id IS NULL
    ) AS orphan_role_id,
    count(*) FILTER (
        WHERE pc.resource_id IS NOT NULL AND res.id IS NULL
    ) AS orphan_resource_id,
    count(*) FILTER (
        WHERE pc.permission_id IS NOT NULL AND p.id IS NULL
    ) AS orphan_permission_id,
    count(*) FILTER (
        WHERE pc.application_id IS NOT NULL AND app.id IS NULL
    ) AS orphan_application_id
FROM security.permission_cache pc
LEFT JOIN public.user_profiles u
    ON u.id = pc.user_id
LEFT JOIN public.roles r
    ON r.id = pc.role_id
LEFT JOIN public.resources res
    ON res.id = pc.resource_id
LEFT JOIN public.permissions p
    ON p.id = pc.permission_id
LEFT JOIN public.applications app
    ON app.id = pc.application_id;
```

Para columnas cuyo esquema permite `NULL` y puede afectar los árboles:

```sql
SELECT
    'public.role_modules.application_id' AS attribute,
    count(*) FILTER (WHERE application_id IS NULL) AS null_rows
FROM public.role_modules
UNION ALL
SELECT
    'public.resources.application_id',
    count(*) FILTER (WHERE application_id IS NULL)
FROM public.resources
UNION ALL
SELECT
    'public.menu_items.module_id',
    count(*) FILTER (WHERE module_id IS NULL)
FROM public.menu_items
UNION ALL
SELECT
    'public.menu_items.active',
    count(*) FILTER (WHERE active IS NULL)
FROM public.menu_items;
```

#### 8. Existencia de permission logs y tabla de respaldo

```sql
SELECT
    ns.nspname AS schema_name,
    cls.relname AS relation_name,
    CASE cls.relkind
        WHEN 'r' THEN 'table'
        WHEN 'p' THEN 'partitioned table'
        WHEN 'v' THEN 'view'
        WHEN 'm' THEN 'materialized view'
        WHEN 'f' THEN 'foreign table'
        ELSE cls.relkind::text
    END AS relation_type,
    pg_size_pretty(pg_total_relation_size(cls.oid)) AS total_size
FROM pg_class cls
JOIN pg_namespace ns
    ON ns.oid = cls.relnamespace
WHERE ns.nspname IN ('public', 'security')
  AND lower(cls.relname) IN (
      'permission_log',
      'permission_cache',
      'permission_cache_backup_20261122'
  )
ORDER BY ns.nspname, cls.relname;
```

No limpiar el backup hasta conocer su propietario y retención; la presencia de
la tabla no implica que la aplicación la use.

#### 9. Consultas de aplicación observadas (opcional)

Si `pg_stat_statements` está habilitado y el rol tiene permisos, usarlo para
localizar consultas costosas. Revisar/redactar el texto SQL antes de compartir
resultados.

```sql
SELECT
    queryid,
    calls,
    total_exec_time,
    mean_exec_time,
    rows,
    shared_blks_hit,
    shared_blks_read,
    temp_blks_written,
    left(query, 500) AS query_sample
FROM pg_stat_statements
WHERE query ILIKE '%permission_cache%'
   OR query ILIKE '%role_permissions%'
   OR query ILIKE '%user_roles%'
   OR query ILIKE '%module_resources%'
   OR query ILIKE '%menu_permissions%'
ORDER BY total_exec_time DESC
LIMIT 50;
```

Para cada consulta crítica, ejecutar `EXPLAIN (ANALYZE, BUFFERS)` solo en un
entorno representativo controlado: `ANALYZE` ejecuta la consulta y puede
consumir recursos. En producción, comenzar con `EXPLAIN (FORMAT JSON)` sin
`ANALYZE` o seguir el proceso de operación aprobado.

### Evidencia de implementación revisada

- [`PermissionCacheService`](../src/modules/permissions/permission-cache.service.ts)
  calcula concesiones en una consulta agrupada con filtros de relación y
  permiso activos, deduplica con un mapa y reemplaza las filas dentro de una
  transacción. Un bloqueo transaccional por usuario serializa reconstrucciones
  concurrentes; los errores se propagan para que la sustitución haga rollback.
- `rebuildUsersByRole` procesa usuarios afectados con concurrencia máxima de
  cinco. `rebuildAllCaches` conserva el uso explícito para mantenimiento,
  procesa perfiles activos con concurrencia acotada y devuelve errores por
  usuario sin ocultarlos.
- Las pruebas unitarias de
  [`PermissionCacheService`](../src/modules/permissions/permission-cache.service.spec.ts)
  cubren deduplicación, reemplazo vacío, concesiones sin aplicación y
  propagación de errores de escritura, deduplicación de usuarios por rol y
  reporte de fallos individuales en el rebuild global. No sustituyen pruebas
  de integración para rollback real, concurrencia ni paridad con una base
  representativa.
- [`PermissionCache`](../src/modules/permissions/entities/permission-cache.entity.ts)
  define unicidad sobre `(user_id, application_id, resource_id,
  permission_code)`.
- La migración
  [`2026-11-29-phase-0.3-relationship-lifecycle.sql`](./database/migrations/2026-11-29-phase-0.3-relationship-lifecycle.sql)
  define índices únicos para `user_roles(user_id, role_id)`,
  `role_modules(role_id, module_id)`,
  `role_permissions(role_id, resource_id)`,
  `module_resources(module_id, resource_id)` y
  `menu_permissions(menu_item_id, permission_id)`.
- [`UsersService`](../src/modules/users/users.service.ts) arma los árboles en
  `access-tree` y `menu-tree` desde un snapshot validado por revisiones, y
  `system-tree` sigue invocando `access-tree` y agregando la fecha de
  generación. [`TreeSnapshotService`](../src/modules/users/tree-snapshot.service.ts)
  nunca devuelve un snapshot con revisiones obsoletas; ante errores del
  almacenamiento registra el fallo y responde con el árbol calculado en vivo.
- La migración
  [`20261201035236_phase_0_5_tree_snapshots.sql`](../supabase/migrations/20261201035236_phase_0_5_tree_snapshots.sql)
  se aplicó en producción el 2026-12-01 como `phase_0_5_tree_snapshots`.
  Verificación de catálogo: tres tablas privadas con RLS, sin grants a
  `anon`/`authenticated`/`service_role` y 18 triggers de invalidación. Los
  roles de API no reciben acceso directo al payload.

## Factibilidad

La fase es factible de manera incremental sin cambiar el modelo funcional RBAC:

1. **Permission Cache:** alta. Ya se implementaron la consulta agrupada, la
   deduplicación lineal, el reemplazo transaccional por usuario y el
   procesamiento con concurrencia acotada. Falta validar paridad, concurrencia
   y mejora de rendimiento con una línea base comparable; la invalidación debe
   seguir limitada al usuario, rol o conjunto realmente afectados.
2. **Índices:** alta, condicionada a mediciones. El catálogo compartido confirma
   presencia para las seis columnas, pero falta comprobar utilidad por consulta
   con `EXPLAIN (ANALYZE, BUFFERS)` y revisar índices duplicados. Las migraciones
   deben evitar duplicar índices equivalentes y respetar constraints existentes.
3. **Árboles:** media-alta. Se implementó en código el snapshot privado por
   usuario, y su esquema ya se aplicó en producción. Incluye revisiones
   globales/de usuario, invalidación en triggers y fallback live. Falta
   desplegar/validar el código de aplicación, comparar respuestas cacheadas y
   live con pruebas de integración y medir p50/p95, tamaño y concurrencia con
   datos representativos.

Se recomienda implementar primero optimizaciones medibles del cache y de las
consultas; después, añadir índices sustentados por planes de ejecución. La
materialización de árboles debe diseñarse con sus consumidores de exportación
y sus requisitos de consistencia identificados.

## Justificación

- La regeneración global escala con el total de usuarios y permisos, aunque un
  cambio individual normalmente afecte solo a un usuario o a los usuarios de
  un rol.
- La generación agrupada elimina las consultas por permiso y el procesamiento
  secuencial en las reconstrucciones por rol/global. La mejora resultante aún
  debe medirse con volúmenes y carga representativos; no se atribuye una mejora
  de latencia sin esa comparación.
- Los índices apropiados pueden reducir lecturas en joins y filtros de
  relaciones RBAC, pero índices sin medir aumentan espacio y costo de escritura.
- La construcción repetida de árboles completos puede incrementar carga de
  base de datos y CPU a medida que crecen usuarios, módulos, recursos y menús.
  Una proyección cacheada puede servir exportaciones repetidas con menos
  recomputación, si se controla correctamente su vigencia.
- El rebuild global sigue siendo útil para reparación, reconciliación o
  administración; la meta es evitar usarlo automáticamente en cada cambio,
  no eliminar la capacidad operativa.

## Riesgos

| Riesgo | Impacto potencial |
|---|---|
| Caché de permisos obsoleta por invalidación parcial incorrecta. | Conceder o denegar acceso con datos RBAC desactualizados. |
| Procesamiento concurrente del mismo usuario/rol. | Escrituras duplicadas, resultados intermedios o contención. |
| Índices redundantes o demasiado amplios. | Mayor almacenamiento y costo en escrituras, actualizaciones y migraciones. |
| Optimizar por los nombres de columnas sin observar consultas reales. | Agregar índices que no mejoran los planes de ejecución o que empeoran otras cargas. |
| Árbol cacheado sin aislamiento por usuario/aplicación. | Exposición de permisos o navegación entre usuarios o aplicaciones. |
| Árbol cacheado sin invalidación/versionado consistente. | Exportar permisos, menús o módulos obsoletos tras cambios RBAC. |
| Usar el rebuild global para reparar fallos rutinarios. | Picos de carga y latencia conforme aumenta la población de usuarios. |
| Diferencia entre el esquema desplegado y las migraciones del repositorio. | Decisiones de índices incorrectas o fallas durante despliegue. |

## Mitigación de riesgos

1. Mantener el rebuild global como herramienta administrativa/reparadora y
   conservar el camino normal de regeneración por usuario o usuarios afectados.
2. Agrupar lecturas de permisos y reemplazar consultas por fila con consultas
   batched; hacer la sustitución en cambios pequeños y medir latencia,
   cantidad de consultas y filas generadas.
3. Validar que la invalidación cubra altas, bajas, reactivaciones y cambios en
   roles, recursos, permisos y relaciones. Añadir pruebas que demuestren que
   cambios locales no disparan una reconstrucción global.
4. Antes de crear índices, inspeccionar `pg_indexes` y restricciones reales;
   analizar consultas críticas con planes representativos y datos de volumen
   realista. Contrastar el inventario ya obtenido con las consultas más
   costosas. Crear solo índices necesarios, nombrados y reversibles mediante
   migraciones.
5. Considerar orden y prefijos de índices compuestos; el resultado de catálogo
   confirma existencia, no adecuación del orden para cada consulta.
6. Auditar índices duplicados/equivalentes junto con sus constraints y uso
   antes de proponer una migración de limpieza; no eliminarlos basándose solo
   en nombres o definiciones coincidentes.
7. Para árboles cacheados, particionar la clave por identidad y ámbito de
   autorización, establecer versión o TTL explícito, e invalidar ante cambios
   RBAC y de navegación que puedan alterar el resultado. No usar la caché del
   árbol como única fuente para decisiones de autorización sensibles.
8. Probar concurrencia, reconstrucción repetida, recuperación ante fallas y
   consistencia entre los datos fuente y las proyecciones cacheadas antes de
   habilitar el cambio en producción.
9. Definir qué significa `permission_log`: localizarlo en cada entorno o
   confirmar formalmente que `security.audit_log` cubre esa necesidad. No crear
   una tabla nueva sin decisión arquitectónica.

## Conclusión

La FASE 0.5 presenta **avance parcial**. En 0.5.1 el código agrupa lecturas,
reemplaza la caché transaccionalmente y limita concurrencia; faltan pruebas de
integración y mediciones antes/después. En 0.5.2 los inventarios parciales y
advisors reportan índices duplicados y FKs sin índice de soporte; se deben
reconciliar constraints, planes y carga antes de proponer cambios. En 0.5.3 el
código implementa snapshots JSONB por usuario y el esquema ya está aplicado en
producción; falta desplegar/validar el código, verificar paridad con PostgreSQL
y medir el beneficio con carga representativa.

La recomendación es aprobar FASE 0.5 como trabajo incremental de rendimiento,
con mediciones antes y después, evitando rebuild global por cambio y
protegiendo la consistencia de permisos. El inventario de índices satisface una
primera revisión de existencia, pero no completa por sí solo la subfase 0.5.2
ni permite declarar cerrada la FASE 0.5.
