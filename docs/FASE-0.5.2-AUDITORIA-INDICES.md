# Auditoría de índices — FASE 0.5.2

**Fecha de preparación:** 2026-11-30  
**Estado:** auditoría estática preparada; conectividad mediante Supabase MCP
confirmada el 2026-12-01 y catálogo inspeccionado parcialmente. Inventario
completo de índices, constraints y uso aún pendiente.  
**Alcance:** inventariar `pg_indexes`, constraints, uso de índices, duplicados
estructurales y claves foráneas sin índice en las tablas RBAC solicitadas.  
**Cambios de esquema:** ninguno. Este informe no propone migraciones.

## 1. Resumen ejecutivo

La consulta `SELECT version();` se ejecutó correctamente mediante Supabase MCP
y devolvió PostgreSQL 17.11. El conector PostgreSQL directo `postgres-rbac`
sigue fallando con `ENOTFOUND`, pero no impide usar el MCP de Supabase para
consultas SQL de solo lectura. El 2026-12-01 se inspeccionó parcialmente el
catálogo de `user_roles`, `role_permissions`, `permissions` y
`security.permission_cache`:

- La configuración de conexión está en `.vscode/mcp.json`; contiene una URL
  PostgreSQL directa a Supabase, base `postgres`, puerto `5432` y TLS requerido.
  Este informe omite la URL completa, usuario y contraseña.
- El conector MCP `postgres-rbac` devolvió `ENOTFOUND` para el hostname.
- La resolución local encontró solamente una dirección IPv6; el entorno no
  tiene ruta IPv6 (`ENETUNREACH`). No hay `psql` ni Supabase CLI disponibles.
- Supabase MCP confirmó base `postgres`, PostgreSQL 17.11, rol `postgres`,
  zona horaria UTC y tamaño de 13 MB. `stats_reset` visible:
  `2026-10-02 17:54:14 UTC`.
- `security.permission_cache` permite `NULL` en `application_id`,
  `permission_id`, `active` y `calculated_at`, aunque las columnas existen y el
  generador las llena. No se devolvieron columnas para una relación
  `permission_log` en los esquemas inspeccionados.
- Se observaron índices únicos equivalentes en `public.user_roles`:
  `user_roles_user_id_role_id_key` y `uq_user_roles_user_role`; y en
  `public.role_permissions`: `role_permissions_role_id_resource_id_key` y
  `uq_role_permissions_role_resource`. También existe
  `uq_role_permissions` en las cuatro columnas
  `(application_id, role_id, resource_id, permission_id)`. No se retiró ni
  modificó ningún índice.
- No se desactivó ni se eludió la validación TLS; la conexión inspeccionada fue
  el Supabase MCP autenticado.

Por lo tanto, estos hallazgos son parciales: no equivalen a un inventario
completo de índices, constraints, FKs, estadísticas por índice ni uso. Las
consultas de la sección 5 son de solo lectura y pueden ejecutarse desde el
Supabase MCP o SQL Editor autorizado; no se recomienda ningún cambio de esquema
hasta completar la matriz y revisar las dependencias de constraints.

### Resultado de advisors (2026-12-01)

Los advisors de Supabase añadieron evidencia para la revisión, no una
autorización automática de cambios:

- **Duplicados:** reportaron los seis pares ya enumerados en este documento:
  `applications`, `module_resources`, `modules`, `role_modules`,
  `role_permissions` y `user_roles`. No se retiró ninguno; se debe determinar
  cuál índice está asociado a la constraint y revisar dependencias.
- **FK sin índice de soporte:** reportaron nueve hallazgos en total. Dentro del
  alcance RBAC están `menu_items.fk_menu_item_application`,
  `menu_permissions.fk_menu_permission_application`,
  `module_resources.module_resources_resource_id_fkey`,
  `role_modules.fk_role_modules_application`,
  `role_modules.role_modules_module_id_fkey`,
  `role_permissions.role_permissions_permission_id_fkey`,
  `role_permissions.role_permissions_resource_id_fkey` y
  `user_roles.user_roles_role_id_fkey`. El noveno es
  `security.user_access_log.fk_user_access_log_application`, fuera del alcance
  de esta auditoría. Cada caso requiere correlacionar el patrón de consulta y
  medir el plan antes de proponer un índice.
- **Índices no usados:** nueve hallazgos; algunos corresponden a módulos y
  navegación, y otros a `security.login_attempts`. Los contadores dependen del
  periodo de estadísticas y no son motivo suficiente para borrarlos.
- La migración de snapshots de árboles creó tres tablas en `security`, todas
  con RLS y sin grants para `anon`, `authenticated` o `service_role`; no añade
  índices RBAC ni cambia las reglas de unicidad.

## 2. Alcance y nombres de tablas

El código TypeORM usa `public.user_profiles` como perfil de usuario RBAC; no
declara una entidad pública llamada `users`. En Supabase puede existir además
`auth.users`, que es el usuario de Auth y no sustituye al perfil RBAC. Las
consultas incluyen `public.users`, `public.user_profiles` y `auth.users` para
identificar cuál existe y cómo se relacionan.

Tablas solicitadas:

- `users` / `user_profiles`
- `roles`
- `permissions`
- `user_roles`
- `role_permissions`
- `modules`
- `resources`
- `module_resources`
- `menu_permissions`

Se incluyen además `applications` y `role_modules` como tablas de contexto
para poder verificar los seis pares de índices equivalentes mencionados en el
plan de FASE 0.5.2. La tabla `security.permission_cache` queda fuera de esta
consulta específica salvo que se decida ampliar el alcance.

## 3. Evidencia disponible en el repositorio

1. La migración
   [`2026-11-29-phase-0.3-relationship-lifecycle.sql`](./database/migrations/2026-11-29-phase-0.3-relationship-lifecycle.sql)
   crea índices únicos para:
   - `user_roles(user_id, role_id)`
   - `role_modules(role_id, module_id)`
   - `role_permissions(role_id, resource_id)`
   - `module_resources(module_id, resource_id)`
   - `menu_permissions(menu_item_id, permission_id)`
2. Las entidades TypeORM declaran unicidad equivalente para dichas
   asociaciones. El código/migración no demuestra por sí mismo que la base
   activa tenga exactamente esos objetos ni que no existan duplicados.
3. La captura de catálogo recogida en
   [`FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md`](./FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md)
   reportó anteriormente seis pares candidatos a equivalencia:

   | Tabla | Objetos reportados en la captura anterior |
   |---|---|
   | `applications` | `applications_code_key` / `uq_applications_code` |
   | `module_resources` | `module_resources_module_id_resource_id_key` / `uq_module_resources_module_resource` |
   | `modules` | `uq_modules_app_internal_name` / `uq_modules_application_internal_name` |
   | `role_modules` | `role_modules_role_id_module_id_key` / `uq_role_modules_role_module` |
   | `role_permissions` | `role_permissions_role_id_resource_id_key` / `uq_role_permissions_role_resource` |
   | `user_roles` | `user_roles_user_id_role_id_key` / `uq_user_roles_user_role` |

   Esos nombres son pistas para comparar, **no confirmación de duplicados en
   el esquema actual**. Deben verificarse definición, orden de claves,
   `INCLUDE`, predicado, opciones, estado y constraint asociada.
4. El mismo documento cita una captura previa con 61 índices y 21 con cero
   escaneos en las estadísticas observadas, además de 59 constraints. Esos
   agregados no son resultados de esta conexión ni deben usarse por sí solos
   para retirar índices. Se debe capturar el `stats_reset` actual y su periodo.
5. El CSV de esquema y las entidades son evidencia de diseño, no sustituyen al
   catálogo desplegado.

## 4. Preguntas que responderá la ejecución

- ¿Qué tablas de usuario existen en `public` y `auth`, y cuáles son sus
  columnas?
- ¿Qué índices están declarados en `pg_indexes` para el alcance?
- ¿Cuáles son sus claves en orden, columnas `INCLUDE`, predicado, expresiones,
  definición, validez, disponibilidad y tamaño?
- ¿Qué índices respaldan PK/UNIQUE/EXCLUSION y cuáles son sus constraints?
- ¿Cuántas búsquedas/filas leídas reporta `pg_stat_user_indexes` desde el
  último reset visible?
- ¿Qué definiciones iguales son candidatas a índices duplicados?
- ¿Qué FKs no tienen un índice válido y listo cuyo prefijo de claves coincida
  con el orden de las columnas referenciadoras?
- ¿Qué estimaciones de filas y tamaños tienen las tablas incluidas?

Un FK sin índice no es automáticamente una acción de cambio; se reportará
como hallazgo para contrastarlo con consultas, cardinalidad y carga. Del mismo
modo, un contador de uso en cero no demuestra que un índice sea prescindible.

## 5. Consultas de auditoría de solo lectura

Ejecutar cada consulta por separado. Registrar entorno, fecha/hora, versión
PostgreSQL, rol de consulta y periodo de estadísticas. Todas las consultas son
`SELECT`; no cambian datos ni esquema.

### 5.1 Identidad de la conexión y periodo de estadísticas

```sql
SELECT
    current_database() AS database_name,
    current_user AS executing_role,
    current_setting('server_version') AS server_version,
    current_setting('TimeZone') AS timezone,
    current_timestamp AS captured_at,
    pg_size_pretty(pg_database_size(current_database())) AS database_size;

SELECT
    datname,
    stats_reset
FROM pg_stat_database
WHERE datname = current_database();
```

### 5.2 Existencia y columnas de las tablas de usuario/RBAC

```sql
WITH target_tables(schema_name, table_name) AS (
    VALUES
        ('public', 'users'),
        ('public', 'user_profiles'),
        ('auth', 'users'),
        ('public', 'roles'),
        ('public', 'permissions'),
        ('public', 'user_roles'),
        ('public', 'role_permissions'),
        ('public', 'modules'),
        ('public', 'resources'),
        ('public', 'module_resources'),
        ('public', 'menu_permissions'),
        ('public', 'applications'),
        ('public', 'role_modules')
)
SELECT
    t.schema_name,
    t.table_name,
    c.ordinal_position,
    c.column_name,
    c.data_type,
    c.udt_name,
    c.is_nullable,
    c.column_default
FROM target_tables t
LEFT JOIN information_schema.columns c
    ON c.table_schema = t.schema_name
   AND c.table_name = t.table_name
ORDER BY t.schema_name, t.table_name, c.ordinal_position;
```

Una tabla ausente aparecerá con columnas nulas. Las columnas pueden no ser
visibles si el rol de auditoría carece de permisos de catálogo.

### 5.3 Inventario solicitado de `pg_indexes`

```sql
SELECT
    schemaname AS schema_name,
    tablename AS table_name,
    indexname AS index_name,
    indexdef AS index_definition
FROM pg_indexes
WHERE (schemaname = 'public'
       AND tablename = ANY (ARRAY[
           'users',
           'user_profiles',
           'roles',
           'permissions',
           'user_roles',
           'role_permissions',
           'modules',
           'resources',
           'module_resources',
           'menu_permissions',
           'applications',
           'role_modules'
       ]))
   OR (schemaname = 'auth' AND tablename = 'users')
ORDER BY schema_name, table_name, index_name;
```

### 5.4 Constraints de las tablas incluidas

`conindid` en una FK identifica el índice de la tabla referenciada; no prueba
que haya un índice en la tabla hija para sus columnas FK.

```sql
WITH target_tables(schema_name, table_name) AS (
    VALUES
        ('public', 'users'),
        ('public', 'user_profiles'),
        ('auth', 'users'),
        ('public', 'roles'),
        ('public', 'permissions'),
        ('public', 'user_roles'),
        ('public', 'role_permissions'),
        ('public', 'modules'),
        ('public', 'resources'),
        ('public', 'module_resources'),
        ('public', 'menu_permissions'),
        ('public', 'applications'),
        ('public', 'role_modules')
)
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
    pg_get_constraintdef(con.oid, true) AS definition,
    backing_idx.relname AS backing_index
FROM pg_constraint con
JOIN pg_class tbl
    ON tbl.oid = con.conrelid
JOIN pg_namespace ns
    ON ns.oid = tbl.relnamespace
JOIN target_tables t
    ON t.schema_name = ns.nspname
   AND t.table_name = tbl.relname
LEFT JOIN pg_class backing_idx
    ON backing_idx.oid = NULLIF(con.conindid, 0)
ORDER BY ns.nspname, tbl.relname, con.contype, con.conname;
```

### 5.5 Detalle de índices y `pg_stat_user_indexes`

Separa claves de columnas `INCLUDE`; muestra el predicado, expresiones,
constraint asociada, validez y estado de preparación. Los contadores son
acumulados desde el último reset pertinente y pueden no representar carga
completa.

```sql
WITH target_tables(schema_name, table_name) AS (
    VALUES
        ('public', 'users'),
        ('public', 'user_profiles'),
        ('auth', 'users'),
        ('public', 'roles'),
        ('public', 'permissions'),
        ('public', 'user_roles'),
        ('public', 'role_permissions'),
        ('public', 'modules'),
        ('public', 'resources'),
        ('public', 'module_resources'),
        ('public', 'menu_permissions'),
        ('public', 'applications'),
        ('public', 'role_modules')
),
index_columns AS (
    SELECT
        i.indexrelid,
        array_agg(
            pg_get_indexdef(i.indexrelid, pos.n::integer, true)
            ORDER BY pos.n
        ) FILTER (WHERE pos.n <= i.indnkeyatts) AS key_columns,
        array_agg(
            pg_get_indexdef(i.indexrelid, pos.n::integer, true)
            ORDER BY pos.n
        ) FILTER (WHERE pos.n > i.indnkeyatts) AS include_columns
    FROM pg_index i
    CROSS JOIN LATERAL generate_series(1, i.indnatts::integer) AS pos(n)
    GROUP BY i.indexrelid, i.indnkeyatts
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
JOIN target_tables t
    ON t.schema_name = ns.nspname
   AND t.table_name = tbl.relname
JOIN pg_class idx
    ON idx.oid = i.indexrelid
JOIN pg_am am
    ON am.oid = idx.relam
JOIN index_columns cols
    ON cols.indexrelid = i.indexrelid
LEFT JOIN pg_stat_user_indexes stat
    ON stat.indexrelid = i.indexrelid
ORDER BY ns.nspname, tbl.relname, idx.relname;
```

### 5.6 Candidatos a índices estructuralmente duplicados

La salida identifica definiciones coincidentes dentro de una misma tabla,
incluyendo método, unicidad, orden/opciones, operador, collation, `INCLUDE` y
predicado. Son candidatos a revisión, no instrucciones para retirar objetos.

```sql
WITH target_tables(schema_name, table_name) AS (
    VALUES
        ('public', 'users'),
        ('public', 'user_profiles'),
        ('auth', 'users'),
        ('public', 'roles'),
        ('public', 'permissions'),
        ('public', 'user_roles'),
        ('public', 'role_permissions'),
        ('public', 'modules'),
        ('public', 'resources'),
        ('public', 'module_resources'),
        ('public', 'menu_permissions'),
        ('public', 'applications'),
        ('public', 'role_modules')
),
definitions AS (
    SELECT
        ns.nspname AS schema_name,
        tbl.relname AS table_name,
        idx.relname AS index_name,
        am.amname AS access_method,
        i.indisprimary AS is_primary,
        i.indisunique AS is_unique,
        i.indisvalid AS is_valid,
        i.indisready AS is_ready,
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
            FROM generate_series(1, i.indnkeyatts::integer) AS pos(n)
        ) AS key_columns,
        (
            SELECT array_agg(
                pg_get_indexdef(i.indexrelid, pos.n::integer, true)
                ORDER BY pos.n
            )
            FROM generate_series(
                i.indnkeyatts::integer + 1,
                i.indnatts::integer
            ) AS pos(n)
        ) AS include_columns
    FROM pg_index i
    JOIN pg_class tbl
        ON tbl.oid = i.indrelid
    JOIN pg_namespace ns
        ON ns.oid = tbl.relnamespace
    JOIN target_tables t
        ON t.schema_name = ns.nspname
       AND t.table_name = tbl.relname
    JOIN pg_class idx
        ON idx.oid = i.indexrelid
    JOIN pg_am am
        ON am.oid = idx.relam
)
SELECT
    schema_name,
    table_name,
    access_method,
    is_primary,
    is_unique,
    is_valid,
    is_ready,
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
    is_primary,
    is_unique,
    is_valid,
    is_ready,
    key_columns,
    include_columns,
    predicate,
    index_options,
    operator_classes,
    collations
HAVING count(*) > 1
ORDER BY schema_name, table_name, candidate_indexes;
```

### 5.7 Claves foráneas sin índice en la tabla referenciadora

Se considera cubierto un FK cuando existe un índice válido, listo, no parcial,
cuyas primeras columnas clave coinciden en el mismo orden con todas las
columnas del FK. Las columnas `INCLUDE` no cuentan como claves de búsqueda.

```sql
WITH target_tables(schema_name, table_name) AS (
    VALUES
        ('public', 'users'),
        ('public', 'user_profiles'),
        ('public', 'roles'),
        ('public', 'permissions'),
        ('public', 'user_roles'),
        ('public', 'role_permissions'),
        ('public', 'modules'),
        ('public', 'resources'),
        ('public', 'module_resources'),
        ('public', 'menu_permissions'),
        ('public', 'applications'),
        ('public', 'role_modules')
),
foreign_keys AS (
    SELECT
        con.oid,
        con.conrelid,
        con.conname,
        con.conkey,
        pg_get_constraintdef(con.oid, true) AS definition,
        ns.nspname AS schema_name,
        tbl.relname AS table_name
    FROM pg_constraint con
    JOIN pg_class tbl
        ON tbl.oid = con.conrelid
    JOIN pg_namespace ns
        ON ns.oid = tbl.relnamespace
    JOIN target_tables t
        ON t.schema_name = ns.nspname
       AND t.table_name = tbl.relname
    WHERE con.contype = 'f'
)
SELECT
    fk.schema_name,
    fk.table_name,
    fk.conname AS foreign_key_name,
    fk.definition
FROM foreign_keys fk
WHERE NOT EXISTS (
    SELECT 1
    FROM pg_index i
    WHERE i.indrelid = fk.conrelid
      AND i.indisvalid
      AND i.indisready
      AND i.indpred IS NULL
      AND i.indnkeyatts >= cardinality(fk.conkey)
      AND ARRAY(
          SELECT key_col.attnum::smallint
          FROM unnest(i.indkey) WITH ORDINALITY AS key_col(attnum, ordinality)
          WHERE key_col.ordinality <= cardinality(fk.conkey)
          ORDER BY key_col.ordinality
      ) = fk.conkey
)
ORDER BY fk.schema_name, fk.table_name, fk.conname;
```

### 5.8 Tamaño y actividad estimada de tablas

```sql
WITH target_tables(schema_name, table_name) AS (
    VALUES
        ('public', 'users'),
        ('public', 'user_profiles'),
        ('auth', 'users'),
        ('public', 'roles'),
        ('public', 'permissions'),
        ('public', 'user_roles'),
        ('public', 'role_permissions'),
        ('public', 'modules'),
        ('public', 'resources'),
        ('public', 'module_resources'),
        ('public', 'menu_permissions'),
        ('public', 'applications'),
        ('public', 'role_modules')
)
SELECT
    ns.nspname AS schema_name,
    tbl.relname AS table_name,
    tbl.reltuples::bigint AS estimated_rows,
    stat.n_live_tup AS estimated_live_rows,
    stat.n_dead_tup AS estimated_dead_rows,
    pg_size_pretty(pg_relation_size(tbl.oid)) AS table_size,
    pg_size_pretty(pg_indexes_size(tbl.oid)) AS indexes_size,
    pg_size_pretty(pg_total_relation_size(tbl.oid)) AS total_size,
    stat.seq_scan,
    stat.seq_tup_read,
    stat.idx_scan,
    stat.idx_tup_fetch,
    stat.last_analyze,
    stat.last_autoanalyze
FROM target_tables t
JOIN pg_namespace ns
    ON ns.nspname = t.schema_name
JOIN pg_class tbl
    ON tbl.relnamespace = ns.oid
   AND tbl.relname = t.table_name
LEFT JOIN pg_stat_user_tables stat
    ON stat.relid = tbl.oid
ORDER BY pg_total_relation_size(tbl.oid) DESC;
```

## 6. Resultado de esta ejecución

| Comprobación | Resultado |
|---|---|
| Conexión al PostgreSQL de Supabase | No establecida (`ENOTFOUND` en MCP; `ENETUNREACH` al probar la IPv6 resuelta localmente). |
| `SELECT version()` / identidad de la base | No ejecutado contra la base. |
| `pg_indexes` y definiciones | Pendiente de ejecutar. |
| `pg_constraint` y constraints asociados | Pendiente de ejecutar. |
| `pg_stat_user_indexes` y periodo | Pendiente de ejecutar. |
| Índices duplicados | Pendiente de comparar con catálogo activo; los seis pares de la sección 3 proceden de una captura anterior. |
| FKs sin índice | Pendiente de ejecutar. |
| Estadísticas de las tablas RBAC | Pendiente de ejecutar. |
| Migraciones o cambios de esquema | Ninguno realizado ni propuesto. |

## 7. Siguiente paso de la auditoría

Ejecutar las consultas de la sección 5 con un canal de solo lectura que alcance
el endpoint PostgreSQL. Como la configuración actual usa el endpoint directo
IPv6 y el entorno de ejecución carece de ruta IPv6, se requiere una conexión
con soporte de red adecuado o los datos de conexión del pooler oficial del
proyecto. No se debe inferir ni construir el hostname del pooler.

Después de recibir resultados, se completará la matriz por índice/FK con:
definición real, constraint y dependencias, validez, uso y periodo de
estadísticas, tamaño y limitaciones de la muestra. Los resultados de
`pg_stat_statements` y `EXPLAIN` se incorporarán solo si están disponibles y
son necesarios para explicar consultas críticas. Este informe no autoriza
eliminar ni crear índices.
