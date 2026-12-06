# Exportación TXT del árbol del sistema

## 1. Objetivo y problema corregido

Exportar el árbol existente de un usuario en modos extendido, simplificado y
compacto, conservando las relaciones padre-hijo de `getSystemTree(userId)`.

Los tres modos comparten el mismo renderer recursivo y conservan la jerarquía.
La incidencia corregida era que el modo compacto mostraba solo los nombres,
ocultando los tipos de entidades y haciendo ambiguas las ramas de navegación.
El compacto ahora conserva etiquetas breves de tipo y los nombres originales.

La exportación no agrega consultas ni repositorios. El DTO de menú incluye ahora
`applicationId`, obtenido del menú ya cargado, y `getSystemTree()` agrupa cada
menú bajo su aplicación propietaria en vez de copiar todos los menús bajo cada
aplicación. Los snapshots previos sin ese campo se reconstruyen al no superar la
validación del payload.

## 2. Arquitectura y flujo

```text
GET /users/:id/system-tree/export/txt/:mode
  -> UsersController
  -> UsersService.getSystemTree(id)            [fuente de datos existente]
  -> TreeNodeMapper.map(tree)                  [normalización y conteos]
  -> SystemTreeTxtExporterService              [selección de modo]
  -> Extended/Simplified/CompactTreeBuilder    [encabezado/formato]
  -> AsciiTreeRendererService.render(root, mode)
  -> Buffer UTF-8 -> StreamableFile
```

`AsciiTreeRendererService` es el único motor de navegación del árbol. Todos los
builders lo usan, y no mantienen recorridos propios. Los nodos mantienen sus
hijos directos: aplicaciones contienen roles, módulos y menús; módulos contienen
recursos; recursos contienen permisos; menús contienen menu items.

El endpoint valida el UUID y el modo, conserva los guards y permisos IAM
existentes, llama una sola vez a `getSystemTree()` y devuelve
`Content-Type: text/plain` junto con
`Content-Disposition: attachment; filename=system-tree-{mode}.txt`. Un usuario
inexistente conserva el `404`; un árbol sin aplicaciones y un modo inválido
responden `400`.

## 3. Componentes y modelo homogéneo

| Clase o tipo                   | Responsabilidad                                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `TreeNodeMapper`               | Adaptar el árbol existente a nodos internos y calcular los conteos durante la normalización. |
| `AsciiTreeRendererService`     | Recorrer los nodos una sola vez y asignar conectores según `isLast`.                         |
| `SystemTreeTxtExporterService` | Seleccionar el builder y producir el `Buffer`; no consulta datos.                            |
| `ExtendedTreeBuilder`          | Agregar encabezado/contadores y delegar el diagrama al renderer.                             |
| `SimplifiedTreeBuilder`        | Delegar el modo simplificado al mismo renderer.                                              |
| `CompactTreeBuilder`           | Delegar el modo compacto al mismo renderer.                                                  |
| `SystemTreeExporter`           | Contrato base para futuros exportadores que produzcan `Buffer`.                              |

El DTO interno es agnóstico del origen y permite añadir otros tipos de entidad:

```ts
interface SystemTreeExportNode {
  id: string;
  internalName: string;
  externalName: string;
  entityType: string;
  children: SystemTreeExportNode[];
}
```

Los nombres de aplicación se mapean desde `code` y `name`; menús y menu items
usan `name` como nombre externo. Los datos faltantes se representan como `-` en
el modo extendido.

## 4. Algoritmo y diferencias de modo

El renderer emite la etiqueta del nodo y recorre una sola lista ordenada de
metadatos y nodos hijos. Para cada hijo:

- `├──` indica que hay nodos hermanos posteriores;
- `└──` marca el último hijo;
- `│   ` conserva visualmente las ramas abiertas de niveles superiores.

El nodo raíz no lleva conector. En los modos simplificado y compacto se presenta
como el nombre completo del usuario; en extendido conserva la etiqueta `USER` y
sus campos. El resto de nodos se etiqueta así:

| Modo         | Etiqueta |
| ------------ | --- |
| Extendido    | Tipo y líneas `ID`, `INTERNAL_NAME`, `EXTERNAL_NAME`, `TYPE`. |
| Simplificado | `[ENTITY_TYPE] external_name`, salvo que `USER` solo muestra el nombre. |
| Compacto     | Prefijo breve de tipo y nombre externo: `USER`, `APP`, `ROLE`, `MOD`, `RES`, `PERM`, `MENU`, `ITEM`. |

En compacto, `APP=APPLICATION`, `MOD=MODULE`, `RES=RESOURCE`,
`PERM=PERMISSION` e `ITEM=MENU_ITEM`. Los prefijos hacen distinguibles todos
los nodos, incluso cuando varios tipos comparten el mismo nombre.

No se separan con líneas en blanco los conectores: mantenerlos contiguos permite
seguir visualmente la rama sin interrupciones.

## 5. Ejemplos TXT

Los siguientes ejemplos son ilustrativos. Las exportaciones incluyen los datos
reales del usuario y los contadores calculados a partir de los nodos presentes.

### `system-tree-extendido.txt`

```text
====================================================
SYSTEM TREE EXPORT
====================================================

Generated At:
2026-12-05T02:34:46.948Z

User:
Carlos Eduardo Ramirez Torres

Email:
carlos.ramirez@example.com

Applications: 1
Roles: 1
Modules: 3
Resources: 3
Permissions: 3
Menus: 1
MenuItems: 3

====================================================

USER
├── ID: afceeaa0-8369-4e04-9358-f2ec755f434e
├── INTERNAL_NAME: carlos.ramirez@example.com
├── EXTERNAL_NAME: Carlos Eduardo Ramirez Torres
├── TYPE: USER
└── APPLICATION
    ├── ID: 4dedef44-9b8f-488d-8c10-f6c296d9025b
    ├── INTERNAL_NAME: app_school_portfolio
    ├── EXTERNAL_NAME: Portafolio Escolar
    ├── TYPE: APPLICATION
    ├── ROLE
    │   ├── ID: b6a5b72f-7d81-4202-9b23-c26c3a2fb884
    │   ├── INTERNAL_NAME: role_portfolio_e_suscriptor
    │   ├── EXTERNAL_NAME: Suscriptor
    │   └── TYPE: ROLE
    ├── MODULE
    │   ├── ID: b3f9504e-ff2e-4c98-a7c5-727bd2497b81
    │   ├── INTERNAL_NAME: module_portfolio_e_projects
    │   ├── EXTERNAL_NAME: Proyectos
    │   ├── TYPE: MODULE
    │   └── RESOURCE
    │       ├── ID: 471a993f-b5b0-4e21-af04-345525265b5a
    │       ├── INTERNAL_NAME: resource_portfolio_e_projects
    │       ├── EXTERNAL_NAME: Proyectos
    │       ├── TYPE: RESOURCE
    │       └── PERMISSION
    │           ├── ID: d93ef4f5-eff6-460d-b3a7-7cbb51131a56
    │           ├── INTERNAL_NAME: portafolio_e_guest_access
    │           ├── EXTERNAL_NAME: Acceso Invitado
    │           └── TYPE: PERMISSION
    ├── MODULE
    │   ├── ID: 74721be7-d760-4fd9-812a-5e8f1a6f351c
    │   ├── INTERNAL_NAME: module_portfolio_e_about_me
    │   ├── EXTERNAL_NAME: Acerca de mí
    │   ├── TYPE: MODULE
    │   └── RESOURCE
    │       ├── ID: ba882131-5c27-41eb-8c7d-3af4faa07221
    │       ├── INTERNAL_NAME: resource_portfolio_e_about_me
    │       ├── EXTERNAL_NAME: Sobre mí
    │       ├── TYPE: RESOURCE
    │       └── PERMISSION
    │           ├── ID: d93ef4f5-eff6-460d-b3a7-7cbb51131a56
    │           ├── INTERNAL_NAME: portafolio_e_guest_access
    │           ├── EXTERNAL_NAME: Acceso Invitado
    │           └── TYPE: PERMISSION
    ├── MODULE
    │   ├── ID: f5015b9e-41d3-4e06-b900-4d1183eb6ba5
    │   ├── INTERNAL_NAME: module_portfolio_e_home
    │   ├── EXTERNAL_NAME: Inicio
    │   ├── TYPE: MODULE
    │   └── RESOURCE
    │       ├── ID: c33a17a9-833b-4b54-b360-8bb18bf1322d
    │       ├── INTERNAL_NAME: resource_portfolio_e_home
    │       ├── EXTERNAL_NAME: Inicio
    │       ├── TYPE: RESOURCE
    │       └── PERMISSION
    │           ├── ID: d93ef4f5-eff6-460d-b3a7-7cbb51131a56
    │           ├── INTERNAL_NAME: portafolio_e_guest_access
    │           ├── EXTERNAL_NAME: Acceso Invitado
    │           └── TYPE: PERMISSION
    └── MENU
        ├── ID: c3311198-afa8-441f-bd86-563c6bfab3e2
        ├── INTERNAL_NAME: -
        ├── EXTERNAL_NAME: Portafolio
        ├── TYPE: MENU
        ├── MENU_ITEM
        │   ├── ID: d889ab5e-f1e5-4c4f-8e72-bf6430a166aa
        │   ├── INTERNAL_NAME: -
        │   ├── EXTERNAL_NAME: Inicio
        │   └── TYPE: MENU_ITEM
        ├── MENU_ITEM
        │   ├── ID: 7c6e5ba5-c82e-49f0-bfa0-9ddfc94a91c8
        │   ├── INTERNAL_NAME: -
        │   ├── EXTERNAL_NAME: Sobre Mi
        │   └── TYPE: MENU_ITEM
        └── MENU_ITEM
            ├── ID: fa93c203-3912-49e9-bddf-65b65f6faf9c
            ├── INTERNAL_NAME: -
            ├── EXTERNAL_NAME: Proyectos
            └── TYPE: MENU_ITEM
```

### `system-tree-simplificado.txt`

```text
Carlos Eduardo Ramirez Torres
└── [APPLICATION] Portafolio Escolar
    ├── [ROLE] Suscriptor
    ├── [MODULE] Proyectos
    │   └── [RESOURCE] Proyectos
    │       └── [PERMISSION] Acceso Invitado
    ├── [MODULE] Acerca de mí
    │   └── [RESOURCE] Sobre mí
    │       └── [PERMISSION] Acceso Invitado
    ├── [MODULE] Inicio
    │   └── [RESOURCE] Inicio
    │       └── [PERMISSION] Acceso Invitado
    └── [MENU] Portafolio
        ├── [MENU_ITEM] Inicio
        ├── [MENU_ITEM] Sobre Mi
        └── [MENU_ITEM] Proyectos
```

### `system-tree-compacto.txt`

```text
USER: Carlos Eduardo Ramirez Torres
└── APP: Portafolio Escolar
    ├── ROLE: Suscriptor
    ├── MOD: Proyectos
    │   └── RES: Proyectos
    │       └── PERM: Acceso Invitado
    ├── MOD: Acerca de mí
    │   └── RES: Sobre mí
    │       └── PERM: Acceso Invitado
    ├── MOD: Inicio
    │   └── RES: Inicio
    │       └── PERM: Acceso Invitado
    └── MENU: Portafolio
        ├── ITEM: Inicio
        ├── ITEM: Sobre Mi
        └── ITEM: Proyectos
```

## 6. Pruebas y validación

Las pruebas unitarias verifican los ocho tipos compactos, relaciones
aplicación/rol, módulo/recurso/permiso y menú/item, menús agrupados por
aplicación, permisos compartidos por recursos, conectores, conteos, modo inválido
y árbol vacío. La integración HTTP verifica descarga, etiquetas y ramas de
navegación, headers, usuario inexistente, modo inválido y una sola obtención del
árbol.

Pruebas dirigidas:

```text
npm test -- --runInBand --runTestsByPath src/modules/users/services/system-tree-txt-exporter.service.spec.ts src/modules/users/system-tree-export.integration.spec.ts
npm test -- --runInBand --runTestsByPath src/modules/users/users.service.spec.ts src/modules/navigation/navigation.service.spec.ts
npm run build
npx eslint <archivos TypeScript modificados>
```

La auditoría y su decisión arquitectónica están documentadas en
[`incidents/system-tree-compact-menu-context-loss.md`](./incidents/system-tree-compact-menu-context-loss.md)
y [`architecture/system-tree-export-architecture.md`](./architecture/system-tree-export-architecture.md).

## 7. Mermaid y FASE 0.7

`TreeNodeMapper` y `SystemTreeExportNode` forman una fuente intermedia reutilizable
por Mermaid, SVG o el futuro `DiagramBuilderService`. Se recomienda mantener el
layout separado del mapeo de datos, definir si nodos repetidos se deduplican o se
representan por aparición y establecer límites de profundidad/tamaño antes de
producir PNG o PDF. El renderer ASCII no es una dependencia de esos formatos: la
jerarquía normalizada es el contrato compartido.
