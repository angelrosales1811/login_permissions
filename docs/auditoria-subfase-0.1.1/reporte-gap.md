# Subfase 0.1.1 - Reporte GAP

## Método de auditoría

La revisión se realizó sobre controladores, módulos raíz y validación de compilación.

- Fecha de revisión: 2026-11-29
- Validación ejecutada: `npm run build`
- Resultado: compilación exitosa
- Alcance: código fuente del repositorio; no se realizó prueba HTTP contra una base de datos disponible

## Hallazgos prioritarios

### GAP-001 - Users no expone CRUD individual completo

**Severidad:** Alta

**Estado:** CLOSED

**Resolución oficial:** CERRADO POR IMPLEMENTACIÓN Y DECISIÓN ARQUITECTÓNICA.

Se implementan los endpoints:

- `GET /users/:id`
- `PATCH /users/:id`
- `PATCH /users/:id/status`

`POST /users` permanece reservado debido al modelo de aprovisionamiento automático basado en autenticación. `DELETE /users/:id` no será implementado por requisitos de auditoría, trazabilidad e integridad histórica de identidades. La desactivación revoca las sesiones activas mediante `AuthService` y conserva el perfil.

La decisión y el ciclo de vida se documentan en ADR-008.

### GAP-002 - Falta registrar Resources directamente en el módulo raíz

**Severidad:** Media

**Estado:** CERRADO POR DECISIÓN ARQUITECTÓNICA

`ResourcesModule` se registra indirectamente a través de `ModulesModule`. El endpoint funciona por esa importación, pero la dependencia hace menos visible el wiring del módulo y puede confundir el inventario de módulos raíz.

**Resolución:** Resources pertenece al dominio de Modules. Su registro indirecto mediante `ModulesModule` es una decisión consciente que refleja la jerarquía Application → Module → Resource → Permission. No se requiere registrar `ResourcesModule` directamente en `AppModule`, conforme a ADR-002.

### GAP-003 - `NavigationModule` incluye servicios dentro de `forFeature`

**Severidad:** Alta

En `src/modules/navigation/navigation.module.ts`, `AuditLogService`, `AuditContextService` y `AuditEntityService` están incluidos en `TypeOrmModule.forFeature(...)`, aunque son proveedores y no entidades. También son exportados por `CommonModule`.

**Acción recomendada:** retirar los tres servicios de `forFeature` y conservar únicamente entidades.

### GAP-004 - Sessions no forma parte del módulo raíz

**Severidad:** Media

**Estado:** Resuelto el 2026-11-29

`SessionsModule` está registrado en `AppModule` y ofrece consulta, auditoría y administración de sesiones sobre `UserSession`. El ciclo de vida de sesión continúa bajo la responsabilidad de `AuthService`.

**Acción recomendada:** resuelto mediante el registro e implementación de `SessionsModule`; las revocaciones delegan en `AuthService`.

## Hallazgos funcionales

### GAP-005 - Convenciones de estado no uniformes

**Severidad:** Media

**Estado:** Resuelto el 2026-11-29

Las operaciones de soft-delete utilizan `PATCH/:id/status` en la mayoría de entidades, pero no existe eliminación física uniforme. Las asignaciones usan igualmente `PATCH/.../status`.

**Acción recomendada:** resuelto mediante ADR-001, que establece `active:boolean` y `PATCH /:id/status` como convención global y restringe la eliminación física a procesos administrativos excepcionales fuera de la API pública.

### GAP-006 - Menú, item y permiso carecen de eliminación física explícita

**Severidad:** Baja

**Estado:** Resuelto el 2026-11-29

Menus, MenuItems y MenuPermissions tienen desactivación lógica, pero no exponen `DELETE`.

**Acción recomendada:** resuelto mediante ADR-001; Menus, MenuItems y MenuPermissions siguen la política global y no exponen `DELETE` en la API pública.

### GAP-007 - Textos de documentación contienen resúmenes incorrectos

**Severidad:** Baja

**Estado:** Resuelto el 2026-11-29

Se corrigieron las descripciones copypasteadas de los siguientes métodos:

- estado de Applications describe "Soft Delete de rol"
- estado de Modules describe "Soft Delete de rol"
- estado de Resources describe "Soft Delete de rol"
- rebuild masivo de Permissions se resume como "Soft Delete de rol"

**Acción recomendada:** corregir los resúmenes Swagger para evitar documentación inconsistente.

## Resumen ejecutado

| Estado | Cantidad estimada |
|---|---:|
| Endpoints principales de catálogo cubiertos | 5 grupos |
| Grupos con alcance de ciclo de vida restringido por ADR | Users |
| Módulos de navegación completos cubiertos | Menus y MenuItems |
| GAP altos | 2 |
| GAP medios | 3 |
| GAP bajos | 2 |
