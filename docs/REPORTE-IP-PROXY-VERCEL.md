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

La estrategia historica obtenia el primer elemento de `X-Forwarded-For`.
Despues se cambio a la IP del socket; sin `trust proxy`, esa IP puede ser la
del proxy interno. La version posterior permitia optar por la cabecera de
Vercel pero solo leia `X-Forwarded-For` y aceptaba loopback. Un mismo proxy
podria agrupar usuarios distintos en las reglas de fuerza bruta por IP.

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
Se normalizan IPv4, IPv6 y IPv4 mapeada.
Configuraciones invalidas fallan al iniciar. No se activa globalmente
`trust proxy`, por lo que tampoco se cambia el tratamiento de host o protocolo.
Al iniciar se informa `CLIENT_IP_CONFIG` con la fuente activa; si las dos
cabeceras validas difieren se informa `CLIENT_IP_HEADER_MISMATCH`. Estos mensajes
no incluyen valores de cabeceras ni direcciones.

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
- Pruebas de `common`, autenticacion, auditoria, monitoreo y sesiones:
  26 suites y 217 pruebas aprobadas; una suite y cuatro pruebas omitidas.
- Las pruebas HTTP locales simulan la cabecera de Vercel, comprueban
  propagacion a login/OAuth, auditoria, acceso y rechazo JWT, y verifican
  `direct`, prioridad y desacuerdo de cabeceras, loopback, IP ausente/ambigua,
  IPv4/IPv6 y configuracion invalida.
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
