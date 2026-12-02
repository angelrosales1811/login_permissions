# Plan de respaldo total de base de datos — FASE 0

**Estado:** aprobado para ejecución; intento bloqueado antes de generar los archivos de respaldo.  
**Objetivo:** disponer de dos respaldos lógicos verificables antes de cualquier reinicio, migración o cambio RBAC.  
**Última actualización:** 2026-12-01.

## 1. Alcance y límites

Se generarán dos respaldos de **cada base de datos PostgreSQL objetivo**:

1. Archivo de formato custom, apropiado para `pg_restore` y restauración selectiva.
2. Archivo SQL de texto con sentencias `INSERT`, apropiado para inspección y restauración mediante `psql`.

`pg_dump` respalda una base de datos a la vez e incluye sus objetos y datos accesibles (incluidos large objects con `--blobs`). No respalda por sí solo todos los roles globales, tablespaces, configuración del clúster ni WAL para recuperación a un punto en el tiempo. Si “total” significa todo el clúster autogestionado y no una base del proyecto, se requiere una estrategia adicional para objetos globales y configuración. En Supabase administrado no se deben exportar/restaurar roles internos sin confirmar el procedimiento soportado por el proveedor.

Los dos archivos propuestos son **respaldos lógicos**, no sustituyen un backup físico/PITR administrado por la plataforma. La tabla ya existente `security.permission_cache_backup_20261122` es una copia interna de una tabla y **no** constituye respaldo de la base completa.

## 2. Condiciones de seguridad y aprobación

Antes de ejecutar:

- Confirmar proyecto/ambiente, host, puerto, nombre de cada base objetivo y propietario aprobador. No asumir que `DATABASE_NAME` es `postgres` ni que el host es el mismo en desarrollo y producción.
- Confirmar versión del servidor y usar un `pg_dump` de la misma versión principal o una versión cliente compatible más nueva; registrar `pg_dump --version`.
- Usar conexión TLS (`sslmode=require` como mínimo, o el modo requerido por la política del proyecto) y una cuenta autorizada con acceso suficiente para incluir esquemas, datos, secuencias, funciones, políticas y large objects.
- No escribir contraseñas en comandos, scripts, archivos del repositorio ni logs. Introducirla en el prompt de `pg_dump` (`--password`) o usar un mecanismo de credenciales protegido y aprobado.
- Guardar los archivos fuera del repositorio y de carpetas sincronizadas públicamente. Restringir ACLs al operador/grupo autorizado y cifrar el almacenamiento y la transferencia. Los respaldos pueden contener PII, datos de autenticación y configuración sensible.
- Verificar espacio disponible para ambos archivos; el SQL con `--inserts` puede ocupar mucho más espacio y tardar más que el archivo custom.
- Acordar una ventana de mantenimiento. Pausar escrituras de negocio, trabajos, despliegues y cambios DDL durante **ambas** capturas, o documentar que los archivos corresponden a instantes distintos. Cada invocación de `pg_dump` es consistente internamente, pero dos invocaciones consecutivas no garantizan por sí solas el mismo snapshot.
- No ejecutar ninguna operación destructiva de FASE 0 hasta validar integridad y restauración de ambos respaldos.

## 3. Ubicación y nombres

Crear un directorio nuevo, privado y con marca temporal para evitar sobrescribir un respaldo previo. Ejemplo en Windows:

```powershell
$backupDir = 'D:\secure-backups\login_permissions\FASE-0\2026-12-01_1526'
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

$customFile = Join-Path $backupDir 'backup_rbac_reset_0.backup'
$sqlFile = Join-Path $backupDir 'backup_rbac_reset_0.sql'
```

La ruta es ilustrativa: el operador debe sustituirla por un destino aprobado con cifrado y espacio suficiente. No guardar los archivos dentro del workspace.

## 4. Preflight

1. Confirmar que `pg_dump.exe`, `pg_restore.exe` y `psql.exe` están disponibles y pertenecen a la versión cliente aprobada:

   ```powershell
   pg_dump --version
   pg_restore --version
   psql --version
   ```

2. Configurar TLS en la sesión actual de PowerShell (ajustar al modo y certificado indicados por el proveedor):

   ```powershell
   $env:PGSSLMODE = 'require'
   ```

3. Confirmar conectividad y versión del servidor con una consulta de lectura:

   ```powershell
   psql --host=HOST --port=5432 --username=USUARIO --password `
     --dbname=DATABASE_NAME `
     --command='SELECT current_database(), current_user, version();'
   ```

   `pg_dump` heredará `PGSSLMODE` durante la misma sesión de PowerShell. El operador debe seguir la configuración TLS indicada por el proveedor; usar validación de certificado cuando esté disponible. No colocar la contraseña en el comando.

4. Confirmar que los nombres de archivos no existen. Si alguno existe, no sobrescribirlo: crear otro directorio de ejecución.
5. Registrar en una bitácora protegida: aprobador, operador, ambiente, host no sensible o identificador de proyecto, base, versión cliente/servidor, inicio previsto y ruta segura. No registrar contraseñas, JWTs ni cadenas de conexión con secretos.

## 5. Captura de respaldos

Los comandos siguientes son ejemplos para PowerShell. Sustituir `HOST`, `USUARIO` y `DATABASE_NAME` por valores aprobados. `--password` solicita la contraseña de forma interactiva.

### 5.1 Archivo custom

```powershell
& pg_dump `
  --host=HOST `
  --port=5432 `
  --username=USUARIO `
  --password `
  --dbname=DATABASE_NAME `
  --format=custom `
  --blobs `
  --verbose `
  --file="$customFile"

if ($LASTEXITCODE -ne 0) {
  throw "pg_dump custom falló con código $LASTEXITCODE"
}
```

### 5.2 SQL con `INSERT`

Ejecutar después del primer respaldo, manteniendo la ventana de escrituras/DDL pausada:

```powershell
& pg_dump `
  --host=HOST `
  --port=5432 `
  --username=USUARIO `
  --password `
  --dbname=DATABASE_NAME `
  --blobs `
  --inserts `
  --verbose `
  --file="$sqlFile"

if ($LASTEXITCODE -ne 0) {
  throw "pg_dump SQL falló con código $LASTEXITCODE"
}
```

No añadir `--clean` ni ejecutar estos comandos contra una base destino. El respaldo SQL contiene DDL y datos; debe restaurarse únicamente en una base vacía y aislada para la prueba.

## 6. Verificación e inventario de evidencia

No considerar exitoso el respaldo solo porque se haya creado un archivo.

1. Confirmar existencia y tamaño razonable de ambos archivos:

   ```powershell
   Get-Item $customFile, $sqlFile |
     Select-Object Name, Length, LastWriteTimeUtc
   ```

2. Comprobar que PostgreSQL puede leer el índice del archivo custom:

   ```powershell
   & pg_restore --list "$customFile"
   if ($LASTEXITCODE -ne 0) {
     throw "pg_restore no pudo listar el archivo custom"
   }
   ```

3. Calcular hashes SHA-256 y guardarlos en la bitácora del respaldo:

   ```powershell
   Get-FileHash $customFile, $sqlFile -Algorithm SHA256 |
     Select-Object Path, Algorithm, Hash
   ```

4. Revisar los códigos de salida, inicio/fin, tamaños, hashes y mensajes de error de ambas ejecuciones. Un archivo vacío, incompleto o con código distinto de cero invalida ese respaldo.
5. Asegurar que la bitácora y hashes queden almacenados junto a los respaldos bajo los mismos controles de acceso, pero separados de cualquier secreto.

La lista del archivo custom valida que el formato se pueda leer; no prueba que todas las tablas y datos se restauren correctamente. La verificación concluyente es una restauración de prueba.

## 7. Prueba de restauración aislada — gate obligatorio

Realizar la prueba en una instancia/base temporal vacía, compatible con la versión de PostgreSQL, nunca sobre producción ni sobre la base fuente. La restauración necesita permisos y extensiones disponibles en el destino. Registrar el destino temporal sin credenciales.

Si la restauración se ejecuta en otra sesión de PowerShell, volver a configurar `PGSSLMODE` con el modo TLS aprobado para el destino antes de conectar.

### 7.1 Restaurar archivo custom

```powershell
& pg_restore `
  --host=RESTORE_HOST `
  --port=5432 `
  --username=RESTORE_USER `
  --password `
  --dbname=RESTORE_DATABASE `
  --exit-on-error `
  --verbose `
  "$customFile"

if ($LASTEXITCODE -ne 0) {
  throw "La restauración custom de prueba falló"
}
```

Si el destino no contiene los roles/propietarios originales, acordar la estrategia de ownership para la prueba (por ejemplo, `--no-owner`) y documentar esa diferencia. No modificar el archivo fuente para ocultar errores de restauración.

### 7.2 Restaurar SQL con `psql`

Usar una segunda base temporal vacía:

```powershell
& psql `
  --host=RESTORE_HOST `
  --port=5432 `
  --username=RESTORE_USER `
  --password `
  --dbname=RESTORE_DATABASE_SQL `
  --set=ON_ERROR_STOP=on `
  --file="$sqlFile"

if ($LASTEXITCODE -ne 0) {
  throw "La restauración SQL de prueba falló"
}
```

### 7.3 Criterios de aceptación

Para cada restauración:

- El proceso termina con código cero y sin errores SQL.
- Existen los esquemas, tablas, secuencias, vistas, funciones, triggers, constraints y políticas esperados.
- Se comparan conteos de filas de tablas críticas con la fuente, permitiendo solo diferencias explicadas por una ventana de escrituras documentada.
- Se validan large objects si la base los utiliza.
- La aplicación puede conectarse al destino temporal y completar una verificación de lectura segura.
- La discrepancia entre roles/objetos administrados del proveedor y el destino temporal queda documentada; no se intenta recrear objetos reservados sin aprobación.

La aprobación final debe quedar registrada por el responsable de la base. Si cualquiera de los formatos no restaura, FASE 0 no está lista para operaciones destructivas: investigar causa, repetir el backup y la restauración, y preservar el archivo fallido para diagnóstico según la política de retención.

## 8. Roles y objetos globales

Si la infraestructura es PostgreSQL autogestionada y el objetivo incluye roles globales/tablespaces, el DBA debe definir y probar un respaldo adicional de objetos globales, por ejemplo `pg_dumpall --globals-only`, en un archivo separado y protegido. Ese respaldo puede contener hashes de contraseñas y otros datos sensibles.

Para Supabase administrado, no ejecutar `pg_dumpall` a ciegas: los roles y objetos internos pueden ser administrados por la plataforma y no ser restaurables por el cliente. Confirmar la alternativa soportada y complementar con la capacidad de backup/PITR del proveedor si el requerimiento es recuperación de instancia o punto en el tiempo.

## 9. Retención, custodia y limpieza

- Mantener ambos archivos originales y sus hashes hasta completar la operación que motivó FASE 0, la restauración de prueba y la aprobación del responsable.
- Definir retención conforme a la política de datos del proyecto; no borrar por antigüedad sin autorización.
- Cifrar los respaldos en reposo y durante transferencia; limitar accesos y registrar descargas/restauraciones.
- Al vencer la retención, eliminar únicamente las copias aprobadas mediante el procedimiento seguro de la organización y conservar el registro de destrucción, no las credenciales.
- No subir respaldos a GitHub, al workspace, a tickets, ni a servicios personales.

## 10. Checklist de ejecución

- [ ] Proyecto/ambiente, base(s), host y aprobador confirmados.
- [ ] Ventana autorizada; escrituras y DDL pausados o diferencias entre snapshots aceptadas.
- [ ] Versión de cliente compatible y conexión TLS verificada.
- [ ] Destino cifrado, ACLs y espacio libre verificados.
- [ ] `backup_rbac_reset_0.backup` generado con código de salida cero.
- [ ] `backup_rbac_reset_0.sql` generado con código de salida cero.
- [ ] Tamaños, fechas y hashes SHA-256 registrados.
- [ ] `pg_restore --list` del formato custom termina correctamente.
- [ ] Restauración custom probada en base aislada.
- [ ] Restauración SQL probada en base aislada.
- [ ] Conteos/objetos críticos comparados y discrepancias justificadas.
- [ ] Evidencia y aprobación archivadas fuera del repositorio.
- [ ] Solo después de aprobar los puntos anteriores, autorizar la siguiente operación de FASE 0.

## 11. Criterio de cierre de FASE 0.1

**FASE 0.1 se cierra únicamente cuando** existen ambos formatos para cada base objetivo, sus hashes y bitácora están preservados, la lista custom se verifica y los dos formatos se restauran satisfactoriamente en destinos aislados. La ejecución de `pg_dump` por sí sola no constituye cierre.

## 12. Registro del intento de ejecución

**Fecha:** 2026-12-01.  
**Resultado:** preflight parcial; FASE 0.1 no cerrada. No se generó ningún respaldo.

- El usuario confirmó el uso de la conexión del `.env` actual y que corresponde a una base remota de desarrollo. No se copiaron ni imprimieron host, nombre de base, usuario o contraseña.
- La validación TLS inicial con verificación de certificado falló con `SELF_SIGNED_CERT_IN_CHAIN`. Tras autorización explícita, se hizo una consulta de solo lectura con TLS cifrado y sin validar el certificado del servidor. Se obtuvo versión PostgreSQL `17.11` y tamaño lógico de base `14,161,587` bytes. La identidad del servidor no quedó verificada por certificado.
- No había `pg_dump`, `pg_restore` ni `psql` en PATH ni en los directorios estándar consultados.
- Winget descargó el instalador oficial PostgreSQL `17.12-2` y verificó su hash. Su ejecución requirió elevación de Windows y no se realizó desde esta sesión. Aunque después se informó que las herramientas estaban instaladas, una nueva comprobación no encontró el paquete en Winget, los ejecutables en PATH ni en las rutas consultadas.
- La ruta compartida posteriormente apuntaba al directorio padre de proyectos, no a `pg_dump.exe`; tampoco se encontró el ejecutable en ubicaciones directas de ese directorio.
- La carpeta de backup no se creó y no se invocó `pg_dump`. No hubo escrituras ni cambios en la base de datos. El instalador descargado permanece en la carpeta temporal del usuario.

**Bloqueo y reanudación:** indicar la ruta real de `pg_dump.exe` (junto a `pg_restore.exe` y `psql.exe`) o completar manualmente la instalación de **Command Line Tools** y volver a verificar. Después se podrá ejecutar el respaldo en el destino aprobado fuera del repositorio y continuar con hashes y restauraciones aisladas. Hasta completar ambos formatos y sus pruebas de restauración, no autorizar operaciones destructivas de FASE 0.
