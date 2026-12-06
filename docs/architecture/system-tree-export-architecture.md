# Análisis arquitectónico: exportación TXT del System Tree

## Alcance e inventario

El endpoint se expone desde `UsersController` como
`GET /users/:id/system-tree/export/txt/:mode`, con `mode` limitado a
`extendido`, `simplificado` y `compacto`. Valida UUID y modo, aplica los guards
existentes, obtiene `UsersService.getSystemTree(id)` una vez y entrega un
`StreamableFile` `text/plain`.

| Componente | Responsabilidad |
|---|---|
| `UsersController.exportSystemTreeTxt` | Contrato HTTP, validación, autorización y descarga |
| `UsersService.getSystemTree` | Reutilizar el árbol de acceso/snapshot existente |
| `NavigationService.getMenuSnapshotByUser` | Obtener menús ya autorizados y sus items |
| `TreeNodeMapper` | Normalizar la respuesta a nodos tipados y contar entidades |
| `SystemTreeExportNode` | Nodo común con tipo, datos y relación `children` |
| `SystemTreeTxtExporterService` | Despachar al builder elegido |
| `ExtendedTreeBuilder` | Encabezado, conteos y diagrama extendido |
| `SimplifiedTreeBuilder` | Delegación del diagrama simplificado |
| `CompactTreeBuilder` | Delegación del diagrama compacto |
| `AsciiTreeRendererService` | Único recorrido recursivo y generación de conectores |
| `system-tree-txt-exporter.service.spec.ts` | Pruebas unitarias de formato y estructura |
| `system-tree-export.integration.spec.ts` | Contrato HTTP de descarga |

No hay un mapper distinto por modo ni consultas de exportación. El exporter
consume el objeto de árbol existente. En consecuencia, identificar un nodo no
debe depender de volver a consultar la base.

## Diferencias de implementación observadas

Los tres métodos `exportExtended`, `exportSimplified` y `exportCompact` llaman
al mismo mapper y al mismo renderer. Cada builder solicita un modo del
renderer; el recorrido conserva orden y aristas en todos los formatos.

La etiqueta es el único comportamiento diferencial relevante:

```text
extendido   -> tipo + ID + INTERNAL_NAME + EXTERNAL_NAME + TYPE
simplificado -> [TIPO] nombre externo (USER solo muestra el nombre)
compacto    -> nombre externo, sin tipo, también para USER
```

Por tanto, el compactador no elimina por sí mismo `MENU` ni `MENU_ITEM`: sus
nodos llegan al renderer como nodos tipados con hijos. La información que se
pierde es la etiqueta `entityType`; una vez emitida solo la cadena del nombre,
no es posible reconstruir el tipo de forma fiable cuando hay nombres repetidos
o iguales entre entidades.

## Modelo y fidelidad de navegación

El mapper construye:

```text
USER
└─ APPLICATION
   ├─ ROLE
   ├─ MODULE
   │  └─ RESOURCE
   │     └─ PERMISSION
   └─ MENU
      └─ MENU_ITEM
```

`TreeNodeMapper` ya conserva las ramas `MENU -> MENU_ITEM`, y el renderer
camina una vez por cada nodo y sus metadatos. El costo de renderizar es O(n)
para `n` nodos. No hay deduplicación de permisos compartidos: la misma entidad
puede aparecer bajo cada recurso que la referencia, lo cual representa las
relaciones de cada rama.

Se encontró además una pérdida de contexto de aplicación antes de llegar al
exporter: el DTO de navegación no lleva `applicationId`, mientras
`UsersService.buildAccessTree` copia la misma lista de menús bajo cada
aplicación. Se propaga el propietario desde el `Menu` ya cargado y se agrupan
los menús en un `Map` en una pasada. Es un ajuste en memoria, mantiene O(n) y
las consultas actuales. La validez de snapshots exige ese campo para
reconstruir snapshots antiguos.

## Evaluación de UX

| Alternativa | Ventajas | Desventajas |
|---|---|---|
| **A. Tipos abreviados** (`APP`, `MOD`, `RES`, `PERM`, `ITEM`) | Determinista, escaneable y corto; conserva el tipo sin inferencia contextual | Requiere que la abreviatura sea conocida; rompe comparaciones exactas con la salida anterior |
| **B. Iconografía textual** | Visualmente reconocible en interfaces que soportan emoji | Alineación y renderizado varían entre terminales, fuentes y exportadores; los iconos pueden ser poco accesibles o ambiguos |
| **C. Etiquetado contextual** | Puede reducir etiquetas cuando no hay ambigüedad local | Requiere análisis de hermanos/contexto; una etiqueta omitida vuelve a depender de convenciones y dificulta auditorías aisladas |

**Decisión: Opción A.** Mantiene legibilidad en texto plano, es estable en
terminales y no necesita heurísticas. Se usan `USER`, `APP`, `ROLE`, `MOD`,
`RES`, `PERM`, `MENU` e `ITEM`, definidos respectivamente como USER,
APPLICATION, ROLE, MODULE, RESOURCE, PERMISSION, MENU y MENU_ITEM.

## Corrección y compatibilidad

La corrección cambia solo las etiquetas compactas y la agrupación de menús en
el árbol compartido:

```text
Antes:
Carlos Eduardo Ramirez Torres
└── Portafolio Escolar
    ├── Suscriptor
    └── Portafolio
        ├── Inicio
        └── Proyectos

Después:
USER: Carlos Eduardo Ramirez Torres
└── APP: Portafolio Escolar
    ├── ROLE: Suscriptor
    └── MENU: Portafolio
        ├── ITEM: Inicio
        └── ITEM: Proyectos
```

La respuesta HTTP conserva ruta, parámetros, MIME, nombre de archivo,
conectores, nombres originales y obtención única del árbol. El contenido TXT
cambia intencionalmente: consumidores que dependan de igualdad exacta de línea
deben ajustarse a los prefijos; el texto del nombre externo sigue incluido.
La salida compacta conserva nombres y jerarquía del modo simplificado, omite
IDs/nombres internos y añade abreviaturas inequívocas. El DTO de menú añade
`applicationId`; al ser una propiedad adicional conserva los campos anteriores.

La propagación de `applicationId` invalida lógicamente snapshots antiguos por
validación del payload y hace que el servicio reconstruya la representación
con la estructura actual. No cambia el esquema de base de datos.

## Criterios de validación

- `USER`, `APPLICATION`, `ROLE`, `MODULE`, `RESOURCE`, `PERMISSION`, `MENU` y
  `MENU_ITEM` deben poder reconocerse en compacto.
- Nombres de menú e item permanecen en el TXT y enlazados con conectores.
- Todos los modos derivan del mismo documento normalizado.
- No se agregan consultas a la base; la agrupación por `applicationId` es una
  pasada en memoria usando el dato ya cargado.
- El renderizado continúa siendo O(n), con un recorrido por nodo.
- La integración HTTP conserva status, cabeceras, permisos y una sola llamada
  al servicio de árbol.

Las suites focalizadas deben cubrir una aplicación con rol/menú/item,
aplicaciones con múltiples módulos, menús y roles, permisos compartidos entre
recursos y el árbol completo de Portafolio Escolar. Las pruebas deben comparar
los nombres del simplificado y compacto y verificar las aristas y tipos en
ambos.
