# SOLARIS BI · correcciones del paso 3

| Corrección | Comprobación |
|---|---|
| 1 · Original y última edición | La primera cuenta consta como autora y la segunda como última editora. Ambas reciben 403 al intentar aprobar. Una tercera cuenta con permiso puede decidir. |
| 2 · Probar | La prueba de CSV usa la configuración ya guardada. Se admiten los aprobados y los pendientes del autor original. Un origen ajeno pendiente, rechazado o retirado queda fuera de Probar. |
| 3 · Auditoría | El evento conserva el identificador, la revisión decidida y el motivo de rechazo. |
| 4 · Borrador | Estado define si el origen es borrador. La interfaz sigue obteniendo EsBorrador como dato derivado del estado. Una prueba migra un borrador antiguo y conserva una versión anterior en uso. |
| 5 · Edición | La API rechaza las ediciones sin revisión y devuelve 409 si la revisión quedó desactualizada. |
| 6 · Capas | Aplicación registra propuestas y selecciona las versiones vigentes. Persistencia serializa el objeto tipado con el formato ya guardado. |
| 7 · Arquitectura | Web admite Infraestructura en Program.cs y en 98 accesos heredados a través de seis archivos. Un acceso adicional hace fallar la prueba. |

## Cómo verificar el recorrido

1. En Conexiones guarda un CSV de prueba. Abre la conexión y pulsa **Probar versión guardada**. Desde otro editor, la propuesta pendiente queda fuera de la prueba.
2. Con otra cuenta administradora, edita la propuesta. Intentar aprobar con el autor o con quien acaba de editar debe dar 403. Una cuenta aprobadora distinta puede aprobar. Abre Obtener datos y verifica que aparezca el CSV.
3. Edita otra vez y rechaza con un motivo desde una cuenta independiente. La última versión aprobada queda disponible en el catálogo. Probar la ficha rechazada se bloquea.
4. Para comprobar la edición concurrente, abre la misma conexión en dos sesiones. Guarda en la primera. Al guardar en la segunda debe aparecer el error de conflicto.

La decisión sobre el modo local sin inicio de sesión y el permiso para editar SQL de orígenes del equipo queda pendiente. La edición del SQL de estos orígenes está deshabilitada durante la revisión del permiso.

## Resultados y archivos

Pasaron 238 pruebas funcionales, 4 de arquitectura y 90 de interfaz. También pasó la compilación de la interfaz. La migración se probó con datos ficticios en SQLite desde la versión anterior.

El inventario parte de la entrega anterior. El código nuevo aparece completo en el diff. La migración nueva y la instantánea de EF tienen un diff propio.

[Diff de las correcciones](correcciones-paso-3.patch) · [Diff de la migración nueva](migracion-revision-origenes.patch)

| Archivo | Estado | Líneas |
|---|---|---:|
| [docs/arquitectura.md](../docs/arquitectura.md) | Modificado | 39 |
| [docs/conectores.md](../docs/conectores.md) | Modificado | 131 |
| [pruebas/SolarisBi.Pruebas/ApiPruebas.cs](../pruebas/SolarisBi.Pruebas/ApiPruebas.cs) | Modificado | 474 |
| [pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs](../pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs) | Modificado | 323 |
| [pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs](../pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs) | Nuevo | 44 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/CapasPruebas.cs](../pruebas/SolarisBi.Pruebas.Arquitectura/CapasPruebas.cs) | Modificado | 110 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt) | Nuevo | 99 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/SolarisBi.Pruebas.Arquitectura.csproj](../pruebas/SolarisBi.Pruebas.Arquitectura/SolarisBi.Pruebas.Arquitectura.csproj) | Modificado | 18 |
| [src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs](../src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs) | Modificado | 62 |
| [src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs](../src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs) | Nuevo | 33 |
| [src/SolarisBi.Aplicacion/Conectores/VigenciaOrigenes.cs](../src/SolarisBi.Aplicacion/Conectores/VigenciaOrigenes.cs) | Nuevo | 29 |
| [src/SolarisBi.Dominio/AprobacionOrigen.cs](../src/SolarisBi.Dominio/AprobacionOrigen.cs) | Modificado | 44 |
| [src/SolarisBi.Dominio/Entidades.cs](../src/SolarisBi.Dominio/Entidades.cs) | Modificado | 137 |
| [src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs](../src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs) | Modificado | 370 |
| [src/SolarisBi.Infraestructura/Motor/ServicioModelos.cs](../src/SolarisBi.Infraestructura/Motor/ServicioModelos.cs) | Modificado | 228 |
| [src/SolarisBi.Infraestructura/Persistencia/BiContexto.cs](../src/SolarisBi.Infraestructura/Persistencia/BiContexto.cs) | Modificado | 42 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127123000_RevisionOrigenes.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127123000_RevisionOrigenes.cs) | Nuevo | 26 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127123000_RevisionOrigenes.Designer.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127123000_RevisionOrigenes.Designer.cs) | Nuevo | 398 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs) | Modificado | 395 |
| [src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs](../src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs) | Modificado | 40 |
| [src/SolarisBi.Infraestructura/Persistencia/SerializacionOrigenes.cs](../src/SolarisBi.Infraestructura/Persistencia/SerializacionOrigenes.cs) | Nuevo | 33 |
| [src/SolarisBi.Interfaz/src/api.ts](../src/SolarisBi.Interfaz/src/api.ts) | Modificado | 230 |
| [src/SolarisBi.Interfaz/src/App.tsx](../src/SolarisBi.Interfaz/src/App.tsx) | Modificado | 121 |
| [src/SolarisBi.Interfaz/src/Conexiones.tsx](../src/SolarisBi.Interfaz/src/Conexiones.tsx) | Modificado | 173 |
| [src/SolarisBi.Interfaz/src/editor/ObtenerDatos.tsx](../src/SolarisBi.Interfaz/src/editor/ObtenerDatos.tsx) | Modificado | 270 |
| [src/SolarisBi.Interfaz/src/OrigenesEquipo.tsx](../src/SolarisBi.Interfaz/src/OrigenesEquipo.tsx) | Modificado | 66 |
| [src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs](../src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs) | Modificado | 124 |
| [src/SolarisBi.Web/Program.cs](../src/SolarisBi.Web/Program.cs) | Modificado | 131 |
