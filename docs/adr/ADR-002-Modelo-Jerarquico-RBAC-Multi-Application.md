# ADR-002: Modelo Jerárquico RBAC Multi-Application

- **Estado:** Aceptado
- **Fecha:** 2026-11-29

## Contexto

El sistema organiza autorización y recursos funcionales de acuerdo con una jerarquía RBAC (Role-Based Access Control = Control de Acceso Basado en Roles):

Application → Module → Resource → Permission

Durante la auditoría de endpoints, GAP-002 observó que `ResourcesModule` no se importa directamente desde `AppModule`, sino a través de `ModulesModule`. Los endpoints funcionan mediante esa composición, pero el registro indirecto era menos visible en el inventario de módulos raíz.

## Problema

Registrar cada módulo funcional directamente en `AppModule` puede duplicar responsabilidades y hacer que el wiring raíz no refleje las relaciones del dominio. En el caso de Resources, una importación directa sugeriría que es un dominio raíz independiente de Modules.

## Decisión

`ResourcesModule` forma parte del dominio de Modules y será cargado a través de `ModulesModule`. No se registrará directamente en `AppModule`.

La cadena de carga oficial es:

AppModule → ModulesModule → ResourcesModule

Esta composición representa la jerarquía funcional:

Application → Module → Resource → Permission

## Justificación

- Resources pertenece funcionalmente a Modules dentro del modelo RBAC.
- La composición de módulos mantiene el wiring alineado con la jerarquía del dominio.
- `ModulesModule` puede incorporar `ResourcesModule` sin añadir otro registro raíz redundante.
- `ResourcesModule` declara su controlador y sus dependencias; al importar `ModulesModule` desde `AppModule`, NestJS carga también el módulo importado y sus rutas.

## Consecuencias

- Los endpoints declarados por `ResourcesController` se cargan mediante la importación de `ResourcesModule` en `ModulesModule`.
- El inventario de módulos raíz presenta los dominios principales sin elevar Resources a un módulo raíz separado.
- Los cambios futuros deben conservar esta relación salvo que una decisión arquitectónica posterior redefina la jerarquía del dominio.
- `ResourcesModule` depende de la entidad `Module` para persistencia, pero no importa `ModulesModule`; no se identifica una dependencia circular entre esos módulos.

## Consumo de ResourcesModule

`ResourcesModule` forma parte del dominio de Modules. La carga del módulo ocurre mediante:

AppModule → ModulesModule → ResourcesModule

Esta relación es intencional y refleja la jerarquía funcional:

Application → Module → Resource → Permission

Por esta razón `ResourcesModule` no será registrado directamente en `AppModule`.

## Relación con GAP-002

GAP-002 reporta como menos visible el registro indirecto de `ResourcesModule`. Este ADR confirma que el registro indirecto es una decisión consciente de diseño que refleja el dominio. No se requiere modificar `AppModule` ni cambiar el wiring existente.

## Enmienda: propiedad multiaplicación de Roles (2026-12-05)

Cada `Role` pertenece obligatoriamente a una única `Application`. Los enlaces
`RoleModules`, `RolePermissions` y `RoleMenus` solo pueden vincular elementos de
esa misma aplicación. `internal_name` y `external_name` son únicos por
aplicación (sin distinguir mayúsculas), no globalmente.

La relación TypeORM se modela desde `Role` hacia `Application`. No se añade una
navegación inversa porque las entidades existentes no usan relaciones TypeORM
decoradas.
