# Monitoring: health, usage y security

Rutas nuevas, bajo el prefijo global `/api/v1`:

- `GET /monitoring/health`
- `GET /monitoring/usage`
- `GET /monitoring/security`

Las consultas de los reportes son de solo lectura y requieren JWT y el permiso
existente `app_aim / resource_monitoring / 444` (`READ_ONLY`). El
`AccessAuditInterceptor` global continúa registrando cada solicitud en
`security.user_access_log`, como en las demás rutas; no se actualizan catálogos,
sesiones ni eventos de origen. Los DTO y respuestas están publicados en Swagger.

## Parámetros compartidos

| Parámetro | Regla |
| --- | --- |
| `startDate` | Opcional. Sin fecha inicial explícita se usa un período predeterminado de 30 días. |
| `endDate` | Opcional; sin él, el límite superior es la hora actual del servidor. |
| `application_id` | UUID opcional. Filtra filas relacionadas con esa aplicación; conserva filas globales o sin atribución. |
| `days` | Período predeterminado, de 1 a 365 días. |
| `page`, `limit` | Paginación, `page` de 1 a 1000 y `limit` de 1 a 100. |

`YYYY-MM-DD` representa días calendario de `America/Mexico_City`; el día final
es inclusivo y se convierte al inicio local del día siguiente. Los instantes
ISO deben llevar `Z` y se interpretan en UTC. Las consultas usan intervalos
`[inicio, fin)`, y los períodos explícitos no pueden superar 366 días. Las
agrupaciones locales usan la zona IANA en PostgreSQL, incluyendo sus reglas
históricas; las marcas de respuesta son instantes UTC.

## Health

Devuelve `catalogs_total`, conteos por tipo y aplicación (incluido
`application_id: null`), `catalog_issues`, `relations_total`,
`inactive_relations` y totales/lista de usuarios. Las listas comparten
`page`/`limit` y se paginan independientemente.

- Catálogos: estados `active = false` y reglas de cobertura ya usadas por el
  diagnóstico RBAC: roles sin permisos efectivos, módulos sin recursos,
  recursos sin permisos efectivos y menús sin elementos o roles efectivos.
  No se declara huérfano un catálogo sin regla de asignación obligatoria.
  En `catalogs_by_type`, `total` cuenta todos los registros del tipo, activos e
  inactivos, según el filtro de aplicación e incluyendo registros globales. Sin
  filtro cuenta todas las aplicaciones. `inactive` y `orphaned` cuentan
  incidencias; un registro puede tener más de una incidencia. `catalogs_total`
  y `catalogs_by_application.total` siguen contando incidencias, no registros.
- Relaciones: se consulta el estado propio de `user_roles`, `role_modules`,
  `module_resources`, `role_permissions`, `role_menus` y `menu_menu_items`.
  `role_permissions` expone sus tres extremos.
- Usuarios: los roles se consideran vigentes si la relación y el rol están
  activos. `WITHOUT_SESSIONS` significa que no hay una fila de sesión con
  `login_at` en el intervalo (no mide actividad API). Los perfiles inactivos
  también pueden aparecer en las listas de usuarios sin rol o sesión.
- `total_user` cuenta usuarios únicos con al menos un rol de la aplicación
  solicitada, independientemente del estado del perfil, la relación o el rol.
  Sin `application_id`, cuenta usuarios con roles de cualquier aplicación.
  No depende del período ni de la paginación. Todos los conteos de incidencias
  de usuario y `user_issues` se limitan a ese mismo conjunto de usuarios.
  Por ello, `users_without_roles_total` cuenta usuarios sin asignaciones
  vigentes en ese conjunto, no usuarios sin ninguna asignación.
- `INACTIVE_PROFILE` describe `user_profiles.active = false`; no afirma que
  Supabase Auth haya bloqueado la cuenta. Los registros incluyen ID y nombres;
  perfiles no exponen correo.

Ejemplo:

```json
{
  "generated_at": "2026-12-26T19:30:00.000Z",
  "period_start": "2026-11-26T19:30:00.000Z",
  "period_end": "2026-12-26T19:30:00.000Z",
  "application_id": "10000000-0000-4000-8000-000000000001",
  "page": 1,
  "limit": 25,
  "catalogs_total": 1,
  "catalogs_by_type": [
    { "type": "applications", "total": 1, "inactive": 0, "orphaned": 0 },
    { "type": "menu_items", "total": 0, "inactive": 0, "orphaned": 0 },
    { "type": "menus", "total": 0, "inactive": 0, "orphaned": 0 },
    { "type": "modules", "total": 0, "inactive": 0, "orphaned": 0 },
    { "type": "permissions", "total": 0, "inactive": 0, "orphaned": 0 },
    { "type": "resources", "total": 0, "inactive": 0, "orphaned": 0 },
    { "type": "roles", "total": 3, "inactive": 0, "orphaned": 1 }
  ],
  "catalogs_by_application": [
    {
      "application_id": "10000000-0000-4000-8000-000000000001",
      "total": 1,
      "inactive": 0,
      "orphaned": 1
    }
  ],
  "catalog_issues": [
    {
      "id": "00000000-0000-0000-0000-000000000001",
      "external_name": "Auditor",
      "internal_name": "auditor",
      "application_id": "10000000-0000-4000-8000-000000000001",
      "type": "roles",
      "reason": "rolesWithoutPermissions"
    }
  ],
  "relations_total": 0,
  "inactive_relations": [],
  "total_user": 2,
  "users_without_roles_total": 0,
  "inactive_users_total": 1,
  "users_without_sessions_total": 1,
  "user_issues": [
    {
      "user_id": "20000000-0000-4000-8000-000000000001",
      "display_name": "Usuario de ejemplo",
      "type": "INACTIVE_PROFILE",
      "reason": "El perfil está inactivo; esto no demuestra un bloqueo de autenticación.",
      "active": false
    },
    {
      "user_id": "20000000-0000-4000-8000-000000000001",
      "display_name": "Usuario de ejemplo",
      "type": "WITHOUT_SESSIONS",
      "reason": "No se creó ninguna sesión en el período solicitado.",
      "active": false
    }
  ]
}
```

Los IDs de catálogos se pueden consultar en las rutas de detalle ya existentes
para cada entidad.

## Usage

Integra cuatro secciones:

- `top_users`: ranking por filas de `public.user_sessions` con `login_at` en el
  intervalo y perfil relacionado; devuelve `session_count` y
  `total_sessions_period` como denominador.
  El nombre procede de `user_profiles.full_name`. Las IP se agregan a prefijos
  `/24` para IPv4 y `/48` para IPv6; nunca se devuelve la IP del host.
- `top_catalogs`: cada categoría usa únicamente solicitudes `ACCESS` registradas
  en `security.user_access_log` cuya ruta contiene el ID del elemento. La fuente
  no almacena el status HTTP. Esto no interpreta asignaciones RBAC como uso.
  `NO_USAGE_DATA` y `items: []` indican que no hay coincidencias **procesadas**
  para ese elemento en el intervalo; no demuestran ausencia de actividad.
  La nueva propiedad `coverage` recuerda consultar el estado del procesamiento.
- `session_series`: cuenta sesiones creadas por `login_at`. Usa hora local en
  intervalos locales de hasta 24 horas, día local hasta 27 días y semanas
  domingo-sábado para períodos mayores. Incluye intervalos parciales de inicio y
  fin, ceros y límites UTC `[period_start, period_end)`. La selección horaria
  conserva días locales completos en cambios históricos de horario.
- `api_activity`: solicitudes auditadas `ACCESS` agrupadas por aplicación y
  funcionalidad API. Las reglas explícitas de ruta y método están en la función
  de base de datos `security.monitoring_usage_resource`; el resto aparece como
  `unclassified`. `monitoring` se informa por separado e incluye consultas
  automáticas: no se pueden distinguir de las manuales con los datos actuales.
  Ningún recurso se atribuye a un menú específico. Esta métrica **no mide clics,
  visitas ni aperturas**, ni contiene estado HTTP. Un `application_id: null`
  significa aplicación no atribuida; al filtrar una aplicación se conservan
  también esos eventos, igual que en la métrica histórica.

`api_activity.items` se pagina por grupos `(application_id, resource)` con
`page` y `limit`; `total_items` es el total de grupos, no de solicitudes. Las
filas se ordenan por cantidad descendente, recurso y aplicación. Los campos
`last_processed_at`, `initial_reconciliation_complete` y `forward_caught_up`
se aplican tanto a `api_activity` como a `top_catalogs`: una marca nula indica
que el trabajo aún no ha corrido; `false` indica conciliación inicial pendiente
o que el cursor principal no ha alcanzado el último ID visible, respectivamente.
Incluso con ambos en `true`, una transacción tardía puede quedar pendiente hasta
el siguiente recorrido de conciliación. Verificar también la antigüedad de
`last_processed_at`; no existe garantía de retraso máximo si hay fallos o cola.

### Procesamiento y despliegue de Usage

- Habilitar `pg_cron` antes de aplicar la migración y aplicarla antes de
  desplegar la versión de la API. La migración comprueba que la extensión
  exista, pero no la crea ni modifica sus permisos. El rol que aplique la
  migración también debe poder programar un job en Supabase.
  El trabajo `monitoring-usage-preaggregation` corre cada minuto como el rol
  que lo programa; no depende de instancias de Vercel. No se ha aplicado a
  producción como parte de este cambio.
- El job procesa hasta 1.000 IDs nuevos y revisa hasta 1.000 IDs históricos por
  ejecución. Ambos recorridos avanzan por la llave primaria existente del log;
  el segundo se repite y detecta inserciones con ID menor que llegaron tarde.
  La inserción de IDs procesados y el incremento de resúmenes ocurren en la
  misma transacción; repetir lotes no duplica conteos. Un bloqueo transaccional
  evita trabajos simultáneos. El primer procesamiento y la conciliación pueden
  tardar mucho más de un minuto; revisar los indicadores y el historial de
  `cron.job_run_details` ante retrasos o errores.
- Los datos normalizados y los acumulados horarios están en `security`; no
  guardan IP, usuario, agente ni URL. Sus privilegios no se conceden a `PUBLIC`,
  `anon` ni `authenticated`. Si la conexión TypeORM usa un rol distinto del
  propietario, un administrador debe concederle únicamente `USAGE` en el
  esquema y `SELECT` sobre `monitoring_usage_events`,
  `monitoring_usage_catalog_hourly`, `monitoring_usage_resource_hourly` y
  `monitoring_usage_processor`; el trabajo requiere sus propios privilegios de
  escritura y ejecución. El endpoint conserva sus guards y permisos existentes.
- Para horas UTC completas se suman los acumulados; los dos extremos parciales
  se leen de eventos normalizados, sin escanear el historial de URLs ni aplicar
  expresiones regulares en cada reporte. Se mantienen los límites precisos
  `[inicio, fin)` y el cálculo de fechas de Ciudad de México existente.
- El procesamiento supone un log de accesos inmutable: actualizaciones o
  borrados de filas ya procesadas no modifican automáticamente los resúmenes.
  Para reconstruirlos, un operador autorizado puede ejecutar en una transacción
  el bloqueo `pg_advisory_xact_lock(18273645, 20261227)`, vaciar solo las tres
  tablas `monitoring_usage_events`, `monitoring_usage_catalog_hourly` y
  `monitoring_usage_resource_hourly`, y restablecer a cero ambos cursores,
  `initial_reconciliation_complete = false` y `last_processed_at = null` en
  `monitoring_usage_processor`. No se borra `user_access_log`. El cron volverá
  a llenar los resúmenes; durante la reconstrucción las respuestas son parciales.
  Realizar esta operación en una ventana controlada, con respaldo y supervisión.
- Antes del cambio, una medición puntual de solo lectura para el período del
  1 al 26 de diciembre de 2026 mostró un escaneo secuencial de 11.146 filas del
  log y 314 ms de ejecución para un conteo simplificado con extracción de UUID
  (`EXPLAIN ANALYZE`, caché caliente). No es una medición completa del endpoint
  ni una garantía de latencia. Las tablas nuevas llevan índices para sus accesos;
  no se ha agregado un índice al log original. Después del despliegue y del
  backfill, comparar planes, buffers, latencia, volumen y costo con rangos y
  carga representativos antes de realizar ajustes adicionales.
- La prueba SQL aislada de Usage usa `MONITORING_PGLITE_MODULE` para indicar
  la ruta de una instalación externa de `@electric-sql/pglite` y
  `NODE_OPTIONS=--experimental-vm-modules`. Sin esa variable Jest la omite;
  la prueba verifica el error cuando falta `pg_cron`, pero no instala ni
  programa el job, que debe verificarse en el entorno de despliegue.

Ejemplo abreviado:

```json
{
  "top_users": {
    "total_sessions_period": 18,
    "total_users": 2,
    "page": 1,
    "limit": 25,
    "items": [
      {
        "user_id": "00000000-0000-0000-0000-000000000001",
        "display_name": "Usuario de ejemplo",
        "session_count": 12,
        "ips": [{ "ip": "203.0.113.0/24", "session_count": 12 }]
      }
    ]
  },
  "top_catalogs": {
    "coverage": "Solo eventos procesados; revise el estado en api_activity.",
    "categories": [
      {
        "category": "roles",
        "metric": "Solicitudes API ACCESS auditadas con el ID del registro en la ruta.",
        "status": "NO_USAGE_DATA",
        "total_items": 0,
        "limit": 25,
        "items": []
      }
    ]
  },
  "session_series": {
    "granularity": "hour",
    "items": [
      {
        "period_start": "2026-12-26T19:00:00.000Z",
        "period_end": "2026-12-26T20:00:00.000Z",
        "granularity": "hour",
        "session_count": 0
      }
    ]
  },
  "api_activity": {
    "metric": "Solicitudes ACCESS auditadas clasificadas por ruta y método; no son visitas ni clics.",
    "period_start": "2026-12-26T06:00:00.000Z",
    "period_end": "2026-12-27T06:00:00.000Z",
    "last_processed_at": "2026-12-27T06:01:00.000Z",
    "initial_reconciliation_complete": true,
    "forward_caught_up": true,
    "page": 1,
    "limit": 25,
    "total_items": 2,
    "items": [
      {
        "application_id": "10000000-0000-4000-8000-000000000001",
        "resource": "monitoring",
        "request_count": 40,
        "last_used_at": "2026-12-26T21:30:00.000Z"
      },
      {
        "application_id": null,
        "resource": "unclassified",
        "request_count": 2,
        "last_used_at": "2026-12-26T20:00:00.000Z"
      }
    ]
  }
}
```

## Security

- `security_events` agrupa por día local, severidad y etiqueta `action`
  registrada, sin catálogo cerrado.
- `login_failures` incluye solo filas fallidas de
  `security.login_attempts` y `security.unattributed_login_attempts`. Agrupa por
  día local, `failure_reason` y correo enmascarado (`***@dominio`); nunca retorna
  el usuario local, IP, token ni metadata de evento.
- `risk_indicators` informa sospechas agregadas, no ataques confirmados. Usa
  ventanas fijas alineadas a UTC, sin revelar IP/cuenta. `count` es el pico
  observado en una ventana; una reutilización de refresh token auditada genera
  al menos una señal `LOW`, y su total se informa en `evidence`. El conteo de eventos
  `BRUTE_FORCE_SUSPECTED` es corroboración en el mismo período, no correlación
  por identidad. El reuso de refresh token se lee del evento de auditoría
  `REFRESH_TOKEN_REUSE_DETECTED`. Los eventos de token considerados son
  `JWT_EXPIRED`, `JWT_INVALID`, `JWT_INVALID_SIGNATURE`, `JWT_MALFORMED` y las
  etiquetas repetidas ya registradas.
- Umbrales: `SECURITY_BRUTE_FORCE_THRESHOLD` (5),
  `SECURITY_BRUTE_FORCE_WINDOW_SECONDS` (120),
  `SECURITY_CREDENTIAL_STUFFING_THRESHOLD` (5),
  `SECURITY_REPEAT_THRESHOLD` (5) y `SECURITY_REPEAT_WINDOW_SECONDS` (120).
  Las ventanas aceptan de 1 a 3600 segundos para fuerza bruta y hasta 86400
  segundos para tokens; los umbrales deben estar entre 2 y 2147483647. Los
  valores predeterminados conservan el umbral base de detección de intentos;
  límites inválidos producen un error explícito.

Ejemplo abreviado:

```json
{
  "security_events": [
    {
      "local_date": "2026-12-26",
      "severity": "WARNING",
      "event_type": "JWT_EXPIRED",
      "count": 3
    }
  ],
  "login_failures": [
    {
      "local_date": "2026-12-26",
      "email": "***@example.com",
      "failure_reason": "INVALID_CREDENTIALS",
      "count": 4
    }
  ],
  "risk_indicators": [
    {
      "indicator": "BRUTE_FORCE_POTENTIAL",
      "level": "LOW",
      "count": 2,
      "window_seconds": 120,
      "evidence": {
        "qualifying_windows": 0,
        "correlated_security_events": 0
      }
    }
  ]
}
```

## Validación pendiente por ambiente

La implementación se contrastó con entidades TypeORM y migraciones presentes
en el repositorio. La lectura del catálogo remoto de Supabase fue denegada en
esta sesión, por lo que no se verificó el esquema desplegado ni se ejecutó
`EXPLAIN ANALYZE`. Antes de desplegar, contrastar columnas/FK del proyecto y
revisar planes para los rangos representativos, en especial el escaneo de
`user_access_log` por período y las agregaciones de intentos fallidos.
