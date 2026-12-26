# Reporte: IP del cliente detras de Vercel

## Evidencia y diagnostico

Las capturas muestran registros recientes con `127.0.0.1` en
`security.login_attempts`, `security.user_access_log`, `security.security_events`
y `security.audit_log`; tambien muestran registros anteriores con otra IP.
La captura del navegador demuestra donde se sirve el frontend, pero por si
sola no demuestra la topologia completa entre navegador y backend. No se
inspecciono el trafico ni la configuracion efectiva del despliegue remoto.

La causa probable en el codigo revisado es que Express, sin `trust proxy`,
obtiene `request.ip` del socket. Si el proxy interno se conecta desde loopback,
la aplicacion guarda `127.0.0.1`, no la IP publica del cliente. El middleware
guardaba esa direccion en el contexto de auditoria y el controlador de
autenticacion y guard JWT la consultaban por separado. Un mismo proxy podria
agrupar usuarios distintos en las reglas de fuerza bruta por IP.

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
| `vercel` | Usa exclusivamente `X-Forwarded-For` cuando es una unica IP valida. Requiere `VERCEL=1`. |

En modo `vercel`, una cabecera ausente, invalida o con varias direcciones se
trata como IP desconocida y se registra `CLIENT_IP_UNAVAILABLE`; no se usa el
loopback del proxy como sustituto. Se normalizan IPv4, IPv6 y IPv4 mapeada.
Configuraciones invalidas fallan al iniciar. No se activa globalmente
`trust proxy`, por lo que tampoco se cambia el tratamiento de host o protocolo.

**La variable `VERCEL=1` no autentica por si sola una solicitud.** El modo
`vercel` es seguro solo si todas las peticiones alcanzan ese backend mediante
el borde de Vercel que sanea la cabecera, sin acceso alternativo al proceso ni
proxies adicionales que la alteren. No configurarlo en un servidor accesible
directamente ni copiar la variable a otro entorno. Vercel documenta que
sobrescribe `X-Forwarded-For`; con un proxy delante de Vercel podria observarse
la IP del proxy anterior en lugar de la del usuario. La funcion Trusted Proxy
de Vercel Enterprise y otras topologias requieren una evaluacion independiente.
No se confia en una cabecera recibida del frontend como prueba de su origen.

## Configuracion y validacion antes de habilitar

1. Confirmar que **el backend**, no solo el frontend, corre en Vercel y que
   todas sus rutas de entrada cumplen la frontera de confianza anterior.
2. En la configuracion del proyecto backend habilitar acceso a variables de
   sistema de Vercel y comprobar que el runtime recibe `VERCEL=1`.
3. Configurar `CLIENT_IP_SOURCE=vercel` exclusivamente en el entorno del
   backend verificado. Un cambio de variables requiere un nuevo despliegue.
   Dejar `direct` para instalaciones sin ese perimetro.
4. Tras el despliegue autorizado, ejecutar desde una red controlada un login
   correcto y uno fallido con DTO valido; generar tambien un rechazo JWT y una
   accion auditada. Comparar, mediante acceso administrativo, las filas nuevas
   con la IP publica observada desde esa misma red. `user_access_log` solo se
   genera en rutas cubiertas por el interceptor correspondiente.
5. Probar desde fuera una cabecera `X-Forwarded-For` falsificada: comprobar
   que Vercel la sustituye y no se persiste el valor enviado por el cliente.
   Probar adicionalmente IP ausente o formato ambiguo en un entorno aislado.
6. Monitorizar `CLIENT_IP_UNAVAILABLE` y las alertas por IP; no asumir que
   una misma IP identifica a una persona, pues puede existir NAT o VPN.

No se modifica el historico: las direcciones reales de registros anteriores
no pueden reconstruirse a partir de `127.0.0.1`. No se prepararon migraciones,
no se cambiaron variables remotas y no se ejecuto ningun despliegue.

## Pruebas y limites

- Compilacion: `npm run build`, correcta.
- Jest sobre `common`, autenticacion, auditoria, monitoreo y sesiones:
  26 suites y 209 pruebas aprobadas; una suite y cuatro pruebas omitidas.
- Las pruebas HTTP locales simulan la cabecera de Vercel, comprueban
  propagacion a login/OAuth, auditoria, acceso y rechazo JWT, y verifican
  `direct`, IP ausente/ambigua, IPv4/IPv6 y configuracion invalida.
- El test de autenticacion verifica la IP propagada al registro de intento y
  a la sesion. Los repositorios de las pruebas HTTP son simulados; no prueban
  el perimetro de Vercel ni persistencia real en produccion.
- El lint focalizado paso para los cambios salvo
  `src/modules/sessions/sessions.controller.spec.ts`, donde se observaron tres
  errores de formato y una advertencia de promesa preexistentes y ajenos a la
  IP. La prueba real de saneamiento de Vercel y la comparacion de IP posterior
  al despliegue siguen pendientes. Los intentos rechazados por validacion DTO
  antes del controlador siguen fuera de la captura de intentos; este cambio no
  modifica esa conducta.

## Fuentes

- [Cabeceras de solicitud de Vercel](https://vercel.com/docs/headers/request-headers).
- [Variables de sistema de Vercel](https://vercel.com/docs/environment-variables/system-environment-variables).
- [Express detras de proxies](https://expressjs.com/en/guide/behind-proxies/).
