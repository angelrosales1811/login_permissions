# Roadmap Arquitectónico

## Ciclo de vida de usuarios

**Estado:** implementado y cerrado conforme a ADR-008.

### Alcance vigente

- Aprovisionamiento automático durante autenticación, con asignación inicial del rol `Guest`.
- Consulta individual mediante `GET /users/:id`.
- Actualización del nombre administrativo mediante `PATCH /users/:id`.
- Activación y desactivación mediante `PATCH /users/:id/status`.
- Revocación de sesiones al desactivar una cuenta, delegada en `AuthService`.
- Sin eliminación física de perfiles por API.

### Evolución futura (no comprometida)

- Evaluar aprovisionamiento administrativo o por lotes únicamente mediante una decisión arquitectónica posterior.
- Definir reglas de sincronización antes de integrar otros proveedores de identidad, como Entra ID, Keycloak o Auth0.

`POST /users` permanece reservado hasta que esa evolución sea aprobada. `DELETE /users/:id` está fuera del modelo vigente para preservar auditoría e historial.
