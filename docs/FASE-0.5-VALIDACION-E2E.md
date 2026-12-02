# Validación E2E — FASE 0.5

**Fecha de ejecución:** 2026-12-01  
**Resultado general:** **FASE 0.5 = NO CERRADA**  
**Cambios realizados:** solo este documento. No se ejecutaron migraciones, DML,
mutaciones RBAC ni cambios de código.

## Resumen ejecutivo

La primera ejecución quedó bloqueada por autenticación: la firma del JWT no
coincidió con el `JWT_SECRET` configurado para el API local y sus cuatro
solicitudes respondieron 401. Posteriormente se recibió evidencia aportada por
el usuario con cuerpos JSON de `access-tree`, `menu-tree` y `system-tree`.
Esos cuerpos son funcionalmente consistentes con el payload del snapshot
persistido. Sin embargo, la evidencia posterior no incluye status HTTP,
tiempos, una segunda lectura de `access-tree` ni una traza de
invalidación/rebuild. Por ello no demuestra el ciclo E2E completo.

La base sí contiene un snapshot vigente para el usuario, con revisiones
global/usuario `1/0`. `security.permission_cache` contiene 11 filas; una
comparación read-only de sus claves activas con las relaciones RBAC dio 11
esperadas, 0 faltantes y 0 adicionales. Esto no sustituye una reconstrucción
ejecutada mediante el flujo oficial.

Los planes SQL puntuales no evidencian una acción de índice inmediata para la
muestra observada. Los índices duplicados y las FKs sin cobertura que aparecen
en la auditoría previa siguen documentados y diferidos hasta medir carga real y
revisar constraints. La subfase 0.5.2 se considera cerrada solo respecto al
criterio de no requerir un cambio inmediato; no equivale a certificar índices
óptimos para cargas futuras.

## Entorno, alcance y seguridad de evidencia

- API probada: `http://127.0.0.1:3000/api/v1`.
- El host Supabase configurado en `.env` coincide con el URL devuelto por el
  MCP. Se omite el URL completo del documento.
- Base PostgreSQL `postgres`, versión `17.11`, rol SQL `postgres`, tamaño
  reportado `13 MB`.
- Usuario objetivo: `abc97121-c050-4bbe-a6e1-b39ccb68da0b`.
- No se copia el JWT ni la clave HMAC a este informe.
- Se decodificó el payload localmente y se comprobó la firma contra el
  `JWT_SECRET` configurado sin mostrar ni almacenar el secreto.
- El `GET` denegado no dejó filas nuevas de rutas de árboles en
  `security.user_access_log` en la ventana revisada. No se realizó ningún
  `POST` ni se intentó limpiar logs.
- El MCP devolvió un 502 transitorio en una consulta de solo lectura; una
  consulta posterior confirmó conexión a PostgreSQL. No se ejecutó SQL cuando
  se recibió el 502.

## Prueba 1 — Login y validación del token

### Payload decodificado

```json
{
  "sub": "abc97121-c050-4bbe-a6e1-b39ccb68da0b",
  "uid": "ad07de09-1a68-4cc2-a944-75a555433beb",
  "email": "admin@crm.com",
  "roles": ["IAM_ADMIN", "TESTER", "ADMINISTRADOR"],
  "permissions": {
    "IAM": {
      "MODULES": ["777"],
      "RESOURCES": ["777"],
      "PERMISSIONS": ["777"],
      "IAM_USERS": ["810"],
      "AUDIT": ["777"],
      "NAVIGATION": ["777"],
      "APPLICATIONS": ["777"],
      "USERS": ["777"],
      "ROLES": ["777"]
    },
    "TEST_MENT": {
      "TESTEAR": ["400"],
      "IAM_USERS": ["400"]
    }
  },
  "sessionId": "63d63a83-137e-494a-b3b9-a0468b08efa2",
  "iat": 1796141081,
  "exp": 1796169881
}
```

| Comprobación | Resultado |
|---|---|
| `sub` | Coincide con el usuario objetivo |
| `email` | Coincide con `admin@crm.com` |
| Roles | Coinciden con `IAM_ADMIN`, `TESTER`, `ADMINISTRADOR` |
| `iat` | `2026-12-01T16:04:41Z` |
| `exp` | `2026-12-02T00:04:41Z`; posterior a la hora de ejecución |
| Firma contra `JWT_SECRET` local | **No coincide** |
| Sesión en `public.user_sessions` | Existe y está activa; `logout_at IS NULL` |
| Resultado de autenticación del API | **401 Unauthorized** |

El payload decodificado por sí solo no prueba autenticidad. La causa observada
del 401 es una incompatibilidad entre la firma del token proporcionado y el
secreto que valida el API local; la sesión activa descarta que la fila de sesión
esté ausente o cerrada. No se concluye que el token sea inválido para otro
emisor/entorno, solo que este API local no lo acepta.

Consulta SQL de comprobación de sesión:

```sql
SELECT id, user_id, active, login_at, logout_at
FROM public.user_sessions
WHERE id = '63d63a83-137e-494a-b3b9-a0468b08efa2'
  AND user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b';
```

Resultado: una fila; `active = true`, `logout_at = NULL`,
`login_at = 2026-12-01 16:04:41.497+00`.

## Prueba 2 — Estado inicial del snapshot

Consultas ejecutadas:

```sql
SELECT user_id, global_revision, user_revision, generated_at
FROM security.permission_tree_snapshots
WHERE user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b';

SELECT revision
FROM security.permission_tree_cache_state;

SELECT *
FROM security.permission_tree_user_state
WHERE user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b';
```

Resultado inicial y posterior a las solicitudes rechazadas:

| `user_id` | `global_revision` snapshot | `user_revision` snapshot | `generated_at` UTC | revisión global actual | estado usuario |
|---|---:|---:|---|---:|---|
| `abc97121-c050-4bbe-a6e1-b39ccb68da0b` | 1 | 0 | `2026-12-01 04:16:53.522338+00` | 1 | Sin fila; revisión efectiva 0 |

Las revisiones del snapshot son actuales (`1 = 1`, `0 = COALESCE(NULL, 0)`).
El snapshot ya existía antes de esta ejecución; esto no demuestra generación
por una petición de esta validación.

El payload existente, inspeccionado en la consulta de evidencia inicial, resume:

- 2 aplicaciones (`CRM`, `IAM`).
- 3 módulos en total; 2 recursos y 3 referencias a permisos en el árbol.
- 3 roles (`IAM_ADMIN`, `TESTER`, `ADMINISTRADOR`).
- 1 menú con 1 elemento en `payload.menus`; el acceso por aplicación incluye
  los menús asociados.

Este resumen describe el JSON persistido, no una respuesta HTTP autenticada.

## Pruebas 3–7 — Access tree, snapshot posterior, reutilización, menu tree y system tree

Se enviaron cuatro solicitudes HTTP secuenciales con el bearer provisto:

| Ruta | Estado | Tiempo cliente | Bytes | Respuesta |
|---|---:|---:|---:|---|
| `GET /users/{userId}/access-tree` (1) | 401 | 41.929 ms | 43 | `{"message":"Unauthorized","statusCode":401}` |
| `GET /users/{userId}/access-tree` (2) | 401 | 2.974 ms | 43 | `{"message":"Unauthorized","statusCode":401}` |
| `GET /users/{userId}/menu-tree` | 401 | 1.994 ms | 43 | `{"message":"Unauthorized","statusCode":401}` |
| `GET /users/{userId}/system-tree` | 401 | 1.765 ms | 43 | `{"message":"Unauthorized","statusCode":401}` |

Las rutas de árboles requieren `IAM / USERS / 444`; los claims decodificados
contienen `IAM.USERS = ["777"]`, pero el guard JWT rechaza antes de autorizar
porque no valida la firma local. No se obtuvo respuesta de árbol en esa primera
ejecución.

- **Prueba 3:** la primera ejecución falló con 401. El cuerpo JSON posterior
  aportado por el usuario sí contiene el árbol, pero no incluye status, tiempo
  ni tamaño de respuesta.
- **Prueba 4:** el snapshot siguió existiendo y con revisiones vigentes tras las
  llamadas denegadas de la primera ejecución. La evidencia posterior también
  contiene la fila del snapshot, con las mismas revisiones y payload
  funcionalmente igual a `access-tree`; no demuestra si esa respuesta hizo hit
  o reconstrucción live.
- **Prueba 5:** la primera diferencia de tiempos (`-38.955 ms`) compara dos
  respuestas 401 y no mide la caché. El material posterior contiene solo una
  respuesta `access-tree`, sin tiempos ni lectura `generated_at` antes/después;
  hit y reutilización siguen sin verificar.
- **Prueba 6:** el cuerpo posterior de `menu-tree` contiene un menú y un
  elemento. Coincide con `payload.menus`; status y tiempo no constan.
- **Prueba 7:** el cuerpo posterior de `system-tree` contiene la misma
  estructura de acceso, con `generatedAt =
  2026-12-01T16:23:57.346Z`. Ese campo pertenece al wrapper HTTP y no demuestra
  regeneración del snapshot.

### Resumen de los cuerpos JSON posteriores

El adjunto `Pasted text #1.txt` contiene las respuestas observadas en
`http://localhost:3000/api/v1`:

| Ruta | Contenido del cuerpo | Status / tiempo / tamaño |
|---|---|---|
| `GET /users/{userId}/access-tree` | Usuario `admin@crm.com`; aplicaciones CRM e IAM; roles IAM_ADMIN, TESTER y ADMINISTRADOR; 3 módulos, 2 recursos y permisos 810/400 | No incluidos |
| `GET /users/{userId}/menu-tree` | `Administración General` con un elemento `ADMIN_Mod_IAM_AppCodeIAM_ITEM_1` | No incluidos |
| `GET /users/{userId}/system-tree` | Misma estructura de acceso que `access-tree`; `generatedAt` arriba indicado | No incluidos |

En los tres cuerpos el usuario se presenta como
`Norma EStela Juarez Jimenez`. El árbol de acceso incluye `CRM Comercial`
(`settings`, sin recursos) y `Identity Access Management` (módulo IAM con
`IAM_USERS` y `TESTEAR`, y módulo Navigation sin recursos). El menú en
`access-tree`/`system-tree` incluye el permiso requerido `TESTER_READ` (`400`);
`menu-tree` devuelve el menú de navegación sin ese enriquecimiento. Esto es
coherente con las formas públicas distintas de los tres endpoints.

La fila SQL del snapshot incluida en el adjunto mantiene `global_revision = 1`,
`user_revision = 0` y `generated_at = 2026-12-01 04:16:53.522338+00`. Su
`payload.accessTree.applications` y `payload.menus` coinciden con los cuerpos
recibidos. El `generatedAt` de `system-tree` (`16:23:57Z`) no es el
`generated_at` persistido del snapshot.

Consulta final de snapshot/revisiones y caché:

```sql
SELECT
    g.revision AS global_revision,
    s.user_revision,
    s.generated_at,
    s.global_revision = g.revision
      AND s.user_revision = COALESCE(u.revision, 0) AS revisions_current,
    (SELECT count(*)
     FROM security.permission_cache pc
     WHERE pc.user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b')
      AS permission_cache_count
FROM security.permission_tree_snapshots s
JOIN security.permission_tree_cache_state g ON g.singleton_id = 1
LEFT JOIN security.permission_tree_user_state u ON u.user_id = s.user_id
WHERE s.user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b';
```

Resultado: revisión global 1, revisión snapshot de usuario 0,
`revisions_current = true`, `permission_cache_count = 11`; `generated_at` no
cambió respecto a la lectura inicial.

## Pruebas 8–10 — Invalidación RBAC, permission cache y regeneración

**No se ejecutó mutación RBAC.** Se identificó una relación inactiva del usuario
en `public.user_roles` apta para una posible prueba de campo de auditoría, pero
cualquier `UPDATE` dispara triggers que eliminan filas de
`security.permission_cache`. El endpoint oficial de reconstrucción
`POST /api/v1/permissions/cache/rebuild-user/:userId` requiere autenticación;
el JWT disponible es rechazado por el mismo guard. Hacer DML de todas formas
dejaría la caché sin el flujo de recuperación verificado y no sería seguro.

Estado antes/después: sin DML, sin migraciones, sin triggers invocados; la
revisión global permaneció en 1, el estado de usuario siguió sin fila (revisión
efectiva 0), el snapshot conservó revisiones `1/0` y la caché conservó 11 filas.
Por tanto, no existe evidencia de invalidación ni de regeneración y no hubo
necesidad de reconstruir `permission_cache` en esta ejecución.

Conteo solicitado:

```sql
SELECT COUNT(*)
FROM security.permission_cache
WHERE user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b';
```

Resultado: `11`.

Comprobación de consistencia por claves activas, solo lectura:

```sql
WITH calculated AS (
    SELECT DISTINCT ur.user_id, rp.application_id, rp.resource_id, p.permission_code
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b'::uuid
      AND ur.active = true
      AND rp.active = true
      AND p.active = true
      AND rp.application_id IS NOT NULL
),
cached AS (
    SELECT DISTINCT user_id, application_id, resource_id, permission_code
    FROM security.permission_cache
    WHERE user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b'::uuid
      AND active = true
)
SELECT
    (SELECT count(*) FROM calculated) AS calculated_keys,
    (SELECT count(*) FROM cached) AS cached_keys,
    (SELECT count(*) FROM (
        SELECT * FROM calculated EXCEPT SELECT * FROM cached
    ) AS missing) AS missing_from_cache,
    (SELECT count(*) FROM (
        SELECT * FROM cached EXCEPT SELECT * FROM calculated
    ) AS extra) AS extra_in_cache;
```

Resultado: `calculated_keys = 11`, `cached_keys = 11`,
`missing_from_cache = 0`, `extra_in_cache = 0`. Esto confirma paridad de claves
para el estado actual; no es una ejecución del rebuild oficial ni valida el
proceso de escritura transaccional.

- **Prueba 8:** no ejecutada; se evitó dejar una mutación sin rebuild oficial.
- **Prueba 9:** no hubo invalidación. Caché actual sin diferencias por clave;
  no se reconstruyó porque no fue tocada.
- **Prueba 10:** no ejecutada; no hubo cambio de RBAC/revisión que pudiera
  demostrar regeneración. Que `generated_at` permanezca igual es esperado al no
  haber mutación y no acredita regeneración.

## Prueba 11 — Paridad live vs. snapshot

**Paridad parcial observada; live-vs-snapshot no demostrado.** Los cuerpos
posteriores de `access-tree` y `menu-tree` coinciden funcionalmente con
`payload.accessTree.applications` y `payload.menus` del snapshot aportado. Esto
verifica consistencia entre la respuesta recibida y la fila persistida, pero no
es una comparación independiente con una construcción live: no se conoce si el
endpoint devolvió un hit del snapshot o construyó el mismo árbol en vivo.

El código revisado conserva un fallback a `buildTreeSnapshot` cuando falla la
lectura del snapshot, pero en esta ejecución no se provocó ni se observó ese
fallback en runtime. Requiere una validación autenticada/integrada posterior.

## Prueba 12 — EXPLAIN ANALYZE

Se ejecutó `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` sobre la lectura de
revisiones/snapshot usada por `TreeSnapshotService`. Resultado: Nested Loop e
index scans por las PK de estado global, estado de usuario y snapshot.

| Medida | Lectura snapshot |
|---|---:|
| Coste total estimado | 7.15 |
| Planning Time | 0.879 ms |
| Execution Time | 0.816 ms |
| Buffers compartidos durante planificación | 129 hit, 0 read |
| Buffers compartidos durante ejecución | 9 hit, 0 read, 0 dirtied, 0 written |

Para representar la travesía relacional central del árbol se midió el siguiente
SELECT de joins, filtrado al usuario:

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT a.id AS application_id, a.code, a.name AS application_name,
       rm.role_id, r.internal_name AS role_internal_name,
       rm.module_id, m.internal_name AS module_internal_name,
       mr.resource_id, res.internal_name AS resource_internal_name,
       rp.permission_id, p.permission_code
FROM public.user_roles ur
JOIN public.roles r
  ON r.id = ur.role_id AND r.active = true
JOIN public.role_modules rm
  ON rm.role_id = ur.role_id AND rm.active = true
JOIN public.applications a
  ON a.id = rm.application_id AND a.active = true
JOIN public.modules m
  ON m.id = rm.module_id AND m.active = true
JOIN public.module_resources mr
  ON mr.module_id = rm.module_id AND mr.active = true
JOIN public.resources res
  ON res.id = mr.resource_id AND res.active = true
JOIN public.role_permissions rp
  ON rp.role_id = ur.role_id
 AND rp.resource_id = mr.resource_id
 AND rp.active = true
JOIN public.permissions p
  ON p.id = rp.permission_id AND p.active = true
WHERE ur.user_id = 'abc97121-c050-4bbe-a6e1-b39ccb68da0b'::uuid
  AND ur.active = true;
```

| Medida | Travesía relacional |
|---|---:|
| Coste total estimado | 8.09 |
| Planning Time | 70.166 ms |
| Execution Time | 9.147 ms |
| Filas devueltas | 1 |
| Buffers compartidos durante planificación | 795 hit, 0 read |
| Buffers compartidos durante ejecución | 106 hit, 1 read, 0 dirtied, 0 written |

Este SQL es una consulta representativa de joins, **no el SQL exacto del
endpoint**: `UsersService.buildAccessTree` usa varias consultas TypeORM
separadas y realiza composición en memoria. Los planes son una medición
puntual, no de carga, y no deben compararse como si fueran la misma consulta:
snapshot = lectura indexada; travesía = join relacional. No se infiere una
mejora E2E ni p50/p95 de estos valores.

## Incidencias de ejecución auxiliares

- Una lectura SQL de solo lectura recibió HTTP 502 transitorio del MCP; el
  siguiente intento funcionó y confirmó PostgreSQL 17.11. No hubo cambios de
  datos asociados.
- La primera consulta auxiliar de paridad de caché tuvo error de sintaxis
  PostgreSQL `42601` por un paréntesis faltante. Se corrigió y la consulta
  repetida devolvió los resultados `11/11/0/0` documentados arriba. No produjo
  cambios de datos.
- No se considera que estos errores auxiliares cambien el resultado funcional
  de las pruebas E2E; se dejan registrados por trazabilidad.

## Hallazgos, riesgos abiertos y recomendaciones

1. **Bloqueo de autenticación:** obtener un token emitido con la misma clave
   configurada en el API local, o alinear explícitamente el entorno emisor y
   validador. No copiar el token al informe.
2. **Invalidación/rebuild sin probar:** repetir la prueba solo cuando el
   endpoint oficial de reconstrucción pueda autenticarse; capturar SQL antes y
   después de la mutación, reconstruir inmediatamente tras invalidar y verificar
   filas y revisiones.
3. **Snapshot:** probar hit, miss, invalidación, regeneración y fallback en una
   sesión autenticada; comparar JSON funcionalmente, excluyendo metadatos
   variables como `generatedAt`.
4. **Índices:** la auditoría previa documenta duplicados y FKs sin índices de
   soporte. No se justifica crear/eliminar índices a partir de una consulta
   puntual y tablas pequeñas; correlacionar con constraints, volumen y consultas
   representativas antes de intervenir.
5. **Permission cache:** la paridad de claves actual no detecta problemas de
   concurrencia, errores parciales o resultado del endpoint de rebuild; añadir
   esas comprobaciones a la siguiente ejecución E2E autorizada.

Referencias previas: [FASE-0.5-VALIDACION-FINAL.md](./FASE-0.5-VALIDACION-FINAL.md),
[FASE-0.5.2-AUDITORIA-INDICES.md](./FASE-0.5.2-AUDITORIA-INDICES.md) y
[FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md](./FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md).

## Estado por subfase y veredicto

| Subfase | Estado | Evidencia y justificación |
|---|---|---|
| **0.5.1 — Permission Cache** | **NO CERRADA** | Las 11 claves activas actuales coinciden con las 11 calculadas (0 faltantes/extras), pero no se ejecutó el rebuild oficial E2E. No hay prueba de invalidación y reconstrucción del flujo real. |
| **0.5.2 — Índices** | **CERRADA para el criterio de acción inmediata** | El plan puntual no identifica un índice cuya creación/eliminación sea obligatoria ahora; las consultas y hallazgos estructurales existentes están documentados y se difieren justificadamente hasta tener workload/constraints. No certifica rendimiento futuro. |
| **0.5.3 — Árboles/snapshot** | **NO CERRADA** | Hay snapshot vigente y plan de lectura indexado, pero no se probó generación/reutilización/invalidez/regeneración por HTTP, paridad live-vs-snapshot ni fallback runtime. |

### Veredicto final

**FASE 0.5 = NO CERRADA.**

La evidencia basta para confirmar el estado vigente del snapshot, la consistencia
actual de las claves de `permission_cache` y que no se requiere una intervención
inmediata de índices para la muestra medida. No demuestra el ciclo E2E central
de FASE 0.5: las rutas autenticadas fueron rechazadas por la firma del JWT, no
se ejecutó la mutación reversible ni su rebuild oficial, y no se obtuvo paridad
funcional live-vs-snapshot ni regeneración posterior.
