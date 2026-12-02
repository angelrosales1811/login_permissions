# Estado general de la base de datos

**Fecha de evaluación:** 2026-11-30
**Fuente:** resultados compartidos en `Archivos de consulta.txt`, generados
mediante consultas de catálogo, integridad, estadísticas e índices de
PostgreSQL.
**Alcance:** esquemas `public` y `security`, con énfasis en RBAC,
`security.permission_cache` y las consultas observadas.
**Tipo de evaluación:** análisis documental de una captura puntual; no se
ejecutaron consultas sobre la base, pruebas de carga ni cambios de esquema.

## 1. Resumen ejecutivo

La captura corresponde a una base pequeña: PostgreSQL 17.11, tamaño reportado
de 13 MB y pocas filas estimadas en las tablas RBAC. Las 59 constraints
reportadas están validadas y los 61 índices inventariados aparecen válidos,
listos y activos. En las comprobaciones realizadas, `security.permission_cache`
no presenta nulos en los campos examinados ni referencias huérfanas.

Se identifican, sin embargo, seis pares de índices o constraints con claves
únicas equivalentes, restricciones de unicidad que podrían ser más amplias que
el alcance por aplicación del modelo, y tres filas de `menu_items` con
`module_id` nulo. Además, varios campos de `permission_cache` admiten NULL en
el esquema aunque las 19 filas observadas están completas. Son riesgos de
mantenimiento y evolución, no evidencia suficiente de corrupción ni de una
falla de rendimiento actual.

**Conclusión:** las verificaciones ejecutadas no identifican fallas de
integridad en los aspectos medidos para el volumen de la captura, pero no
demuestran preparación para crecimiento ni certifican el funcionamiento
general. La FASE 0.5 continúa parcial: hacen falta validaciones de modelo,
limpieza controlada de redundancias, una línea base de rendimiento
representativa y completar la materialización de árboles descrita en el
[análisis de FASE 0.5](./FASE-0.5-ANALISIS-OPTIMIZACION-RENDIMIENTO.md) y el
[plan de implementación](./PLAN-IMPLEMENTACION-FASE-0.5-OPTIMIZACION-RENDIMIENTO.md).

## 2. Contexto y límites de la evidencia

La captura reporta:

| Métrica | Resultado |
|---|---|
| Versión de PostgreSQL | 17.11 |
| Base consultada | `postgres` |
| Rol conectado | `postgres` |
| Zona horaria | UTC |
| Tamaño de la base | 13 MB |
| `shared_buffers` | 224 MB |
| `work_mem` | 2184 kB |
| `effective_cache_size` | 384 MB |
| Reinicio de estadísticas de base reportado | 2026-10-02 17:54:14 UTC |

El rol `postgres` es privilegiado; los resultados no representan una cuenta
operativa de mínimo privilegio. Los parámetros de memoria se consignan como
evidencia y no se califican como suficientes o insuficientes: para ello se
necesitan la memoria del servidor, concurrencia, carga y configuración del
servicio administrado.

Las estadísticas de filas, lecturas, tuplas muertas y uso de índices son
contadores o estimaciones de PostgreSQL, no conteos exactos ni métricas de
latencia de extremo a extremo. La salida de `pg_stat_statements` incluye
consultas administrativas, DDL, migraciones y consultas generadas por
herramientas; no es una muestra aislada de tráfico de aplicación. No se
aportaron planes de ejecución, percentiles de latencia ni una carga de prueba
representativa. Por estas limitaciones, no se puede atribuir causalidad ni
declarar un cuello de botella a partir de esta captura.

## 3. Estado estructural observado

### 3.1 Constraints e integridad referencial

El inventario reporta **59 constraints**: 19 claves primarias, 16 únicas y
24 claves foráneas. Ninguna aparece como no validada. No se reportaron
constraints `CHECK`.

La validación de las constraints existentes es positiva, pero no equivale a
validar todas las reglas de negocio. La ausencia de `CHECK` tampoco es por sí
sola un defecto; conviene confirmar que las validaciones de dominio —por
ejemplo, el formato permitido de `permission_code`— estén cubiertas por el
código o por constraints deliberadamente definidas.

### 3.2 Índices duplicados o equivalentes

Se inventariaron **61 índices**, todos reportados como válidos, listos y
activos. La consulta encontró seis pares con claves iguales:

| Tabla | Clave equivalente | Observación |
|---|---|---|
| `applications` | `(code)` | `applications_code_key` y `uq_applications_code` |
| `module_resources` | `(module_id, resource_id)` | índice de la constraint y `uq_module_resources_module_resource` |
| `modules` | `(application_id, internal_name)` | `uq_modules_app_internal_name` y `uq_modules_application_internal_name` |
| `role_modules` | `(role_id, module_id)` | índice de la constraint y `uq_role_modules_role_module` |
| `role_permissions` | `(role_id, resource_id)` | índice de la constraint y `uq_role_permissions_role_resource` |
| `user_roles` | `(user_id, role_id)` | índice de la constraint y `uq_user_roles_user_role` |

Estas equivalencias pueden aumentar almacenamiento y costo de escrituras. La
base es pequeña, así que el costo absoluto observado es bajo. Antes de retirar
un objeto se deben identificar sus dependencias y distinguir el índice que
respalda una constraint del índice redundante; no se recomienda borrado
automático por nombre o por contador de uso.

También se observan restricciones con alcances distintos:

- `modules` tiene unicidad global en `internal_name` y unicidad por
  `(application_id, internal_name)`. Además del par equivalente anterior, la
  unicidad global impide repetir el nombre de módulo en otra aplicación.
- `resources` tiene unicidad global en `internal_name` y unicidad por
  `(application_id, internal_name)`. La regla global también impide reutilizar
  el mismo nombre entre aplicaciones.
- `role_permissions` tiene unicidad en `(role_id, resource_id)` y otra en
  `(application_id, role_id, resource_id, permission_id)`. La primera ya
  limita a una fila por rol y recurso; confirmar que esto coincide con la
  semántica funcional antes de modificar cualquiera de las dos reglas.

Las reglas globales pueden ser intencionales. No deben cambiarse hasta
confirmar si el catálogo de módulos y recursos es realmente global o si cada
aplicación debe poder definir sus propios nombres.

### 3.3 Uso y cobertura de índices

**21 de los 61 índices** reportan cero búsquedas desde las estadísticas
disponibles. Entre ellos hay índices redundantes y también índices que pueden
seguir siendo necesarios para unicidad o para cargas no presentes durante la
ventana observada. Un contador `idx_scan = 0` no basta para decidir que un
índice es prescindible.

La captura reporta muchas lecturas secuenciales en tablas pequeñas; por
ejemplo, `applications` muestra 4,524 y `permission_cache` 774. Con las tablas
RBAC de pocos registros estimados, una lectura secuencial puede ser la opción
más eficiente. Para evaluar cobertura hay que asociar cada consulta real con
el orden de columnas del índice y revisar `EXPLAIN` con datos y carga
representativos.

El tamaño total de la base es reducido y varias tablas tienen tamaños
estimados de unos pocos KB, mientras sus índices ocupan varias veces ese
tamaño. Esto justifica revisar redundancias, pero no demuestra un problema
operativo actual.

## 4. Inconsistencias y riesgos estructurales

| Hallazgo | Riesgo | Nivel | Evaluación |
|---|---|---:|---|
| Pares de índices/constraints con claves equivalentes en seis tablas. | Trabajo adicional de escritura y mantenimiento; posibles inconsistencias futuras entre migraciones y el esquema desplegado. | Medio | Confirmado en el inventario; el impacto de rendimiento es bajo en el volumen observado. |
| Unicidad global de `modules.internal_name` y `resources.internal_name`, además de unicidad por aplicación. | Impide nombres repetidos entre aplicaciones y puede limitar la expansión multiaplicación. | Medio | Confirmado estructuralmente; requiere validación de la regla de negocio. |
| Unicidad simultánea de `role_permissions(role_id, resource_id)` y de la clave de cuatro columnas. | La primera regla solo permite una fila por rol/recurso; puede restringir asignaciones si el diseño espera más de un permiso por recurso. | Medio | Confirmado; no se determina si es error o política intencional. |
| `permission_cache` solo tiene una FK reportada, hacia `applications`; no se reportan FKs para usuario, rol, recurso o permiso. | Una eliminación o cambio de entidades podría dejar referencias huérfanas en la caché. | Medio | No había huérfanos en la captura; evaluar si la caché se invalida/reconstruye de manera que haga innecesarias esas FKs. |
| `permission_cache` permite NULL en `application_id`, `permission_id`, `active` y `calculated_at`. | El esquema admite filas incompletas aunque el flujo actual aparentemente siempre las genera completas. | Medio | Discrepancia de contrato; las 19 filas examinadas no tenían NULL en esos campos. |
| El inventario no reporta constraints `CHECK`. | Reglas de dominio podrían depender únicamente de validación de aplicación. | Bajo | No implica defecto por sí mismo; verificar las reglas requeridas antes de agregar constraints. |
| 21 índices sin búsquedas registradas. | Índices innecesarios podrían consumir espacio y encarecer escrituras; eliminarlos prematuramente podría degradar consultas no observadas. | Bajo | Evidencia insuficiente para retirar índices; interpretar con la ventana de estadísticas y carga real. |
| La consulta de inventario se ejecutó como `postgres`. | Usar una cuenta privilegiada para diagnóstico rutinario amplía el impacto de errores operativos. | Bajo | Recomendación operativa: utilizar una cuenta de lectura con privilegios mínimos. |

## 5. Riesgos y calidad de datos

### 5.1 Resultados positivos

- `security.permission_cache` contiene **19 filas** en el resultado consultado.
- No se encontraron NULL en `application_id`, `permission_id`, `active` ni
  `calculated_at` de esas filas.
- No se encontraron referencias sin resolver a usuario, rol, recurso, permiso
  o aplicación en la verificación de la caché.
- No se encontraron NULL en `role_modules.application_id`,
  `resources.application_id` ni `menu_items.active`.
- Las 24 claves foráneas reportadas están validadas.

Estos resultados se limitan a las columnas y verificaciones incluidas en las
consultas; no certifican la calidad de todos los datos de la base.

### 5.2 Hallazgos a validar

- Se encontraron **3 filas con `menu_items.module_id` nulo**. El esquema
  permite este valor. Puede ser válido para ciertos elementos de navegación,
  pero debe confirmarse que el armado de árboles y la autorización contemplen
  esos casos.
- `security.permission_cache_backup_20261122` existe y ocupa 8 KB; la
  estadística de tabla estima 14 filas. Debe confirmarse su propósito,
  responsable y política de retención para evitar que se confunda con la
  caché canónica.
- No se encontró una relación llamada `permission_log` en los objetos
  reportados. Debe aclararse si el requerimiento se refiere a
  `security.audit_log`, a otra base/ambiente o a un objeto pendiente.
- Las estadísticas reportan estimaciones de tuplas muertas superiores a las
  vivas en varias tablas pequeñas, incluidas `permission_cache` y algunas
  relaciones RBAC. Las cifras son estimadas y pequeñas en valor absoluto; por
  sí solas no prueban bloat ni corrupción. Conviene refrescar estadísticas y
  revisar el comportamiento de autovacuum en un ambiente representativo.

## 6. Actividad observada y rendimiento

El resultado de `pg_stat_statements` presenta estos ejemplos de actividad:

| Consulta o actividad | Llamadas | Tiempo acumulado | Promedio |
|---|---:|---:|---:|
| Inserción en `security.permission_cache` (una forma normalizada) | 30 | 205.82 ms | 6.861 ms |
| Lectura de `user_roles` (una forma de consulta) | 593 | 126.16 ms | 0.213 ms |
| Lectura de `user_roles` (otra forma) | 556 | 97.15 ms | 0.175 ms |
| Lectura de `security.permission_cache` | 151 | 42.98 ms | 0.285 ms |
| `SELECT DISTINCT permission_id` desde `security.permission_cache` | 226 | 20.11 ms | 0.089 ms |

Son promedios agregados del servidor, no latencias percibidas por el cliente.
Los conteos de `user_roles` y las lecturas repetidas de caché son candidatos a
revisar para batching o reducción de consultas en la FASE 0.5.1, pero sus
promedios observados son bajos y no demuestran un cuello de botella. La
inserción de caché observada reporta 60 filas para 30 llamadas en esa forma de
consulta, por lo que tampoco prueba por sí sola una inserción fila por fila.

La salida contiene DDL, consultas `EXPLAIN` y operaciones administrativas
además de consultas de aplicación. Antes de comparar rendimiento debe
confirmarse la ventana propia de `pg_stat_statements`, capturarse una línea
base bajo carga representativa y medir percentiles, número de consultas y
tiempo de reconstrucción de caché.

## 7. Acciones recomendadas

1. **Confirmar el modelo de unicidad.** Acordar si módulos y recursos pueden
   repetir `internal_name` entre aplicaciones y si cada relación
   rol/recurso admite un solo permiso. Registrar la decisión antes de tocar
   constraints.
2. **Resolver redundancias de forma controlada.** Comparar constraints,
   índices, dependencias, migraciones y consultas; proponer una migración
   reversible y validar el resultado en staging. No basarse únicamente en
   `idx_scan = 0`.
3. **Alinear la caché con el contrato.** Decidir si se deben imponer `NOT
   NULL` y FKs adicionales en `permission_cache`. La caché actual no presenta
   nulos ni huérfanos, pero una migración debe considerar invalidación,
   reconstrucción y orden de eliminación de usuarios/roles/recursos.
4. **Resolver `menu_items.module_id` nulo.** Identificar las tres filas,
   determinar si son excepciones válidas y comprobar su visibilidad y acceso
   en `menu-tree` y `system-tree`.
5. **Aclarar `permission_log` y el respaldo.** Confirmar si el log solicitado
   corresponde a `security.audit_log`; documentar el ciclo de vida de
   `permission_cache_backup_20261122` y su uso autorizado.
6. **Establecer una línea base.** Ejecutar estadísticas y pruebas en un
   ambiente representativo, refrescar `ANALYZE`, registrar el periodo de
   `pg_stat_statements` y obtener planes para consultas reales. Ejecutar
   `EXPLAIN ANALYZE` solo en un ambiente o ventana controlada, ya que ejecuta
   la consulta.
7. **Completar la FASE 0.5.** Validar la regeneración parcial de permisos y
   sus invalidaciones; materializar e invalidar correctamente los árboles
   `access-tree`, `menu-tree` y `system-tree`; y medir antes/después con
   criterios de aceptación reproducibles.
8. **Reducir privilegios de diagnóstico.** Usar una cuenta de solo lectura
   para inventarios rutinarios y reservar el rol `postgres` para tareas que
   realmente requieran privilegios elevados.

## 8. Conclusión

La captura no muestra constraints inválidas, nulos ni referencias huérfanas
en los aspectos consultados de `permission_cache`; tampoco evidencia una
degradación de rendimiento. Sí confirma redundancias de índices/constraints,
reglas de unicidad cuyo alcance debe validarse para el modelo multiaplicación,
y elementos de menú sin módulo asociado.

No se identificó un riesgo inmediato de integridad en los datos de caché
examinados; los riesgos estructurales se consideran **moderados para
mantenimiento y crecimiento**. Esta conclusión no equivale a una certificación
de producción: la base observada es pequeña y faltan datos de carga, planes y
objetivos de latencia. No se recomienda eliminar índices ni endurecer
constraints hasta completar las validaciones indicadas. La FASE 0.5 permanece
en avance parcial y debe cerrarse con cambios medidos y pruebas sobre datos
representativos.
