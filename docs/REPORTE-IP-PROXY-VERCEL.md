# Reporte: IP del cliente detras de Vercel

## Evidencia y diagnostico

Las capturas muestran registros recientes con `127.0.0.1` en
`security.login_attempts`, `security.user_access_log`, `security.security_events`
y `security.audit_log`; tambien muestran registros anteriores con otra IP.
El usuario confirmo que el backend recibe trafico exclusivamente por Vercel,
que desplego la version anterior con `CLIENT_IP_SOURCE=vercel` y que sigue
observando filas nuevas con loopback. No se inspeccionaron los logs, cabeceras
ni configuracion efectiva del despliegue remoto, por lo que la causa concreta
de esas filas sigue sin verificarse.

### Causa confirmada en codigo e hipotesis pendiente

En `ab2882a`, el middleware extraia el primer elemento de `X-Forwarded-For`.
En `3b55a23` se sustituyo por `request.ip` o el socket. Como no se configura
`trust proxy`, Express usa por defecto la direccion del socket: el cambio
explica por que ese codigo puede guardar loopback detras de un proxy. La
configuracion actual por defecto tambien es `direct`, y usa el socket.

Esta regresion de codigo esta confirmada; **no esta confirmada la causa de las
filas mas recientes**. El usuario indico que activo modo `vercel`, pero no se
verificaron en el runtime el despliegue servido, las variables ni las
cabeceras. Tambien podria existir una llamada servidor-servidor o un proxy
intermedio; no se ha establecido la ruta del frontend. La direccion historica
de una fila no demuestra que siempre fuera la del navegador.

Consulta agregada de solo lectura en Supabase para el 26 de diciembre de 2026
(UTC): `audit_log` 10/10 filas loopback, `login_attempts` 7/7,
`user_access_log` 33/33, `security_events` 2/2 y `user_sessions` 3/3.
Las sesiones tambien muestran loopback en fechas anteriores. En `user_access_log` tambien
hubo tres filas loopback el 23 de diciembre; no se afirma que todas procedan de
produccion. La hora y version efectiva del despliegue deben compararse por
separado. Una IP compartida puede correlacionar incorrectamente clientes
distintos en deteccion de fuerza bruta.

## Solucion implementada

`ClientIpService` centraliza la resolucion para el contexto de auditoria, login
por contrasena, callback OAuth y rechazos JWT. Los servicios existentes usan
ese resultado para los intentos y sesiones, `audit_log`, `user_access_log` y
eventos JWT en `security_events`. Las alertas globales agregadas pueden tener
`security_events.ip` nula por diseno: se correlacionan por hashes y su
evidencia individual permanece en los intentos. No se cambia el modelo SQL.

La configuracion `CLIENT_IP_SOURCE` admite:

| Valor | Comportamiento |
| --- | --- |
| `direct` | Predeterminado. Usa la IP del socket; ignora cabeceras enviadas por el cliente. |
| `vercel` | Prioriza `X-Vercel-Forwarded-For`; si no existe usa `X-Forwarded-For`. Requiere `VERCEL=1`. |

Vercel documenta que ambas cabeceras son equivalentes, aunque un proxy
adicional puede sobrescribir `X-Forwarded-For`. El encabezado elegido debe
contener una sola IP valida. Si el encabezado especifico de Vercel existe pero
es invalido no se sustituye por el otro. Si falta, es invalido, contiene
varias direcciones, o indica loopback o direccion no especificada, se trata
como IP desconocida y se registra `CLIENT_IP_UNAVAILABLE` con el nombre de la
cabecera, sin su valor. Sin IP no se ejecuta el criterio de fuerza bruta por
IP para ese intento; la deteccion por identidad disponible continua.
Se normalizan IPv4, IPv6 e IPv4 mapeada en notacion decimal o hexadecimal.
No se aceptan puertos, zonas IPv6, listas de IP ni texto invalido. La validez
sintactica no demuestra que una direccion sea publica ni que pertenezca al
usuario. Direcciones privadas y rangos reservados sintacticamente validos no
se rechazan automaticamente: su atribucion depende de la frontera de confianza.
En modo directo, loopback puede representar un cliente local legitimo; las
direcciones no especificadas y el socket ausente producen `null`.
Configuraciones invalidas fallan al iniciar. No se activa globalmente
`trust proxy`, por lo que tampoco se cambia el tratamiento de host o protocolo.
Al iniciar se informa `CLIENT_IP_CONFIG` con la fuente activa y se advierte
`CLIENT_IP_CONFIG_WARNING` si se detecta Vercel con modo directo. Si las dos
cabeceras validas difieren se informa `CLIENT_IP_HEADER_MISMATCH`. Los avisos
por resolucion se limitan a uno por tipo cada 60 segundos por instancia; no
incluyen valores de cabeceras ni direcciones. El estado no es global entre
instancias serverless.

**La variable `VERCEL=1` no autentica por si sola una solicitud.** El modo
`vercel` es seguro solo si todas las peticiones alcanzan ese backend mediante
el borde de Vercel que sanea la cabecera, sin acceso alternativo al proceso ni
proxies adicionales que la alteren. No configurarlo en un servidor accesible
directamente ni copiar la variable a otro entorno. Vercel documenta que
sobrescribe `X-Forwarded-For`; con un proxy delante de Vercel podria observarse
la IP del proxy anterior en lugar de la del usuario. La funcion Trusted Proxy
de Vercel Enterprise y otras topologias requieren una evaluacion independiente.
No se confia en una cabecera recibida del frontend como prueba de su origen.
`VERCEL=1` y `CLIENT_IP_SOURCE=vercel` son configuracion, no autenticacion
individual de la solicitud. Verificar que la funcion no tenga acceso que evada
el borde, que este sobrescriba ambas cabeceras y que no exista un Trusted Proxy
o rewrite con semantica distinta. Una prueba HTTP local que simula estas
cabeceras no demuestra esas propiedades de infraestructura.

## Recorrido y consumidores

```text
HTTP -> borde/proxy -> NestJS/Express -> ClientIpService
  -> RequestContextMiddleware -> RequestContextService
     -> AuditContextService -> AuditLogService -> security.audit_log
     -> AccessAuditInterceptor -> UserAccessLogService -> security.user_access_log
     -> AuditEntityService -> ip_creation/ip_update de entidades auditables
  -> AuthController -> AuthService -> LoginAttemptsService
     -> security.login_attempts o security.unattributed_login_attempts
     -> public.user_sessions.ip al crear sesion
  -> JwtAuthGuard -> SecurityEventsService -> security.security_events
```

El middleware, el controlador y el guard llaman al mismo resolvedor, aunque
lo ejecutan por separado. El interceptor no pasa `ip` en `register()`: el
servicio la obtiene del contexto. `tap` registra accesos al emitir una respuesta,
no constituye prueba de que todos los rechazos se registren como acceso.
El refresh, su deteccion de reutilizacion y logout pasan por `AuthService` y
`AuditLogService`; este ultimo utiliza el contexto de la solicitud. La entidad
`security.refresh_tokens` tiene `ip_creation`, pero los inserts de refresh
revisados no asignan ese campo; no se garantiza que almacene esta IP. Los
servicios de monitoreo consultan registros, no resuelven IP directamente.

`LoginAttemptsService` utiliza IP e identidad normalizadas para detectar
patrones por ventana. `SecurityEventsService` puede contar eventos JWT por IP
si las alertas repetidas se habilitan; RBAC cuenta por usuario. No se encontro
rate limiter ni bloqueo basado en IP en los componentes revisados. Con IP
desconocida no se evalua el criterio por IP; se conserva el criterio de
identidad disponible y no se cambia autorizacion ni autenticacion.

## Esquema comprobado

Una consulta de metadatos de solo lectura comprobo que las columnas `ip` de
`security.login_attempts`, `security.unattributed_login_attempts`,
`security.audit_log`, `security.user_access_log`, `security.security_events`
y `public.user_sessions` son `varchar(45)`, admiten `NULL` y no tienen default.
`security.refresh_tokens.ip_creation` tiene las mismas propiedades.
No se necesita migracion para almacenar IP desconocida. Los intentos y eventos
se insertan mediante SQL parametrizado; auditoria, acceso y sesiones usan
entidades TypeORM. Los eventos agregados pueden tener IP nula por diseno.

## Consultas de solo lectura

Ejecutar como administrador autorizado en SQL Editor. No muestran identidad,
tokens ni otras columnas sensibles. El dia se calcula en UTC; ajustar el
intervalo si se necesita comparar otro despliegue. La consulta agregada se
ejecuto correctamente de solo lectura durante el diagnostico.

```sql
WITH eventos AS (
  SELECT 'login_attempts' AS fuente, attempted_at AS fecha, ip
    FROM security.login_attempts
  UNION ALL
  SELECT 'unattributed_login_attempts', attempted_at, ip
    FROM security.unattributed_login_attempts
  UNION ALL
  SELECT 'audit_log', created_at, ip FROM security.audit_log
  UNION ALL
  SELECT 'user_access_log', created_at, ip FROM security.user_access_log
  UNION ALL
  SELECT 'security_events', occurred_at, ip FROM security.security_events
  UNION ALL
  SELECT 'user_sessions', login_at, ip FROM public.user_sessions
)
SELECT fuente, (fecha AT TIME ZONE 'UTC')::date AS dia_utc,
       count(*) AS total,
       count(*) FILTER (WHERE ip IS NULL) AS desconocida,
       count(*) FILTER (
         WHERE ip LIKE '127.%' OR ip IN ('::1', '::ffff:7f00:1')
            OR ip LIKE '::ffff:127.%'
       ) AS loopback
FROM eventos
WHERE fecha >= now() - interval '7 days'
GROUP BY fuente, (fecha AT TIME ZONE 'UTC')::date
ORDER BY dia_utc DESC, fuente;
```

La consulta identifica sintomas, no garantiza que las demas IP sean publicas o
correctas. `NULL` en alertas agregadas puede ser normal. Para comparar registros
individuales de auditoria antes y despues de un despliegue:

```sql
SELECT id, created_at, ip
FROM security.audit_log
WHERE created_at >= now() - interval '24 hours'
ORDER BY created_at DESC
LIMIT 100;
```

Comparar solo mediante acceso administrativo con la direccion publica de la
red de prueba, sin copiarla a logs ordinarios. No actualizar registros
historicos.

## Configuracion y validacion antes de habilitar

1. Confirmar que **el backend**, no solo el frontend, corre en Vercel y que
   todas sus rutas de entrada cumplen la frontera de confianza anterior.
2. En la configuracion del proyecto backend habilitar acceso a variables de
   sistema de Vercel y comprobar que el runtime recibe `VERCEL=1`.
3. Configurar `CLIENT_IP_SOURCE=vercel` exclusivamente en el entorno del
   backend verificado. Un cambio de variables requiere un nuevo despliegue.
   Dejar `direct` para instalaciones sin ese perimetro.
4. Desplegar la version con la seleccion de cabeceras actualizada solo tras
   autorizacion. Comprobar en logs `CLIENT_IP_CONFIG source=vercel` del
   despliegue efectivo que recibe las solicitudes.
5. Tras el despliegue autorizado, ejecutar desde una red controlada un login
   correcto y uno fallido con DTO valido; generar tambien un rechazo JWT y una
   accion auditada. Comparar, mediante acceso administrativo, las filas nuevas
   con la IP publica observada desde esa misma red. `user_access_log` solo se
   genera en rutas cubiertas por el interceptor correspondiente.
6. Probar desde fuera ambas cabeceras falsificadas por separado: comprobar
   que Vercel las sustituye y no se persiste el valor enviado por el cliente.
   Probar adicionalmente IP ausente o formato ambiguo en un entorno aislado.
7. Monitorizar `CLIENT_IP_UNAVAILABLE`, `CLIENT_IP_HEADER_MISMATCH` y las
   alertas por IP; no asumir que
   una misma IP identifica a una persona, pues puede existir NAT o VPN.

Si aparece `CLIENT_IP_UNAVAILABLE`, la cabecera elegida no proporciona una IP
util y la columna quedara nula. Si el modo es `direct`, revisar el despliegue
activo y el alcance de la variable. Si ambas cabeceras contienen la direccion
de un intermediario, cambiar entre ellas no recupera la IP del navegador:
hay que identificar la ruta completa, incluidos rewrites o llamadas del
servidor del frontend al backend. No registrar cabeceras completas, tokens ni
crear endpoints publicos de diagnostico. La solucion no esta confirmada en
produccion y requiere estas comprobaciones despues de desplegar.

No se modifica el historico: las direcciones reales de registros anteriores
no pueden reconstruirse a partir de `127.0.0.1`. En esta revision no se
prepararon migraciones, no se cambiaron variables remotas y no se desplego
la version actualizada.

## Pruebas y limites

- Compilacion: `npm run build`, correcta.
- Pruebas focalizadas de IP, login, eventos y autenticacion: 6 suites y 52
  pruebas aprobadas.
- Suite completa: 49 suites aprobadas, una fallida y una omitida;
  376 pruebas aprobadas, tres fallidas
  y cuatro omitidas. Las tres fallas de `catalog-insights.controllers.spec.ts`
  se deben a que su modulo de pruebas no provee `SecurityEventsService` a
  `PermissionsGuard`; esos componentes no se modificaron en esta revision.
- Las pruebas HTTP locales simulan la cabecera de Vercel, comprueban
  propagacion a login/OAuth, auditoria, acceso y rechazo JWT, y verifican
  `direct`, prioridad y desacuerdo de cabeceras, loopback, IP ausente/ambigua,
  IPv4/IPv6 y configuracion invalida.
- El test de autenticacion verifica la IP propagada al registro de intento y
  a la sesion. Los repositorios de las pruebas HTTP son simulados; no prueban
  el perimetro de Vercel ni persistencia real en produccion.
- El lint focalizado no ejecuta `--fix`: en
  `login-attempts.service.spec.ts` existe un error preexistente `require-await`
  en una prueba ajena a la modificacion. La prueba real de saneamiento de
  Vercel y la comparacion de IP posterior al despliegue siguen pendientes.
  Los intentos rechazados por validacion DTO antes del controlador siguen fuera
  de la captura de intentos; este cambio no modifica esa conducta.
- El e2e que importa `AppModule` no se ejecuto: puede conectarse a la base
  configurada y escribir auditoria. Para ejecutarlo se necesita una base aislada.

## Rollback y decision

Si una version desplegada presenta regresiones, volver mediante el mecanismo
autorizado de Vercel a una version previamente validada y comprobar cual recibe
el dominio. Mantener el modo apropiado para la topologia; no cambiar a `direct`
en Vercel como solucion, pues puede restaurar el loopback del proxy. Una version
anterior puede reintroducir el defecto: vigilar los eventos y comunicar esa
limitacion. No modificar datos historicos ni ejecutar migraciones para rollback.
La decision y sus alternativas estan en
[ADR-004](adr/ADR-004-Resolucion-IP-Cliente.md).

La IP es una senal de contexto, no una identidad ni sustituto de JWT o sesion:
puede cambiar o compartirse por NAT, VPN, redes moviles y proxies corporativos.

## Archivos de esta revision

- `src/common/services/client-ip.service.ts`: aviso de configuracion, limitacion
  de mensajes y tratamiento de direcciones no especificadas en modo directo.
- `src/common/services/security-events.service.ts`: normalizacion canonica de
  IPv4 mapeada expresada en hextetos.
- `src/common/services/client-ip.service.spec.ts` y `client-ip.http.spec.ts`:
  politica del resolvedor y prueba HTTP simulada.
- `src/common/services/login-attempts.service.spec.ts` y
  `security-events.service.spec.ts`: IP normalizada o nula en parametros SQL.
- Este informe y `docs/adr/ADR-004-Resolucion-IP-Cliente.md`: evidencia,
  decisiones, validacion operativa y limites.

## Fuentes

- [Cabeceras de solicitud de Vercel](https://vercel.com/docs/headers/request-headers).
- [Variables de sistema de Vercel](https://vercel.com/docs/environment-variables/system-environment-variables).
- [Express detras de proxies](https://expressjs.com/en/guide/behind-proxies/).
