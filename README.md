<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## API documentation

`GET /api/v1/docs` displays the Swagger UI and an OpenAPI-derived summary of
total operations and counts by tag. An operation with several tags counts once
in the total and once in each corresponding group. The raw document remains
available at `GET /api/v1/docs/json`. The summary follows the Swagger UI
light/dark mode switch.

## Menú de la sesión

`GET /api/v1/navigation/my-menu` requiere un JWT válido y devuelve únicamente
los menús asignados a los roles activos del usuario en la aplicación asociada a
su sesión. El `applicationCode` se proporciona al iniciar sesión con contraseña
o Google; el servidor guarda la aplicación en la sesión. El endpoint no usa un
identificador de aplicación enviado por el cliente y ya no devuelve
`applicationId` en sus menús. Si la sesión o aplicación no está activa,
responde 401; si no existen menús autorizados, devuelve `[]`.

El código de aplicación no es un secreto ni acredita el origen del cliente:
un usuario puede solicitar otra aplicación al iniciar sesión, pero solo verá
los menús autorizados por sus roles en ella. Para autenticar una aplicación
cliente se necesita un mecanismo adicional de identidad de cliente; no basta
con ocultar identificadores ni confiar en `Origin`.

## User provisioning and lifecycle

Users are provisioned automatically through authentication. On a successful first login, the system creates a `UserProfile`, assigns the `Guest` role, and persists the profile and related access data. Administrative user provisioning is not currently supported.

User administration is limited to:

- `GET /api/v1/users/:id`: retrieve a profile and its active role assignments.
- `PATCH /api/v1/users/:id`: update the profile name by sending `firstName` and `lastName` together. They are stored in the profile's `full_name` field.
- `PATCH /api/v1/users/:id/status`: activate or deactivate the profile with `{"status": true}` or `{"status": false}`. Deactivation revokes active sessions through `AuthService`.

The existing `POST /api/v1/users` route is reserved and responds with `501 Not Implemented`; it does not provision users. Physical deletion through `DELETE /api/v1/users/:id` is not part of the API. Deactivation preserves the profile and its historical references. See [ADR-008](./docs/adr/ADR-008-Politica-Aprovisionamiento-y-Ciclo-de-Vida-de-Usuarios.md).

## Session history

`GET /api/v1/sessions` includes `ip`, `user_agent`, and `user_email` for each
session. The email comes from the current profile identified by `user_id`, and
is `null` if the profile is unavailable. Password and Google logins record the
request IP and user agent when creating a session; historical sessions or
requests without this information can have `null` values. Behind a reverse
proxy, Express must be configured to trust only the appropriate proxies to
resolve the original client IP.

Optional `startDate` and `endDate` query parameters filter `login_at` by
inclusive UTC calendar days in `YYYY-MM-DD` format, independently or together.
For example, `?startDate=2026-12-01&endDate=2026-12-31` includes all times on
both dates. Invalid dates and reversed ranges return HTTP 400.

All four session routes also accept optional `application_id` and `user_id`
UUID filters, independently or together with the date filters. Filters are
combined with AND; invalid UUIDs return HTTP 400. `/sessions/me` always
restricts results to the authenticated user, so a different `user_id` returns
an empty list.

The same optional UTC day filters are supported on:

- `GET /api/v1/sessions/active`, `/sessions/me`: filter `login_at`; each
  session includes the associated `user_email`.
- `GET /api/v1/sessions/stats`: filter `login_at`; active/inactive describe the
  current state of those sessions, not their state during the period.
- `GET /api/v1/navigation/history`, `/audit/history`, `/audit/access-history`,
  `/audit/rbac`, `/audit/rbac/entity/:entity/:id` and
  `/audit/rbac/entity/:entity`: filter event `created_at`; each event includes
  `user_email` from its user profile or `null` when unavailable. The new date
  filters cannot be combined with the existing `from`/`to` or
  `fromDate`/`toDate` filters. Other access-history filters retain their
  previous behavior, except that `userId` now filters by user.
- `GET /api/v1/monitoring/users/active`, `/users/top`, and `/users/inactive`:
  filter session and successful access activity. User items include both the
  existing `email` and `user_email`. With an explicit range, inactive means no
  activity inside that range, even if activity exists outside it; last access
  remains historical.
- `GET /api/v1/monitoring/catalogs/top-used` and `/applications/top-used`:
  filter access timestamps before grouping; `/catalogs/recent` filters catalog
  creation timestamps.

### Filtros de auditoría, navegación y usuarios activos

Los siguientes endpoints aceptan opcionalmente `startDate`, `endDate` y
`user_id`, por separado o combinados con AND. `user_id` debe ser un UUID e
identifica al usuario que generó el evento; en usuarios activos identifica el
perfil. Los permisos y la autenticación existentes siguen aplicando.

Las fechas UTC aceptan `YYYY-MM-DD` o un instante ISO 8601 terminado en `Z`.
El inicio es inclusivo; el fin incluye todo el día si se envía una fecha, y es
exclusivo si se envía un instante. Rangos inválidos y UUID inválidos producen
HTTP 400. En usuarios activos, un rango explícito sustituye la ventana `days`;
sin fechas se conserva la ventana predeterminada de 30 días.

En `/audit`, `/audit/history`, `/audit/rbac` y `/audit/access-history`, se
mantiene el alias anterior `userId`; si se envían ambos nombres con UUID
distintos, la respuesta es HTTP 400. `/audit` devuelve ahora la misma respuesta
paginada que `/audit/history`. Las métricas se calculan sobre los eventos que
coinciden con los filtros.

Ejemplos (sustituir UUID y fechas según corresponda):

```text
https://login-permissions.vercel.app/api/v1/navigation/history?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit/rbac?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit/rbac/entity/roles/223e4567-e89b-42d3-a456-426614174000?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit/rbac/entity/roles?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit/history?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit/access-history?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit/rbac-metrics?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/audit?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
https://login-permissions.vercel.app/api/v1/monitoring/users/active?startDate=2026-12-01&endDate=2026-12-31&user_id=123e4567-e89b-42d3-a456-426614174000
```

On Monitoring endpoints, an explicit `startDate` or `endDate` replaces the
rolling `days` window, including when only one boundary is provided. The
existing `days` response field remains for compatibility and does not
describe an explicit range. Aggregate results have no single `user_id` and
therefore do not include `user_email`. `/monitoring/dashboard` is unchanged.

## Diagnóstico de monitoreo

`GET /api/v1/monitoring/diagnostics/summary` y
`GET /api/v1/monitoring/diagnostics/issues` requieren JWT y el permiso `444`
de `app_aim/resource_monitoring`. Reutilizan las seis reglas de
`/monitoring/catalogs/orphans`: roles sin permisos, módulos sin recursos,
menús sin elementos o roles y recursos sin permisos son `WARNING`; usuarios
sin roles son `INFO`. Estas condiciones no son necesariamente errores y no
se consideran automáticamente críticas.

Ambos aceptan `aplication` (nombre intencional del parámetro; UUID opcional),
`category` (`RBAC`, `NAVIGATION`, `COVERAGE`), `severity` (`CRITICAL`,
`WARNING`, `INFO`) y `entityType` (`ROLE`, `MODULE`, `MENU`, `RESOURCE`,
`USER`). Al filtrar por aplicación se excluyen usuarios sin roles porque no
tienen una aplicación identificable. Sin filtro su `applicationId` es `null`.
Un UUID válido de una aplicación inexistente devuelve `404`; se permite
consultar aplicaciones inactivas con la semántica actual de huérfanos.
La respuesta mantiene la semántica de relaciones activas de `catalogs/orphans`;
no incorpora eventos de seguridad ni verifica todas las posibles anomalías.

`issues` admite `page` (1–1 000 000) y `limit` (1–100, default 25);
`summary` admite `topPage` (1–1 000 000) y `topLimit` (1–100, default 10).
Los filtros aplican tanto a los totales como a los hallazgos. `healthy` cuenta
reglas evaluadas sin hallazgos y `evaluatedChecks` indica el denominador;
con filtro de aplicación no se evalúa la regla global de usuarios sin roles.
Una categoría sin reglas evaluadas no aparece en `categories`.

Cada solicitud evalúa los datos actuales independientemente: `lastEvaluation`
y `observedAt` son la hora de observación en formato de Ciudad de México, no la
fecha de origen del problema. `OPEN` significa detectado en esa evaluación,
sin reconocimiento, cierre ni historial persistido. El ID combina el código
estable de la regla con el ID de la entidad. Los resultados se ordenan por
severidad, tipo de regla e ID de entidad; no se exponen nombres ni correos.
Cambios entre solicitudes pueden modificar la paginación y los totales.

```text
GET /api/v1/monitoring/diagnostics/summary?aplication=123e4567-e89b-42d3-a456-426614174000&topPage=1&topLimit=10
GET /api/v1/monitoring/diagnostics/issues?severity=WARNING&category=RBAC&page=1&limit=25
```

Los servicios de diagnóstico solo consultan datos y no reconstruyen cachés ni
snapshots; el interceptor de auditoría existente puede registrar los accesos
HTTP. Los planes se deben medir con datos y carga representativos antes de
despliegue. La prueba SQL aislada
`monitoring-diagnostic.sql.integration.spec.ts` utiliza PGlite si se define
`DIAGNOSTICS_PGLITE_MODULE` con la ruta absoluta del paquete y se ejecuta Jest
con `node --experimental-vm-modules`; de lo contrario se omite.

## Catalog relations, related users, and diagrams

Catalog detail endpoints expose batched relationship queries:

- `GET /api/v1/{applications,roles,modules,resources,permissions,menus}/:id/relations`
- `GET /api/v1/{applications,roles,menus}/:id/users`
- `GET /api/v1/{applications,roles,modules,resources,menus}/:id/diagram`

These endpoints require the corresponding catalog read permission. Inactive
records and relationships are omitted by default; `?includeInactive=true`
includes them for administrative review. The relations response groups related
catalog entities and users, while diagram responses provide `nodes`, `edges`,
and Mermaid text. Menu users are derived from role-menu and user-role
assignments. Since `UserProfile` has no `username` field,
related-user responses return `username: null` and include the available email
and display name.

## RBAC relationship lifecycle (FASE 0.3)

Role-module, role-permission, user-role and module-resource
assignments preserve one historical row per relationship. Individual
assignments use `POST` on the relationship collection; activation and
deactivation use `PATCH .../status` with `{"active": true|false}`. Repeating an
assignment does not create a duplicate. Existing `PUT` replacement routes
remain available, apply only the calculated differences, and deactivate
omitted relationships instead of deleting them.

Before a replacement, clients can preview its impact without changing data:

- `POST /api/v1/users/:id/roles/impact`
- `POST /api/v1/roles/:id/modules/impact`
- `POST /api/v1/roles/:id/permissions/impact`
- `POST /api/v1/modules/:id/resources/impact`

The former menu-permission assignment, status and impact routes under
`/api/v1/menus/:id/permissions` have been removed and return `404 Not Found`.
Navigation assignments are managed through `/api/v1/roles/:id/menus`; the
legacy `menu_permissions` data is retained for history and rollback. Role and
user relationship changes rebuild only the affected user/role permission
caches. Module-resource relationships do not trigger a global cache rebuild.
Relationship changes are recorded with actor, before/after state and audit
context. No relationship `DELETE` endpoint is exposed; see [ADR-001](./docs/adr/ADR-001-Politica-Global-SoftDelete.md)
and the [FASE 0.3 risk record](./docs/riesgos/FASE-0.3-Relaciones-RBAC.md).

The database migration adds the required state/audit columns where missing,
normalizes `updated_by` to UUID after validating existing values, and adds
unique relationship indexes. Review pre-existing invalid audit values or
duplicates before applying it:
`docs/database/migrations/2026-11-29-phase-0.3-relationship-lifecycle.sql`.

RBAC audit events use the existing `security.audit_log` table; no dedicated
`rbac_audit_log` table is created. Apply
`docs/database/migrations/2026-11-30-phase-0.4-rbac-audit.sql` to normalize and
backfill `application_id` to IAM (`30aa6643-de90-4dee-845c-687a31dc781f`).
Apply `docs/database/migrations/2026-11-30-phase-0.4-audit-resource.sql` to
create or reuse the `AUDIT` module and resource, then create their
`module_resources` relationship. Audit reads require the existing `READ_ONLY`
permission code `444`; grant it to authorized roles through the existing
RolePermission relationship. No permission catalog entries or codes are added
or changed. See the
[technical roadmap](./docs/roadmap-arquitectonico.md#fase-04-auditoría-y-trazabilidad-rbac)
for filters, available routes, and audited actions.

Post-implementation validation found a legacy `IAM → AUDIT` module-resource
relation alongside the canonical `AUDIT → AUDIT` relation. The legacy relation
was logically deactivated, not deleted, and controlled verification confirmed
that administrator access and `GET /audit/rbac` remained functional. See the
[FASE 0.4 closure report](./docs/FASE-0.4-CIERRE-AUDITORIA-RBAC.md) for the
findings, evidence, architectural decision, and follow-up recommendations.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
