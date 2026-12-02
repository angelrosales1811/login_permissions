# Plan de implementación — FASE 0.5 Optimización de rendimiento

**Objetivo:** preparar la plataforma para crecimiento mediante mejoras medibles
en la reconstrucción de permisos, consultas de base de datos y generación de
árboles para exportación.  
**Estado:** ejecución parcial. La generación de `permission_cache` está
agrupada y transaccional; el código de snapshots JSONB está implementado y su
migración se aplicó en producción. Falta desplegar/validar el código de
aplicación, medir rendimiento y completar la validación de integración; los
cambios de índices siguen pendientes.  
**Documentos de referencia:** [Análisis de FASE 0.5](./FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md)
y [estado general de la base de datos](./ESTADO-GENERAL-BASE-DATOS-2026-11-30.md).

## 1. Propósito y alcance

Este plan transforma el análisis de FASE 0.5 en trabajo secuencial, verificable
y reversible para las tres subfases:

- **0.5.1 — Permission Cache:** optimizar la regeneración parcial de
  `security.permission_cache` y conservar el rebuild global solo para
  mantenimiento/reparación.
- **0.5.2 — Índices:** comprobar que los índices existentes sirven las consultas
  reales, resolver duplicados seguros y agregar índices únicamente cuando los
  planes de ejecución lo justifiquen.
- **0.5.3 — Árboles:** materializar los árboles de acceso, navegación y sistema
  para exportaciones, con aislamiento, invalidación y recuperación ante fallos.

El plan no autoriza cambiar el modelo de permisos UNIX/Linux ni cambiar la
semántica pública de los endpoints. Tampoco crea un `permission_log` sin
confirmar primero qué necesidad representa; la auditoría funcional sigue el
modelo vigente de `security.audit_log`.

## 2. Estado inicial confirmado

- `PermissionCacheService` tiene métodos de reconstrucción por usuario, por rol
  y global. La generación usa una consulta agrupada, deduplicación en memoria,
  reemplazo transaccional y bloqueo advisory por usuario. `rebuildUsersByRole`
  y `rebuildAllCaches` procesan usuarios con concurrencia máxima de cinco; el
  rebuild global devuelve errores identificados por usuario.
- Las pruebas focalizadas cubren deduplicación, resultado vacío, concesiones
  sin aplicación y propagación de errores de escritura. El build y esas pruebas
  pasan; no se han medido paridad de integración, concurrencia real ni p50/p95
  antes/después.
- Las rutas actuales de modificación de usuarios/roles reconstruyen los
  usuarios afectados en los casos identificados en el análisis. El endpoint de
  reconstrucción global existe y debe mantenerse como herramienta explícita.
- Los endpoints `access-tree`, `menu-tree` y `system-tree` usan un snapshot
  privado JSONB por usuario. El perfil se hidrata en vivo, `system-tree` deriva
  de `access-tree` y los árboles siguen siendo solo una proyección de lectura.
  La migración `phase_0_5_tree_snapshots` se aplicó en producción el
  2026-12-01; se verificaron las tres tablas con RLS, sin grants a roles de API,
  y 18 triggers de invalidación.
- El snapshot guarda aparte el árbol de acceso, los menús y el contexto mínimo
  necesario para conservar la auditoría de navegación en cache hits. Las
  revisiones globales y por usuario se actualizan en triggers; el upsert solo
  acepta el payload si ambas revisiones siguen vigentes. Errores de cache hacen
  fallback al cálculo live.
- La captura compartida el 2026-11-30 reporta PostgreSQL 17.11, base `postgres`,
  rol conectado `postgres`, zona horaria UTC y tamaño de base de 13 MB. Los
  parámetros registrados fueron `shared_buffers = 224 MB`, `work_mem = 2184
  kB` y `effective_cache_size = 384 MB`; no se pueden evaluar sin conocer
  memoria del servidor, concurrencia y carga.
- El inventario reporta 59 constraints (19 PK, 16 UNIQUE y 24 FK), todas
  validadas; no reporta constraints `CHECK`. También reporta 61 índices
  válidos/listos/activos, de los cuales 21 tienen cero búsquedas en la
  estadística consultada. El reinicio de estadísticas de base reportado es
  2026-10-02 17:54:14 UTC. El cero uso no es criterio suficiente para retirar
  un índice, y debe confirmarse por separado el periodo de `pg_stat_statements`.
- La captura encontró seis pares con claves únicas equivalentes:
  `applications(code)` (`applications_code_key` / `uq_applications_code`);
  `module_resources(module_id, resource_id)`
  (`module_resources_module_id_resource_id_key` /
  `uq_module_resources_module_resource`);
  `modules(application_id, internal_name)` (`uq_modules_app_internal_name` /
  `uq_modules_application_internal_name`);
  `role_modules(role_id, module_id)` (`role_modules_role_id_module_id_key` /
  `uq_role_modules_role_module`);
  `role_permissions(role_id, resource_id)`
  (`role_permissions_role_id_resource_id_key` /
  `uq_role_permissions_role_resource`); y `user_roles(user_id, role_id)`
  (`user_roles_user_id_role_id_key` / `uq_user_roles_user_role`). En cada caso
  hay que distinguir constraints de índices manuales y revisar dependencias
  antes de proponer una limpieza.
- Además, `modules` y `resources` tienen unicidad global en `internal_name` y
  unicidad adicional por `(application_id, internal_name)`. En
  `role_permissions` coexisten las claves únicas `(role_id, resource_id)` y
  `(application_id, role_id, resource_id, permission_id)`. Estas reglas
  requieren confirmación funcional; no son cambios automáticos de rendimiento.
- En el esquema consultado, `security.permission_cache` tiene 19 filas, cero
  nulos en `application_id`, `permission_id`, `active` y `calculated_at`, y
  cero referencias huérfanas en las verificaciones ejecutadas. Sin embargo,
  solo se reporta FK hacia `applications`; el snapshot permite NULL en esas
  cuatro columnas. La limpieza o endurecimiento del esquema requiere decidir
  primero el contrato de la caché.
- Se reportaron tres `menu_items.module_id` nulos; no hubo NULL en
  `menu_items.active`, `role_modules.application_id` ni
  `resources.application_id`. `security.permission_cache_backup_20261122`
  existe, ocupa 8 KB y tiene 14 filas estimadas. No se encontró una relación
  `permission_log`.
- La consulta de estadísticas incluyó lecturas de `user_roles` con 593 y 556
  llamadas (promedios de 0.213 ms y 0.175 ms), lecturas de `permission_cache`
  con 151 llamadas (0.285 ms promedio) y una forma de inserción de cache con 30
  llamadas, 60 filas y 6.861 ms promedio. Son agregados mixtos, no una línea
  base de aplicación ni una medición de p95; la salida también contiene DDL,
  migraciones, `EXPLAIN` y operaciones administrativas.
- Estos resultados son un inventario, no una prueba de desempeño ni una
  certificación de producción. La base observada es pequeña; antes de crear o
  retirar índices se deben confirmar esquema activo, dependencias, consultas,
  planes y carga representativa.
- El CSV [`Supabase Snippet Base Completa.csv`](<./database/Supabase Snippet Base Completa.csv>)
  aporta columnas, tipos, nullabilidad, defaults y referencias PK/FK; no es un
  inventario completo de índices, estadísticas ni datos.
- En el snapshot, `security.permission_cache.application_id`,
  `permission_id`, `active` y `calculated_at` permiten `NULL`, aunque el código
  los genera como valores presentes y la entidad TypeORM no declara esas
  columnas como nullable. `application_id` tiene FK a `public.applications`;
  el CSV no reporta FKs para `user_id`, `role_id`, `resource_id` ni
  `permission_id`.
- `permission_code` es `VARCHAR(3) NOT NULL` en el cache y en el catálogo de
  permisos; este plan no amplía ni cambia el modelo UNIX/Linux.
- `public.role_permissions.application_id` y sus IDs de rol, recurso y permiso
  son `NOT NULL`; `application_id` referencia `public.applications`.
  `menu_permissions.application_id` también es `NOT NULL`.
  `user_roles.active`, `role_modules.active`, `module_resources.active` y
  `menu_permissions.active` son `NOT NULL`; `role_modules.application_id`
  permite `NULL`. `resources.application_id` también permite `NULL`, mientras
  `modules.application_id`, `menus.application_id` y `menu_items.application_id`
  son `NOT NULL`.
- El snapshot incluye `security.permission_cache_backup_20261122`. Debe tratarse
  como respaldo, no como fuente de permisos ni como parte del rebuild activo,
  hasta que su propietario confirme retención y eventual limpieza.
- No aparece una tabla `permission_log` en el CSV; esto coincide con la
  búsqueda previa en código y migraciones, pero no sustituye una consulta al
  esquema activo si el snapshot no es reciente.

## 3. Principios y decisiones de diseño

1. **Medir antes y después.** Toda optimización debe compararse con una línea
   base reproducible y datos representativos.
2. **No reconstruir globalmente por una mutación local.** Invalidar o
   reconstruir únicamente el usuario, rol o conjunto afectado; no invocar el
   rebuild global desde los flujos normales de escritura.
3. **Mantener semántica.** Preservar el conjunto efectivo de permisos,
   deduplicación, ámbito de aplicación, filtros de estado y forma de respuesta.
   Las correcciones funcionales fuera de ese objetivo requieren aprobación
   separada.
4. **Cambios aditivos y reversibles.** Las tablas de caché son datos derivados;
   los índices deben conservar constraints y relaciones históricas.
5. **No servir datos de autorización obsoletos.** Las proyecciones de árboles
   son para lectura/exportación, no una fuente autoritativa para guards.
6. **No agregar infraestructura por defecto.** Reutilizar PostgreSQL salvo que
   mediciones y una decisión arquitectónica justifiquen otro backend.

## 4. Secuencia de ejecución

| Orden | Entregable | Dependencia | Criterio para avanzar |
|---|---|---|---|
| 0 | Línea base y esquema real documentados | Ninguna | Métricas repetibles; inventario de constraints/índices confirmado |
| 1 | Regeneración parcial de cache optimizada | Orden 0 | Paridad funcional y mejora medible sin rebuild global por cambio |
| 2 | Índices revisados y migración mínima | Orden 0; coordinación con orden 1 | Planes medidos; duplicados aprobados para conservar o retirar |
| 3 | Árbol canónico cacheado y vistas derivadas | Orden 0; invalidación aprobada | Paridad de respuestas, aislamiento y frescura probados |
| 4 | Despliegue gradual y cierre | Órdenes 1–3 | Métricas estables, rollback practicado y criterios de cierre satisfechos |

Las órdenes 1 y 2 pueden avanzar en paralelo después de la línea base, pero la
creación/limpieza de índices debe basarse en consultas críticas observadas. La
orden 3 requiere acordar primero el contrato de exportación y las reglas de
invalidación.

## 5. Orden 0 — Línea base y verificación del entorno

### Tareas

1. Confirmar con el responsable de base de datos el ambiente destino, versión,
   volumen esperado y ventana de trabajo. Usar una cuenta de lectura con
   privilegios mínimos para inventarios rutinarios; reservar `postgres` para
   tareas que requieran elevación.
2. Resolver la referencia a `permission_log`: buscarla en el esquema real y
   confirmar si es una tabla existente, una métrica/log de aplicación o una
   referencia a `security.audit_log`. No crear una tabla por inferencia.
3. Comparar el CSV con `information_schema.columns`, `pg_constraint` y entidades
   TypeORM para confirmar vigencia y reconciliar nullabilidad, defaults, tipos
   y FKs; no inferir que el CSV contiene todos los índices.
4. Repetir en el entorno destino las comprobaciones de `NULL` y referencias
   inválidas de `security.permission_cache` para usuario, rol, recurso,
   aplicación y permiso. La captura del 2026-11-30 reporta 19 filas, cero
   nulos en `application_id`, `permission_id`, `active` y `calculated_at`, y
   cero huérfanos en los IDs comprobados; la comprobación no reemplaza la
   validación en el entorno donde se desplegará.
5. Determinar si `application_id`, `permission_id`, `active` y `calculated_at`
   deben ser obligatorios en `permission_cache`, comparando el contrato de
   TypeORM, la escritura del servicio y la captura activa. Acordar por escrito
   si se endurecerán con `NOT NULL` y si se añaden FKs; no es requisito agregar
   FKs a una caché derivada si su política de invalidación garantiza integridad.
   Si se aprueban constraints, incluir verificación previa, backfill solo con
   datos reconstruibles, validación y rollback.
6. Confirmar qué datos y retención tiene `security.permission_cache_backup_20261122`;
   excluirlo de lecturas/rebuilds activos y no borrarlo en esta fase sin
   aprobación explícita. La captura estima 14 filas y 8 KB; confirmar
   propietario y política de retención.
7. Para `role_modules.application_id`, `resources.application_id` y
   `public.menu_items.module_id`/`active`, medir nulos y definir si son válidos
   en el modelo. Resolver explícitamente las tres filas observadas con
   `menu_items.module_id IS NULL`; no inferir su módulo ni cambiar su
   visibilidad sin verificar navegación y autorización. Confirmar consistencia
   entre aplicación, módulo y recurso.
8. Guardar el resultado del inventario de índices, incluyendo definición
   completa, unicidad, validez, `indisready`, predicado, columnas clave e
   `INCLUDE`, tamaño, escaneos, reset de estadísticas y constraint asociado.
   Registrar por separado los 21 índices que aparecieron con cero búsquedas;
   no clasificarlos como eliminables solo por ese contador.
9. Reconciliar catálogo desplegado con migraciones y entidades versionadas.
   Verificar de forma explícita los seis pares de índices equivalentes y
   confirmar cuál objeto debe ser canónico en cada caso. Revisar también:
   - unicidad global y por aplicación de `modules.internal_name` y
     `resources.internal_name`;
   - unicidad de `role_permissions(role_id, resource_id)` frente a la clave
     de cuatro columnas;
   - discrepancias entre índices desplegados y migraciones de
     `role_permissions`.
10. Acordar con el dueño del modelo si nombres de módulos/recursos se pueden
    repetir entre aplicaciones y si un rol puede tener más de un permiso por
    recurso. No cambiar esas reglas como efecto incidental de eliminar índices.
11. Identificar consultas RBAC frecuentes y costosas. Obtener planes con
    `EXPLAIN (ANALYZE, BUFFERS)` solo en un entorno controlado y con carga
    representativa: `ANALYZE` ejecuta la consulta y puede consumir recursos.
    Registrar también el periodo propio de `pg_stat_statements`; no asumir que
    coincide con `pg_stat_database.stats_reset`.
12. Medir, en al menos cinco ejecuciones comparables, tiempo p50/p95, número de
   consultas, filas procesadas y errores para:
   - reconstrucción de caché de un usuario;
   - reconstrucción para un rol con varios usuarios;
   - reconstrucción global explícita;
   - generación de cada árbol.
13. Registrar la forma actual de las respuestas de los tres endpoints y
   comparar permisos efectivos para casos con múltiples roles, aplicaciones,
   permisos duplicados, usuarios sin roles y asociaciones inactivas. Incluir
   los tres `menu_items.module_id IS NULL`, `menu_items.active IS NULL` y
   usuarios sin aplicaciones/módulos en las muestras.

### Salida

Un registro versionado con: esquema real, métricas base, periodo de
estadísticas, consultas críticas, resultados de paridad, riesgos y decisiones
pendientes. Diferenciar hechos observados de hipótesis del repositorio. No
crear ni borrar índices o constraints en esta orden.

### Puerta de salida

No iniciar cambios de esquema de 0.5.2 ni lectura cacheada de árboles hasta
tener: (a) ambiente y permisos de consulta confirmados; (b) decisión funcional
sobre las reglas de unicidad; (c) clasificación de los tres elementos de menú
sin módulo; y (d) línea base repetible. Si no se dispone de carga representativa,
documentar esa limitación y mantener el cambio de índices condicionado, no
inventar una mejora a partir de la captura pequeña.

## 6. Orden 1 — Subfase 0.5.1: refactor de Permission Cache

### 6.1 Diseño de generación

1. Definir como clave funcional de deduplicación la combinación que ya utiliza
   el servicio: usuario, aplicación, recurso y `permission_code`. Documentar
   cómo se elige `role_id`/`permission_id` cuando varios roles producen la
   misma concesión, manteniendo el resultado compatible con los consumidores.
2. Comprobar en el esquema activo y en los datos si existen filas de cache con
   `application_id`, `permission_id`, `active` o `calculated_at` nulos. No
   convertirlas silenciosamente en permisos válidos. Si son inválidas,
   reconstruirlas o retirarlas como datos derivados y demostrar que no afectan
   el acceso.
3. Acordar si las columnas que el generador siempre llena deben pasar a
   `NOT NULL` y si `permission_id` debe tener FK. Solo después de validar los
   datos, actualizar migración y entidad conjuntamente; no hacer cambios de
   constraints por el solo hecho de que el CSV marque nullable.
4. Confirmar que la clave única de cache observada en PostgreSQL coincide con
   la entidad TypeORM y con la clave funcional. La exportación CSV describe
   columnas y constraints PK/FK, no sustituye al inventario de índices.
5. Inspeccionar los patrones repetidos de lectura observados en la captura:
   dos formas de consulta de `user_roles` registraron 593 y 556 llamadas; una
   forma de lectura de cache registró 151 llamadas. Estos datos solo sirven
   para priorizar consultas: confirmar que corresponden al flujo de cache y
   reproducirlos en la medición de la orden 0 antes de atribuirles costo.
6. Reemplazar la lectura de todos los `RolePermission` seguida de filtro en
   memoria por una consulta agrupada que una:
   `UserRole` activo → `RolePermission` activo → `Permission` activo.
7. Seleccionar solo las columnas que se guardan en la cache; eliminar la
   consulta `findOne` por cada permiso.
8. Deduplicar el resultado en SQL o de manera lineal en memoria mediante un
   mapa indexado por la clave funcional. Evitar búsquedas repetidas con
   `Array.some` sobre el arreglo acumulado.
9. Revisar explícitamente filtros de estado y aplicación. `role_permissions`
   tiene `application_id NOT NULL`, pero la columna correspondiente del cache
   permite `NULL` en el snapshot. Mantener la aplicación de origen en el join y
   no producir una fila cacheada con aplicación nula.
10. Mantener el comportamiento existente salvo que una discrepancia se apruebe
   como cambio funcional separado y tenga pruebas de regresión.

### 6.2 Reemplazo transaccional y concurrencia

1. Consolidar el reemplazo para que una reconstrucción no elimine la cache dos
   veces: actualmente `rebuildUserPermissionCache` invalida antes de llamar a
   `generateUserPermissionCache`, que vuelve a eliminarla.
2. Ejecutar dentro de una transacción por usuario:
   - serializar reconstrucciones simultáneas del mismo usuario;
   - eliminar filas previas del usuario;
   - insertar el conjunto calculado por lote;
   - confirmar solo cuando la generación finalice correctamente.
3. Seleccionar y documentar el mecanismo de serialización compatible con
   despliegues multi-instancia. Evaluar bloqueo transaccional por usuario o
   mecanismo equivalente; no depender únicamente de un mutex local al proceso.
4. Si el usuario no tiene roles o el resultado es vacío, confirmar la
   eliminación de filas previas y devolver cero, sin dejar estado parcial.
5. Si la operación falla, hacer rollback y propagar el error; no responder con
   un cache vacío que parezca un éxito.

### 6.3 Reconstrucción de conjuntos afectados

1. Mantener un punto de entrada para reconstruir un usuario.
2. Para cambios de rol, obtener usuarios con relación activa, deduplicar sus
   IDs y procesarlos con concurrencia acotada; no usar `Promise.all` sin límite.
3. Para cambios directos de usuario, reconstruir únicamente ese usuario.
4. Confirmar que `ModuleResources` y `MenuPermissions`, al consultarse
   directamente según el comportamiento actual, no desencadenen rebuilds
   innecesarios de `permission_cache`.
5. Mantener `rebuildAllCaches` como operación explícita de mantenimiento.
   Añadir métricas de progreso/errores por usuario y evitar bloquear peticiones
   normales con una operación masiva.
6. Revisar `getCacheHealth` para evitar consultas de conteo individuales por
   usuario; evaluar una consulta agregada si esa ruta resulta relevante en las
   mediciones.

### 6.4 Componentes y pruebas

Archivos/componentes a revisar durante la implementación:

- `src/modules/permissions/permission-cache.service.ts`
- `src/modules/permissions/entities/permission-cache.entity.ts`
- módulo y pruebas de `src/modules/permissions/`
- servicios de roles, usuarios y permisos que disparan invalidación/rebuild
- endpoint explícito de cache global, que debe permanecer separado del camino
  automático de cambios normales

Pruebas necesarias:

- paridad del conjunto de permisos antes/después para una matriz de usuarios;
- deduplicación de concesiones producidas por varios roles;
- usuario sin roles y permisos inactivos;
- error durante inserción revierte la sustitución completa;
- dos reconstrucciones simultáneas del mismo usuario no producen pérdida ni
  duplicación;
- cambio local actualiza solo al usuario o usuarios impactados;
- las mutaciones normales nunca llaman `rebuildAllCaches`;
- rebuild global explícito sigue procesando todos los usuarios activos.

### Criterio de aceptación de 0.5.1

- Mismo resultado funcional que la implementación anterior para la matriz de
  regresión acordada.
- Número de consultas de permisos limitado y no proporcional a la cantidad de
  permisos de un usuario (sin N+1).
- No hay reconstrucción global en ningún cambio normal de usuario/rol.
- Reemplazo transaccional, seguro ante error y concurrencia.
- Comparación p50/p95 frente a la línea base; meta recomendada inicial:
  reducir al menos 50% las consultas SQL por reconstrucción y mejorar al menos
  30% su p95 en el conjunto de prueba representativo. Confirmar o ajustar estas
  metas antes de comenzar la implementación.

## 7. Orden 2 — Subfase 0.5.2: validar y optimizar índices

### 7.1 Validación del inventario

1. Repetir el inventario contra el entorno destino usando una consulta que
   distinga posición de columnas clave, columnas `INCLUDE`, índices parciales,
   estado válido/listo, constraint asociado y predicado.
2. Para cada consulta crítica identificada en la orden 0, registrar tabla,
   filtros, joins, ordenamiento, frecuencia, cardinalidad estimada/real y
   `EXPLAIN (ANALYZE, BUFFERS)`.
3. Contrastar índices por:
   - esquema y tabla;
   - columnas clave y su orden;
   - columnas incluidas;
   - predicado de índice parcial;
   - constraint/PK que depende del índice;
   - tamaño, uso, escaneos y costo de mantenimiento.
4. Confirmar si los pares listados como equivalentes son realmente
   duplicados. Los nombres similares no bastan; comparar definición,
   predicado, orden y dependencias.
5. Priorizar la investigación de estos seis pares confirmados en la captura,
   volviendo a contrastarlos en el entorno destino:

   | Tabla | Objetos equivalentes reportados | Resolución a documentar |
   |---|---|---|
   | `applications` | `applications_code_key` / `uq_applications_code` | Mantener una única constraint UNIQUE canónica, si definiciones y dependencias coinciden. |
   | `module_resources` | `module_resources_module_id_resource_id_key` / `uq_module_resources_module_resource` | Conservar el índice exigido por la constraint; retirar el índice manual solo tras validar dependencias. |
   | `modules` | `uq_modules_app_internal_name` / `uq_modules_application_internal_name` | Confirmar duplicidad exacta y conservar una sola constraint equivalente. |
   | `role_modules` | `role_modules_role_id_module_id_key` / `uq_role_modules_role_module` | Conservar el índice exigido por la constraint; retirar el índice manual solo tras validar dependencias. |
   | `role_permissions` | `role_permissions_role_id_resource_id_key` / `uq_role_permissions_role_resource` | Conservar el índice exigido por la constraint; retirar el índice manual solo tras validar dependencias. |
   | `user_roles` | `user_roles_user_id_role_id_key` / `uq_user_roles_user_role` | Conservar el índice exigido por la constraint; retirar el índice manual solo tras validar dependencias. |

   La captura y las migraciones pueden diferir por ambiente. No ejecutar
   limpieza hasta tener la definición real, los objetos dependientes, la
   constraint canónica y el mecanismo de rollback registrados.

### 7.2 Decidir cambios

1. **No agregar** índices solo porque un nombre de columna aparece en la lista
   objetivo. Agregar uno solo si la consulta real demuestra cuello de botella y
   el plan de ejecución mejora con una prueba representativa.
2. **No eliminar** un índice asociado a `PRIMARY KEY`, `UNIQUE` u otro
   constraint. Si un índice manual duplica al que exige un constraint,
   conservar el índice respaldado por constraint y validar dependencias antes
   de proponer la eliminación del redundante.
3. Revisar si hay índices cuyo prefijo no ayuda a las consultas principales,
   sin asumir que todos deban ser simples. El inventario debe representar
   `role_id`, `user_id`, `module_id`, `resource_id`, `permission_id` y
   `application_id` en las tablas donde realmente se filtran o relacionan.
4. Verificar el posible drift en `role_permissions`: el catálogo compartido
   mostró índices de cuatro columnas y otros sobre `(role_id, resource_id)`,
   mientras la migración versionada conocida describe otro conjunto. Acordar
   una fuente de verdad antes de editar migraciones.
5. Resolver como decisiones de modelo —no como simple limpieza de índices—:
   - si `modules.internal_name` y `resources.internal_name` deben ser únicos
     globalmente o solo dentro de `application_id`; el inventario muestra
     ambas reglas;
   - si `role_permissions` debe permitir una o varias filas por combinación
     rol/recurso; la clave `(role_id, resource_id)` restringe a una fila,
     aunque exista la clave única de cuatro columnas.
   No relajar unicidad global ni cambiar la cardinalidad de permisos sin
   aprobación funcional, datos de compatibilidad y pruebas de regresión.
6. Tratar los 21 índices con `idx_scan = 0` como candidatos a análisis, no como
   candidatos automáticos a borrado. Registrar el reset de estadísticas,
   duración y carga observada; una constraint UNIQUE puede necesitar su índice
   aunque no figure en `idx_scan`.
7. Proponer migraciones independientes y reversibles solo después de aprobar
   una matriz índice → consulta → beneficio esperado. Mantener separada la
   eliminación de redundancias de la creación de índices nuevos. Para índices
   de gran tamaño, decidir una estrategia compatible con disponibilidad y las
   reglas transaccionales del migrador.

### 7.3 Pruebas y aceptación

- La matriz debe registrar, para cada índice conservado/añadido/retirado, la
  consulta que justifica la decisión y el plan antes/después.
- Todos los índices requeridos por constraints quedan presentes y válidos.
- Migración probada sobre copia representativa y sobre un esquema ya migrado;
  no debe duplicar índices al repetirse si el sistema de migraciones lo permite.
- No se aceptará un índice nuevo si no mejora una consulta relevante o si su
  costo de escritura/almacenamiento no está justificado.
- Índices duplicados solo se retiran tras confirmar constraint, dependencias,
  uso y rollback.
- Los seis pares confirmados tienen resolución explícita: redundancia retirada
  con migración probada, o excepción documentada con justificación técnica y
  responsable. Las decisiones sobre unicidad global y cardinalidad de
  `role_permissions` están aprobadas o se mantienen sin cambios por falta de
  aprobación; no pueden alterarse implícitamente.
- La validación no interpreta los 21 índices con cero búsquedas como prueba de
  que sobren, ni la presencia de índices como prueba de que cubran las
  consultas objetivo.

## 8. Orden 3 — Subfase 0.5.3: materializar árboles para exportación

### 8.1 Decisión previa de almacenamiento

El usuario aprobó el 2026-12-01 una tabla derivada PostgreSQL en `security` con
payload `JSONB` y un snapshot por usuario, sin introducir Redis. La migración
`supabase/migrations/20261201035236_phase_0_5_tree_snapshots.sql` ya se aplicó
en producción mediante Supabase MCP.

Propuesta de proyección:

- Un snapshot interno por usuario con sus componentes de acceso y navegación.
  El snapshot debe conservar por separado los datos de aplicaciones/recursos y
  los menús, porque `menu-tree` debe seguir disponible aunque el usuario no
  tenga aplicaciones o módulos en `access-tree`.
- Derivar las respuestas `access-tree`, `menu-tree` y `system-tree` desde ese
  snapshot para evitar almacenar tres copias públicas potencialmente
  divergentes.
- Guardar payload estructural, revisiones global y por usuario, y fecha de
  generación.
- No duplicar `email`/nombre del usuario en el payload; hidratar los metadatos
  desde el perfil al construir la respuesta.
- Definir clave única por `user_id` para un snapshot combinado. Si se decide
  persistir cada tipo por separado, usar `(user_id, tree_type)`. El árbol actual
  agrega aplicaciones; si se introduce filtro por aplicación, incluir ese
  ámbito en la clave.

El diseño implementado mantiene metadatos personales fuera del payload y usa
revisiones transaccionales para que una mutación concurrente no deje un
snapshot obsoleto elegible para lectura.

### 8.2 Construcción, lectura e invalidación

Implementado:

- `TreeSnapshotService` lee revisiones y snapshots, reconstruye en cache miss y
  persiste solo si las revisiones capturadas siguen vigentes. Los fallos de
  lectura/escritura quedan registrados y devuelven el resultado live.
- `UsersService` conserva la estructura de respuesta de los tres endpoints,
  hidrata el usuario fuera del JSONB y guarda navegación separada del árbol de
  acceso para usuarios sin aplicaciones/módulos.
- `NavigationService` conserva el evento `NAVIGATION_MODULE_FILTER` también en
  cache hits con el contexto guardado en el snapshot.
- La migración añade RLS y revoca grants directos a roles de API; sus triggers
  cambian revisiones en la misma transacción que las modificaciones fuente.

Pendiente de aceptación:

1. Verificar en PostgreSQL paridad profunda entre resultados live y cacheados
   para perfiles con múltiples roles/aplicaciones, sin asociaciones y con
   asociaciones inactivas.
2. Confirmar invalidación de todas las tablas listadas mediante pruebas de
   integración, incluyendo fallos y concurrencia.
3. Medir hits/misses, p50/p95 y tamaño de payload con carga representativa.
4. Confirmar mediante pruebas de integración que los triggers aplicados
   invalidan/avanzan revisiones para:
   - `UserRoles`, `RoleModules`, `RolePermissions`;
   - `ModuleResources`;
   - permisos de menús, `Menus` y `MenuItems`;
   - activación/desactivación de usuarios, roles, módulos, recursos,
     aplicaciones, permisos, menús y elementos que alteren el árbol.
5. Alcance de invalidación:
   - cambio de relación usuario-rol: usuario afectado;
   - cambio de permiso/módulo de un rol: usuarios activos del rol;
   - cambio compartido que no pueda resolverse a usuarios específicos:
     invalidar proyecciones afectadas sin reconstruirlas durante la escritura.
6. En caso de inconsistencia de versión, fallar a construcción live y emitir una
   señal operativa; no servir el snapshot potencialmente obsoleto.
7. Mantener guards y autorización leyendo fuentes autoritativas existentes;
   el árbol cacheado es para respuesta/exports, no para tomar decisiones
   sensibles de autorización.
8. Conservar las formas públicas actuales de `access-tree`, `menu-tree` y
   `system-tree`, incluidos campos, orden y comportamiento de usuarios sin
   asociaciones.
9. Validar los casos permitidos por el esquema: `role_modules.application_id`
    y `resources.application_id` pueden ser nulos; `menu_items.module_id` y
    `menu_items.active` también pueden ser nulos. No inferir un módulo o
    aplicación ni relajar silenciosamente el filtro actual de filas activas.
    `module_resources` no contiene `application_id`; resolver el ámbito desde
    las entidades relacionadas y validar consistencia entre ellas.

### 8.3 Pruebas y aceptación

- Comparación profunda de la respuesta en vivo y cacheada para los tres árboles.
- Aislamiento: usuario A nunca obtiene datos del usuario B; verificar casos de
  varios roles y aplicaciones.
- Incluir en las pruebas los tres casos observados de `menu_items.module_id`
  nulo y las asociaciones inactivas; acordar el resultado esperado antes de
  cambiar la construcción actual.
- Invalidación probada por cada relación/entidad incluida en la lista anterior.
- Tras confirmar una mutación, una lectura nunca devuelve permisos anteriores.
- Cache miss, vencimiento, error de persistencia, reconstrucción concurrente y
  limpieza no afectan la disponibilidad de la respuesta live.
- Los árboles cacheados nunca se usan como fuente de autorización; los guards
  siguen consultando las fuentes RBAC vigentes.
- Métricas de hit/miss, latencia, tiempo de regeneración y tamaño del payload.
- Meta recomendada inicial: mejora de al menos 30% en p95 de lectura repetida
  de árboles frente a la línea base, manteniendo frescura inmediata después de
  cambios RBAC. Acordar esta meta al revisar métricas de la orden 0.

## 9. Validación integral y despliegue

1. Implementar cada orden en cambios pequeños, con pruebas unitarias e
   integración enfocadas y revisión de seguridad para cache de permisos/árboles.
2. Ejecutar build, lint, suite de pruebas pertinente y migraciones sobre una
   base de prueba restaurada. La captura de 13 MB y las pocas filas RBAC
   observadas no son suficientes para medir escalabilidad: complementar con
   volumen sintético representativo del crecimiento esperado, sin datos
   personales reales.
3. Comparar p50/p95, consultas SQL, buffers, CPU, tamaño/uso de índices,
   duración de rebuild, tasa de errores y frescura del árbol. Usar métricas
   propias de cada fase y carga reproducible; no usar los agregados actuales de
   `pg_stat_statements` como línea base de aplicación.
4. Desplegar primero cambios de código compatibles con el esquema anterior;
   después aplicar migraciones aditivas. Retirar índices redundantes solo en
   una operación independiente y aprobada. Confirmar previamente el backup,
   rollback y la validez de constraints.
5. Activar la lectura de árboles cacheados primero en un despliegue gradual,
   solo después de validar paridad;
   conservar una ruta de fallback live y documentar cómo deshabilitar la
   proyección.
6. Vigilar errores de invalidación y diferencias cache-vs-live durante el
   periodo de observación acordado.
7. Registrar para cada despliegue ambiente, versión de migración, resultados
   antes/después, decisiones sobre índices y reglas de unicidad, errores,
   responsable y aprobación de rollback.

### Reversión

- **Permission Cache:** volver al generador anterior si hay discrepancia
  funcional; no borrar datos fuente RBAC. Conservar endpoint global de
  reparación.
- **Índices:** revertir solo índices manuales aprobados. No retirar índices de
  constraints ni tablas fuente. Ejecutar la reversión bajo la estrategia de
  disponibilidad acordada.
- **Árboles:** desactivar lectura de la proyección y volver a cálculo live. La
  tabla cacheada se puede conservar temporalmente o truncar/eliminar tras
  detener consumidores; no es fuente maestra ni auditoría.

## 10. Criterio de cierre de FASE 0.5

La fase se declara completa cuando:

- 0.5.1 conserva regeneración parcial en todos los flujos normales, elimina el
  N+1 validado, mantiene resultados RBAC equivalentes y pasa pruebas de error y
  concurrencia; el rebuild global queda explícito.
- 0.5.2 cuenta con inventario reconciliado entre catálogo, migraciones y
  constraints; cada uno de los seis pares de índices equivalentes tiene una
  resolución documentada; las reglas de unicidad global y de
  `role_permissions` están aprobadas; las consultas críticas cuentan con
  planes y resultados antes/después. No se retira ningún índice solo por tener
  cero búsquedas.
- 0.5.3 entrega árboles de exportación cacheados con contrato estable,
  aislamiento, invalidación inmediata y fallback probado.
- Se documentaron y resolvieron (o justificaron como válidos) los tres
  `menu_items.module_id` nulos, la nullabilidad de la caché, el propósito y
  retención de `permission_cache_backup_20261122`, y la ausencia/referencia de
  `permission_log`. No se crea una tabla de log por inferencia.
- Se dispone de una línea base comparable y una prueba de volumen
  representativo; el estado pequeño observado no se usa como prueba de
  escalabilidad.
- Se documentan métricas, resultados, migraciones aplicadas y procedimiento de
  rollback por entorno.
- No quedan errores críticos de autorización, datos obsoletos ni regresiones de
  rendimiento por encima de los límites acordados.

Hasta satisfacer todos los criterios, el estado debe permanecer como **avance
parcial**, aunque la consulta de catálogo indique `INDEXADO` para las seis
columnas.
