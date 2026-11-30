# Cierre de FASE 0.4 — Auditoría y trazabilidad RBAC

**Fecha de cierre:** 2026-11-30  
**Estado:** cerrada satisfactoriamente  
**Alcance de validación:** entorno de validación post-implementación

## Resumen ejecutivo

La FASE 0.4 se considera funcionalmente correcta y cerrada. La auditoría RBAC
utiliza `security.audit_log` como repositorio oficial, y el acceso de lectura se
integra con el modelo RBAC existente basado en permisos UNIX/Linux.

Durante la validación se identificaron dos relaciones activas de
`module_resources` para el recurso `AUDIT`: la relación histórica `IAM → AUDIT`
y la relación canónica `AUDIT → AUDIT`. Se confirmó que la primera era
redundante para la autorización y la navegación verificadas. Se desactivó
lógicamente, sin eliminarla físicamente, y se conservaron activa la relación
canónica y el acceso del administrador.

## Hallazgo

La validación de `module_resources` encontró estas relaciones:

| Módulo | Recurso | Creación | Estado tras la prueba |
|---|---|---|---|
| `IAM` | `AUDIT` | 2026-11-16 | Inactiva; relación histórica |
| `AUDIT` | `AUDIT` | 2026-11-30 | Activa; relación canónica |

La relación histórica se había creado antes de la existencia del módulo
`AUDIT`. La implementación de la FASE 0.4 agregó la estructura específica
`IAM / módulo AUDIT / recurso AUDIT`.

## Análisis e interpretación técnica

Se revisaron `resources`, `modules`, `module_resources`, `permission_cache`,
el JWT generado durante el login, endpoints RBAC y auditoría. Los resultados
registrados fueron:

1. `permission_cache` no almacena `module_id`; el cálculo de permisos se basa
   en `Application`, `Resource` y `Permission`.
2. El JWT generado tras la autenticación contiene el permiso del recurso
   `AUDIT` bajo IAM, sin depender de la relación histórica `IAM → AUDIT`.
3. La navegación se resuelve mediante `Application`, `Menu`, `MenuItem` y
   `MenuPermission`; no depende de `module_resources`.
4. El administrador `admin@crm.com` conservó el acceso completo a `AUDIT`.
5. `GET /audit/rbac` siguió respondiendo correctamente.

Con base en esas verificaciones, `IAM → AUDIT` se interpreta como una
asociación heredada y redundante. La relación canónica de la FASE 0.4 es
`AUDIT → AUDIT`, bajo la aplicación IAM.

## Prueba controlada y evidencia

Se desactivó lógicamente la relación histórica `IAM → AUDIT` mediante
`active = false`; el registro no se eliminó. Después se invalidó la caché de
permisos, se generaron una caché y un JWT nuevos mediante login, y se verificó
el acceso resultante.

Resultados observados:

- Caché de permisos regenerada correctamente.
- JWT nuevo emitido correctamente.
- Recurso `AUDIT` presente en el permiso efectivo.
- Código `777` presente para el administrador.
- `admin@crm.com` conservó acceso al recurso.
- `GET /audit/rbac` continuó funcionando.
- No se detectaron efectos funcionales en autenticación, autorización, caché,
  JWT ni navegación.

Asimismo, la validación de la normalización de auditoría confirmó que el
backfill de `application_id` se completó para la aplicación IAM
(`30aa6643-de90-4dee-845c-687a31dc781f`), que no quedaron valores nulos y que
la columna quedó restringida a `NOT NULL`.

## Decisión arquitectónica

- Se conserva `AUDIT → AUDIT` como relación oficial entre módulo y recurso.
- Se mantiene inactiva `IAM → AUDIT` para conservar trazabilidad y permitir
  reversión durante pruebas y UAT.
- No se realiza eliminación física de la relación histórica en esta fase.
- `security.audit_log` sigue siendo la única fuente oficial de auditoría RBAC;
  no se crea una tabla dedicada.
- La autorización se apoya en los códigos existentes del catálogo UNIX/Linux:
  `444` (`READ_ONLY`) y los permisos efectivos correspondientes, incluido
  `777` para el administrador validado. No se crea `AUDIT_READ`, no se usa
  `audit.read` y no se modifica `public.permissions`.

La estructura canónica queda expresada como:

```text
Aplicación IAM
└── Módulo AUDIT
    └── Recurso AUDIT
        ├── 444 (READ_ONLY)
        └── 777 (permiso efectivo del administrador validado)
```

## Solución consolidada de la FASE 0.4

- Reutilización de `security.audit_log` para eventos RBAC.
- Incorporación, backfill y restricción `NOT NULL` de `application_id`.
- Normalización de entidades y acciones históricas.
- Creación o reutilización del módulo y recurso `AUDIT`, y de su relación
  canónica `module_resources`.
- Protección de las consultas con el modelo RBAC existente y códigos de
  permiso UNIX/Linux.
- Eliminación de la propuesta incompatible `AUDIT_READ` / `audit.read`.
- Endpoints de consulta, Swagger y pruebas de generación y lectura de auditoría.
- Desactivación lógica controlada de la relación histórica `IAM → AUDIT`.

Las migraciones relacionadas son:

- [`2026-11-30-phase-0.4-rbac-audit.sql`](./database/migrations/2026-11-30-phase-0.4-rbac-audit.sql)
- [`2026-11-30-phase-0.4-audit-resource.sql`](./database/migrations/2026-11-30-phase-0.4-audit-resource.sql)

## Recomendaciones futuras

1. Mantener `IAM → AUDIT` inactiva durante varios ciclos de pruebas y UAT.
2. Si no aparecen efectos secundarios, evaluar una migración posterior para
   eliminar físicamente la relación histórica, preservando la trazabilidad
   requerida.
3. Revisar la estrategia de unicidad lógica de `module_resources` antes de
   imponer constraints: una unicidad sobre `(module_id, resource_id)` evita
   duplicar el mismo par, pero **no** evita que el mismo recurso se asocie a
   módulos diferentes.
4. Si el modelo permite asociaciones activas únicas y conserva relaciones
   históricas inactivas, evaluar índices únicos parciales sobre filas activas.
   Para impedir que un recurso tenga más de un módulo activo, la unicidad
   tendría que considerar `resource_id` entre filas activas; la unicidad del
   par puede evaluarse por separado. No se añadió ningún índice en esta fase.
5. Mantener `security.audit_log` como único repositorio oficial de auditoría
   RBAC.
6. Revisar periódicamente la homologación de acciones para detectar eventos
   legacy que aún no estén normalizados.

## Criterio de cierre

Con la relación histórica desactivada, la relación canónica operativa y las
pruebas de autenticación, autorización, caché, JWT, navegación y consulta de
auditoría satisfactorias, la FASE 0.4 queda **cerrada satisfactoriamente**.
