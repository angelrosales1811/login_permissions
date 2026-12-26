# ADR-004: Centralizacion y resolucion confiable de IP del cliente

- **Estado:** Proposed; pendiente de validacion en produccion
- **Fecha:** 2026-12-26

## Contexto

El backend registra IP para auditoria, sesiones y correlacion de eventos. En
Vercel el socket puede identificar un intermediario interno y se observaron
filas con loopback. La regresion historica al uso de `request.ip` o socket
esta comprobada en codigo; no esta demostrada la causa de las filas recientes.

## Problema

Aceptar cabeceras arbitrarias permite falsificar una senal utilizada por
deteccion. Confiar indiscriminadamente en todos los proxies de Express tambien
afecta otras propiedades de la solicitud. Una IP desconocida no debe sustituirse
por loopback artificial y su uso no debe sustituir la identidad autenticada.

## Decision

Mantener `ClientIpService` como resolucion comun. En modo `direct` se ignoran
cabeceras y se usa el socket normalizado; el loopback local legitimo se
conserva. En modo `vercel`, habilitado explicitamente solo con `VERCEL=1`,
se selecciona `X-Vercel-Forwarded-For` y, si falta, `X-Forwarded-For`.
Una cabecera invalida, ambigua, loopback o no especificada produce `null`.
La validez sintactica no demuestra que la IP sea publica ni confiable.

Esta seleccion exige verificar externamente que todas las solicitudes pasen
por un borde Vercel que sanee las cabeceras y que no exista acceso alternativo
ni una topologia intermedia incompatible. La variable de entorno no autentica
peticiones. Si no puede comprobarse esa frontera, queda bloqueada la aceptacion
de la solucion para produccion; no se atribuye la IP a partir de una cabecera
de origen desconocido.

## Alternativas evaluadas

- Socket para todos los entornos: no atribuye correctamente al cliente detras
  de un proxy.
- `trust proxy=true` y `request.ip`: confianza amplia y cambio de semantica de
  Express sin una topologia verificada.
- Primer elemento de `X-Forwarded-For` siempre: susceptible a falsificacion o
  confusiones con cadenas de proxies no verificadas.
- Resolver por consumidor: duplica politicas y genera resultados inconsistentes.

## Consecuencias

- Se mantiene compatibilidad local y no se modifica el esquema ni el contrato
  HTTP; IP desconocida se propaga como `null` donde es admitida.
- Sin IP no se puede evaluar el criterio de deteccion por IP; se mantiene el
  criterio por identidad disponible. La IP no autentica a un usuario.
- Las cabeceras son confiables solo dentro de la frontera descrita. NAT, VPN
  y llamadas servidor-servidor pueden producir IP compartidas o intermediarias.
- El registro de avisos no contiene IP ni cabeceras completas; su limitacion
  de frecuencia es por instancia.
- Las pruebas unitarias y HTTP simuladas no acreditan el saneamiento real de
  Vercel. El procedimiento, las consultas y el rollback constan en
  [el informe](../REPORTE-IP-PROXY-VERCEL.md).
