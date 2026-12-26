# Autenticacion, auditoria y deteccion de fuerza bruta

## Alcance y arquitectura

`AuthService` registra una vez cada resultado procesado de contrasena o callback
Google mediante `LoginAttemptsService`. La redireccion inicial OAuth no es un
login. `AuditLogService` sigue gestionando auditoria de aplicacion y el guard
RBAC conserva `PERMISSION_DENIED`. `SecurityEventsService` registra rechazos
JWT y de sesion sin aplicacion identificable. No se agregaron endpoints ni se
cambiaron codigos de permiso, respuestas de autenticacion o contenido de JWT.

La atribucion `DECLARED` exige que `applicationCode` exista y este activo en
`public.applications`; no acredita el origen del cliente. `UNKNOWN` significa
que no se pudo identificar una aplicacion activa. Se admite `VERIFIED` en las
restricciones, pero el codigo no la produce: no hay acreditacion de cliente.
Los registros anteriores conservan atribucion nula, no se convierten.

Las tablas existentes `security.login_attempts` y `security.audit_log`
requieren una aplicacion. Por compatibilidad se preservan esas restricciones:
los intentos `UNKNOWN` van a `security.unattributed_login_attempts`; los
eventos sin aplicacion y alertas globales van a `security.security_events`.
`security.security_detection_keys` mantiene estado de correlacion, no una
tabla por tipo de evento. No se crea una aplicacion ficticia. Los endpoints
ordinarios existentes no consultan las tablas nuevas.

Las tablas nuevas habilitan RLS y no conceden politicas de acceso publico.
El proceso del backend necesita un rol con privilegios efectivos apropiados
para escribirlas; la lectura de `UNKNOWN` requiere acceso administrativo
explicito fuera de los endpoints ordinarios. RLS no restringe al propietario
ni a roles con `BYPASSRLS`: comprobar roles, GRANT, esquemas expuestos, vistas
y uso real antes del despliegue. No habilitar acceso general a `anon` ni
`authenticated`. No existe una interfaz administrativa nueva.

El guard RBAC conserva la atribucion historica IAM de `AuditLogService`.
`applicationContext: PERMISSION_TARGET` describe la aplicacion objeto del
permiso; no demuestra que esa aplicacion origino la solicitud.

## Migracion y operacion

- Migracion preparada: `supabase/migrations/20261226045603_authentication_security_events.sql`.
  Agrega dos columnas opcionales, tablas e indices; preserva datos y `NOT NULL`.
- La migracion previa `20261226035404_login_attempts_application_id.sql` es un
  prerrequisito independiente. El usuario indico que la columna y su FK ya
  estan aplicadas; el historial remoto observado no reflejaba esa migracion.
  Conciliar historial y esquema antes de aplicar nada.
- No se ejecuto la nueva migracion en la base remota ni se desplego codigo.
  Revisar restricciones, indices, privilegios y carga sobre una copia aislada,
  respaldar y aplicar mediante el procedimiento aprobado antes del codigo.
- No se proporciona rollback destructivo: eliminar tablas o columnas nuevas
  perderia eventos. Desactivar la nueva version del servicio conserva los datos;
  cualquier restauracion del esquema o datos requiere una decision separada,
  copia verificada y tratamiento de eventos generados desde la migracion.

## Eventos y deteccion

Se registran `JWT_EXPIRED`, `JWT_INVALID`, `JWT_INVALID_SIGNATURE`,
`JWT_MALFORMED`, `SESSION_NOT_FOUND`, `SESSION_INACTIVE` y
`SESSION_USER_MISMATCH` cuando el rechazo correspondiente puede clasificarse.
Un identificador de sesion o sujeto malformado produce `JWT_INVALID`. Se
conserva 401 para autenticacion y 403 con `PERMISSION_DENIED` para RBAC.
El modelo actual no identifica de forma fiable una sesion revocada frente a
una cerrada ni registra una expiracion de sesion independiente: no se inventan
`SESSION_REVOKED` ni `SESSION_EXPIRED`. Un JWT vencido si es distinguible.

Cada fallo guardado participa en una ventana movil inclusiva de 120 segundos.
Cinco o mas activan `BRUTE_FORCE_SUSPECTED`, severidad `CRITICAL`, que indica
sospecha, no ataque confirmado. Hay conteos globales independientes por IP y
correo normalizados, y adicionales por aplicacion declarada. Los fallos
`UNKNOWN` participan en conteos globales. La evidencia de la alerta conserva
hashes de claves, ambitos, ID de aplicacion cuando se alcanza el umbral
contextual, conteos maximos y ventana; IP, correo y aplicacion de cada intento
se consultan en los registros individuales. No todos los IDs de aplicacion se
enumeran en la alerta si no alcanzan un umbral contextual.

Por cada fallo se adquieren bloqueos transaccionales PostgreSQL de las claves
IP y correo en orden estable, antes de insertar y contar. La transaccion evita
duplicados para intentos concurrentes que comparten una clave; el estado
persistente enlaza las claves con la alerta del episodio. Cuando dos alertas
anteriores se relacionan posteriormente, se conserva cada una y se enlazan
por `relatedAlertIds`; la mas antigua recibe la evidencia combinada. La prueba
aislada cubrio concurrencia y un cruce de dos episodios, no todas las posibles
carreras ni carga de produccion. El tiempo usado es el reloj de PostgreSQL
despues de adquirir los bloqueos, no el instante de llegada HTTP.

- `SECURITY_EPISODE_COOLDOWN_SECONDS`: entero >= 120; valor inicial 120.
  Se abre otro episodio tras mas de ese periodo sin nuevos fallos de una clave.
- `SECURITY_REPEAT_ALERTS_ENABLED`: `true` para activar agregacion JWT/RBAC;
  por defecto desactivada. Los eventos individuales siguen activos.
- `SECURITY_REPEAT_THRESHOLD`: entero >= 2; por defecto 5.
- `SECURITY_REPEAT_WINDOW_SECONDS`: entero >= 1; por defecto 120. El cooldown
  tambien debe ser al menos esta ventana.

Los hashes usan HMAC con `JWT_SECRET` y separacion de dominio. Rotar ese secreto
cambia las claves y rompe la correlacion con episodios anteriores; planificar
la rotacion y evaluar una clave de correlacion independiente. Los indices y
estado persistente requieren una politica de retencion y limpieza aun no
implementada. Configuraciones invalidas registran error operativo y no producen
alerta agregada.

## Fallos, privacidad y limites

La auditoria secundaria sigue `ALLOW_AND_LOG`: si falla, se registra un error
operativo sin credenciales y no se cambia un login exitoso a error. Los fallos
de sesion obligatoria o autenticacion siguen propagandose. Los fallos de locks
o deteccion revierten un savepoint para intentar conservar el intento. Una
caida de conexion, error al insertar o indisponibilidad de base puede impedir
ambos registros; se informa por log, sin garantia durable, cola ni reintentos.
Evaluar una cola durable con reintentos acotados y monitorizar los errores.

Los nuevos intentos no almacenan contrasenas, tokens ni `User-Agent` arbitrario.
La ruta auditada no contiene query string. Los registros existentes de sesion
todavia conservan `user_agent`; es entrada no confiable. La configuracion
existente de TypeORM usa `logging: true`, por lo que parametros como correo e
IP pueden aparecer en logs SQL. Revisar y restringir/redactar estos logs antes
del despliegue; no se garantiza ausencia de datos sensibles en toda la
aplicacion. IP y correo requieren controles de acceso y retencion.

Errores de validacion DTO anteriores al servicio y fallos OAuth que suceden
fuera del backend no se registran como intentos. Un fallo tecnico procesado
puede contarse como fallo de autenticacion: revisar su impacto antes de usar
las alertas para bloqueos automaticos. Un perfil ausente o inactivo se registra
como `ACCOUNT_UNAVAILABLE`. La resolucion de IP depende del perimetro de proxy
y de `CLIENT_IP_SOURCE`; ver [reporte de IP](./REPORTE-IP-PROXY-VERCEL.md).

## Evidencia de validacion

- `npm run build`: compilacion correcta.
- Ocho suites Jest focalizadas: 57 pruebas correctas, incluyendo password,
  callback Google, fallo secundario de auditoria, JWT, RBAC y sesiones.
- PGlite aislado: migracion aditiva, conservacion de historico y RLS; umbral,
  correlacion, `UNKNOWN`, ventana con reloj controlado, cambio de aplicacion,
  IP e identidad independientes y alertas opcionales.
- PostgreSQL nativo aislado: 20 solicitudes concurrentes repartidas entre dos
  aplicaciones y `UNKNOWN`, una alerta, cruce de episodios, aislamiento RLS
  con rol sin politica y conservacion del intento ante fallo de deteccion.

La prueba local usa un esquema minimo y no sustituye pruebas de integracion
contra una copia completa, pruebas de carga, verificaciones de privilegios del
rol real, observabilidad, recuperacion y aprobacion de despliegue. Los scripts
de PostgreSQL y PGlite utilizados son temporales de la sesion, no forman parte
de la suite persistente. No se ha demostrado exhaustivamente toda la matriz de
27 casos solicitada ni la ausencia global de informacion sensible.

## Archivos de esta implementacion

- Nuevos: `src/common/services/login-attempts.service.ts` y su prueba;
  `src/common/services/security-events.service.ts`;
  `src/modules/auth/session-rejected.exception.ts`;
  `src/modules/auth/jwt-security.http.spec.ts`; la migracion indicada arriba y
  este documento.
- Modificados: `src/common/common.module.ts`,
  `src/common/middleware/request-context.middleware.ts`,
  `src/modules/auth/auth.service.ts`, los guards JWT y de permisos y la
  estrategia JWT. Se adaptaron pruebas de autenticacion, auditoria, monitoreo
  y sesiones a las dependencias y comportamientos actualizados.
- La migracion anterior de `application_id`, su prueba SQL y el reporte PDF
  pertenecen a trabajo previo y se conservan sin eliminarlos.
