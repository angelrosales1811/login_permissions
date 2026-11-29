# ADR-003: Política de Aprovisionamiento y Ciclo de Vida de Usuarios

- **Estado:** Accepted
- **Fecha:** 2026-11-29

## Contexto

El sistema RBAC aprovisiona usuarios automáticamente durante la autenticación. En el primer inicio de sesión exitoso se crea el perfil, se asigna el rol `Guest` y se persisten los datos de acceso asociados. El identificador del perfil es la referencia utilizada por las asignaciones de roles, sesiones, auditoría y otros registros históricos.

La entidad `UserProfile` almacena el nombre en `full_name`; no separa nombres y apellidos en columnas independientes.

## Problema

Un CRUD tradicional permitiría aprovisionamiento manual que compite con el flujo de identidad y eliminación física que rompería la trazabilidad de sesiones, roles y auditoría. También faltaban endpoints de consulta y mantenimiento individual de perfiles.

## Decisión

Se habilitan únicamente las siguientes operaciones individuales:

- `GET /users/:id`: consulta un perfil por UUID e incluye sus asignaciones de roles activas.
- `PATCH /users/:id`: permite actualizar el nombre administrativo. `firstName` y `lastName` deben enviarse juntos y se persisten en `full_name`.
- `PATCH /users/:id/status`: recibe un booleano `status` y lo aplica al estado `active` del perfil. Al desactivar una cuenta, se revocan sus sesiones activas mediante `AuthService`.

Los identificadores de ruta se validan como UUID v4. Los atributos administrados por el proveedor de identidad —incluyendo identificadores, correo, proveedor y timestamps— no son modificables mediante `PATCH /users/:id`; el DTO solo acepta los campos administrativos definidos.

`POST /users` permanece reservado y no aprovisiona usuarios. Las altas siguen ocurriendo automáticamente durante la autenticación; cualquier aprovisionamiento administrativo requiere una decisión arquitectónica futura.

`DELETE /users/:id` no se implementará. La desactivación mediante `PATCH /users/:id/status` conserva el perfil y las referencias históricas.

## Consecuencias

- Se conservan auditoría, sesiones, asignaciones e integridad referencial de las identidades.
- Los usuarios inactivos no pueden iniciar sesión con credenciales, y la desactivación revoca sesiones y refresh tokens mediante el propietario de su ciclo de vida, `AuthService`.
- El modelo mantiene consistencia con la política RBAC y permite integrar en el futuro proveedores como Entra ID, Keycloak, Auth0 u otros IdP.
- El nombre se almacena como `full_name`; el contrato requiere ambos componentes del nombre en una actualización.
- El aprovisionamiento administrativo sigue fuera del alcance hasta que una ADR futura defina sus reglas de identidad y sincronización.
- La eliminación física queda fuera de la API para evitar la pérdida accidental de referencias históricas.

## Relación con GAP-001

GAP-001 queda **CLOSED** por implementación de los endpoints de consulta, actualización y estado, junto con la decisión arquitectónica de reservar `POST` y prohibir `DELETE`. El detalle del cierre consta en `docs/auditoria-subfase-0.1.1/reporte-gap.md`.
