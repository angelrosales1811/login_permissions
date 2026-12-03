# Formato de fecha y hora en Monitoring

## Ajuste

Los endpoints de Monitoring que incluyen fechas u horas entregan esos valores
en la zona horaria de Ciudad de México (`America/Mexico_City`, UTC-6 en la
fecha de este ajuste), con el formato:

`3 de diciembre de 2026 a las 14:51 horas`

La conversión se aplica a `generatedAt`, `lastAccess` y `createdAt` en las
respuestas que exponen esos campos. `lastAccess` conserva su valor `null`
cuando no existe actividad registrada.

## Endpoints cubiertos

- `GET /monitoring/dashboard`: `generatedAt`.
- `GET /monitoring/users/active`, `/users/top` y `/users/inactive`:
  `generatedAt` y `items[].lastAccess`.
- `GET /monitoring/catalogs/by-application` y `/catalogs/orphans`:
  `generatedAt`.
- `GET /monitoring/catalogs/top-used` y
  `GET /monitoring/applications/top-used`: `generatedAt` e
  `items[].lastAccess`.
- `GET /monitoring/catalogs/recent`: `generatedAt` e `items[].createdAt`.

## Implementación

La conversión se centraliza en
[`monitoring-date.util.ts`](../src/modules/monitoring/monitoring-date.util.ts)
y se reutiliza en los servicios de usuarios, catálogos y resumen de Monitoring.
Los metadatos Swagger describen los campos como texto con el formato visible.

## Verificación

Las pruebas unitarias validan la conversión desde UTC a la hora de Ciudad de
México, incluido el caso en que el cambio de zona cruza la medianoche.
