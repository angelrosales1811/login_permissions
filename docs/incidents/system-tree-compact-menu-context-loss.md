# Incidencia: pérdida de contexto semántico en exportación compacta del System Tree

## Estado

Corregida. La auditoría y la propuesta se documentaron antes de modificar el
código de producción; después, las cuatro suites focalizadas (39 pruebas), la
compilación y el lint de los archivos afectados pasaron.

## Descripción

El endpoint
`GET /users/:id/system-tree/export/txt/:mode` ofrece los modos `extendido`,
`simplificado` y `compacto`. El modo compacto conserva las ramas ASCII y los
nombres de los nodos, pero elimina el tipo de cada entidad. En particular, los
nombres de menús e items de navegación aparecen como texto sin indicar si son
`MENU` o `MENU_ITEM`.

No se detectó una eliminación de nodos por el renderer compacto: el mapper crea
los nodos de menú y sus items y el renderer recorre sus hijos. El defecto es la
pérdida de identidad semántica en el texto, que hace ambiguo el árbol para las
personas que lo leen.

## Evidencia y salidas actuales

El contrato `SystemTreeExportNode` conserva `entityType`, `id`,
`internalName`, `externalName` y `children`. `TreeNodeMapper` crea nodos
`APPLICATION`, `ROLE`, `MODULE`, `RESOURCE`, `PERMISSION`, `MENU` y
`MENU_ITEM`. Los tres builders usan el mismo `AsciiTreeRendererService`.

La diferencia está en `buildNodeLabel`:

- `extendido`: tipo y metadatos de cada nodo.
- `simplificado`: `[ENTITY_TYPE] externalName`, salvo que la raíz `USER` se
  muestra solo con el nombre de la persona.
- `compacto`: solo `externalName`, incluida la raíz `USER`.

La prueba unitaria actual de compacto exige explícitamente que no aparezca
`[APPLICATION]` ni ningún tipo de entidad. Esa expectativa confirma el
comportamiento actual, pero no verifica la trazabilidad semántica solicitada.

Ejemplo compacto actual:

```text
Carlos Eduardo Ramirez Torres
└── Portafolio Escolar
    ├── Suscriptor
    ├── Proyectos
    │   └── Proyectos
    │       └── Acceso Invitado
    └── Portafolio
        ├── Inicio
        ├── Sobre Mi
        └── Proyectos
```

La rama mantiene conectores y orden, pero `Suscriptor`, `Proyectos` y
`Portafolio` no identifican por sí mismos su tipo. `Inicio` puede ser un módulo
o un item de menú; `Proyectos` puede ser módulo, recurso o item. El formato
extendido y el simplificado sí hacen explícitos los tipos no raíz.

## Comparativa de modos

| Propiedad | Extendido | Simplificado | Compacto actual |
|---|---|---|---|
| Conectores y jerarquía | Sí | Sí | Sí |
| Tipos de entidades no raíz | Sí | Sí | No |
| Tipo visible de USER | Sí | No | No |
| IDs e internal names | Sí | No | No |
| Nombres externos | Sí | Sí | Sí |
| Menús y menu items representados por el mapper | Sí | Sí | Sí, sin tipo |

## Impacto

- **Auditorías RBAC:** dificulta atribuir un permiso o etiqueta a la entidad
  correcta, reduciendo trazabilidad del árbol exportado.
- **Troubleshooting y soporte:** obliga a comparar con el JSON o el formato
  extendido para saber si un nombre corresponde a un módulo, recurso, menú o
  item.
- **Exportación documental:** las copias del modo compacto no son
  autoexplicativas ni adecuadas como evidencia aislada.
- **Administración:** etiquetas iguales o parecidas de navegación y catálogo
  pueden interpretarse como duplicados o como una relación incorrecta.
- **Autorización:** la incidencia es de presentación y auditoría; no modifica
  las decisiones de autorización ni las relaciones almacenadas.

## Severidad y riesgo

**Severidad: media. Riesgo funcional: moderado.** No hay evidencia de pérdida
de datos ni de bypass de autorización. El riesgo es que usuarios interpreten o
documenten incorrectamente permisos y navegación a partir de un artefacto
ambiguo.

## Causa raíz

La eliminación de tipos fue una decisión deliberada de presentación para
reducir la longitud de las líneas del modo compacto. Esa decisión contradice el
requisito de que el artefacto sea trazable y conserve la semántica del árbol.
No se debe alterar el modelo de árbol ni agregar consultas; basta con cambiar
la política de etiquetas del renderer.

Hallazgo arquitectónico relacionado: `MenuResponseDto` no incluye
`applicationId`, y `UsersService.buildAccessTree` coloca todos los menús de la
respuesta de navegación bajo cada aplicación. Cuando un usuario tiene más de
una aplicación con menús, el árbol puede duplicar o atribuirlos a una
aplicación incorrecta. Esto no es una pérdida del renderer compacto, pero sí
afecta la fidelidad del árbol reutilizado por los tres modos.

## Recomendación y estrategia de corrección

Elegir **Opción A: conservar tipos con etiquetas cortas**. El modo compacto
debe usar prefijos deterministas: `USER`, `APP`, `ROLE`, `MOD`, `RES`, `PERM`,
`MENU` e `ITEM` (`APP=APPLICATION`, `MOD=MODULE`, `RES=RESOURCE`,
`PERM=PERMISSION`, `ITEM=MENU_ITEM`). Así, cada nodo se identifica sin
reconstruir su tipo a partir de su posición o del nombre.

Como corrección estructural ligada al árbol de navegación, propagar
`applicationId` desde las entidades `Menu` ya cargadas por
`NavigationService` y agrupar los menús en un `Map` en una pasada antes de
asignarlos a cada aplicación. Este cambio es aditivo en el DTO, no agrega
consultas, conserva O(n) y evita duplicar navegación entre aplicaciones. Los
snapshots antiguos se rechazan por validación de forma y se reconstruyen para
incluir el nuevo dato.

La refactorización debe reutilizar `TreeNodeMapper`, el árbol ya creado y el
renderer recursivo. No cambia la ruta, el modo, el tipo MIME ni los nombres
externos; sí cambia deliberadamente las líneas del compacto al hacer visibles
los tipos. Consumidores que comparen líneas completas deben actualizarse; los
consumidores que busquen los nombres originales siguen encontrándolos.

## Estrategia de pruebas

1. Verificar los ocho tipos en la salida compacta, incluida la raíz `USER`.
2. Comparar que el compacto conserve todos los nombres y relaciones del
   simplificado, sin IDs ni nombres internos.
3. Cubrir una aplicación con rol, menú e item; múltiples módulos, menús y roles;
   permisos compartidos por más de un recurso; y el árbol completo de
   Portafolio Escolar.
4. Probar por HTTP que el endpoint compacto mantiene status, encabezados,
   nombre de archivo y una sola obtención del árbol.
5. Probar que cada menú queda bajo su aplicación y que el snapshot anterior,
   sin `applicationId` en menús, fuerza una reconstrucción.
6. Confirmar que no se agregan consultas, repositorios ni recorridos
   cuadráticos al exporter: recorrido del documento O(n).
