# SOLARIS BI · orígenes web · puntos 2 y 3

## Punto 2 · SQL del equipo

En **Conexiones → Editar SQL**, una cuenta Administrador puede guardar una instrucción SELECT o WITH. Otra cuenta autorizada puede abrir **Pendientes de aprobar → Comparar SQL** para ver las líneas modificadas, la fecha, el autor técnico y la revisión. Mientras revisan, se sigue usando la última versión aprobada. Después de aprobar, **Restaurar SQL anterior** crea una propuesta con la versión inmediatamente anterior. En la sesión local de desarrollo, el cambio se aplica al momento y queda auditado.

La migración HistorialSqlEquipo guarda la fecha y la última instrucción aprobada anterior. Los datos de conexión del equipo se leen de sus variables de entorno. El ajuste de identidad de los orígenes base mantiene su protección de borrado incluso cuando incorporan una instrucción. Si un modelo apuntaba a una tabla física, después de aprobar una consulta en el origen base puede requerir seleccionar **Consulta SQL**.

También se incorporaron las series 6 a 12 y el color de aviso del tema oscuro con los valores solicitados. Tras aplicar migraciones se retienen cinco respaldos automáticos de la base. Las copias manuales y de otras bases quedan fuera de la rotación.

## Punto 3 · límites de consulta

En **Conexiones → Límites de consulta** se fijan el tiempo, la cantidad de filas y, para BigQuery por API, el presupuesto. Si corresponde, se indica una columna de fecha y un número de días. Una vez aprobados, los topes se aplican a vistas previas y cargas de modelos. El plazo inicial es 120 segundos, las filas iniciales son 5.000.000 y el presupuesto inicial es 1 GiB por trabajo de BigQuery.

En **Obtener datos → Estimar bytes** se obtiene el resultado antes de pulsar **Ejecutar vista previa**. La actualización manual y la vista previa de pasos también muestran el aviso. La API vuelve a estimar antes de ejecutar y envía el presupuesto al trabajo real. Las tablas de 1 GiB o 5.000.000 filas en adelante, las que exigen filtro de partición y las de tamaño desconocido requieren periodo. El DSN ODBC exige periodo porque no verifica su tamaño y su interfaz avisa que no ofrece estimación de bytes. [Estimación y presupuesto del SDK de BigQuery](https://docs.cloud.google.com/dotnet/docs/reference/Google.Cloud.BigQuery.V2/latest/Google.Cloud.BigQuery.V2.QueryOptions)

BigQuery se comprobó con planes, transporte simulado y las APIs del SDK compiladas. Falta validar con una cuenta de servicio y un DSN reales. Los puntos de protección de red y permisos por conexión corresponden a fases posteriores.

## Pruebas y archivos

Pasaron 247 pruebas funcionales, 4 de arquitectura y 94 de interfaz. Frente al punto 1 se añadieron 7 pruebas funcionales y 4 de interfaz, además de ampliar las pruebas existentes de edición y aprobación local. También compiló la interfaz.

El inventario parte de la entrega del punto 1. El diff contiene el código completo de los nuevos archivos. La migración y su instantánea están en un diff separado.

[Diff de los puntos 2 y 3](origenes-web-puntos-2-3.patch) · [Diff de HistorialSqlEquipo](migracion-historial-sql-equipo.patch)

| Archivo | Estado | Líneas |
|---|---|---:|
| [docs/arquitectura.md](../docs/arquitectura.md) | Modificado | 55 |
| [docs/conectores.md](../docs/conectores.md) | Modificado | 145 |
| [pruebas/SolarisBi.Pruebas/ApiPruebas.cs](../pruebas/SolarisBi.Pruebas/ApiPruebas.cs) | Modificado | 536 |
| [pruebas/SolarisBi.Pruebas/AprobacionLocalPruebas.cs](../pruebas/SolarisBi.Pruebas/AprobacionLocalPruebas.cs) | Modificado | 133 |
| [pruebas/SolarisBi.Pruebas/LimitesBigQueryPruebas.cs](../pruebas/SolarisBi.Pruebas/LimitesBigQueryPruebas.cs) | Nuevo | 79 |
| [pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs](../pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs) | Modificado | 373 |
| [pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs](../pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs) | Modificado | 102 |
| [pruebas/SolarisBi.Pruebas/TiempoOrigenPruebas.cs](../pruebas/SolarisBi.Pruebas/TiempoOrigenPruebas.cs) | Nuevo | 53 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt) | Modificado | 99 |
| [src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs](../src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs) | Modificado | 58 |
| [src/SolarisBi.Aplicacion/Conectores/LimitesConsulta.cs](../src/SolarisBi.Aplicacion/Conectores/LimitesConsulta.cs) | Nuevo | 105 |
| [src/SolarisBi.Aplicacion/Conectores/Modelos.cs](../src/SolarisBi.Aplicacion/Conectores/Modelos.cs) | Modificado | 67 |
| [src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs](../src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs) | Modificado | 49 |
| [src/SolarisBi.Aplicacion/Conectores/SqlEquipo.cs](../src/SolarisBi.Aplicacion/Conectores/SqlEquipo.cs) | Nuevo | 65 |
| [src/SolarisBi.Dominio/AprobacionOrigen.cs](../src/SolarisBi.Dominio/AprobacionOrigen.cs) | Modificado | 71 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorAdoNetBase.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorAdoNetBase.cs) | Modificado | 244 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorBigQuery.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorBigQuery.cs) | Modificado | 176 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorOdbc.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorOdbc.cs) | Modificado | 273 |
| [src/SolarisBi.Infraestructura/Conectores/PlanBigQuery.cs](../src/SolarisBi.Infraestructura/Conectores/PlanBigQuery.cs) | Nuevo | 74 |
| [src/SolarisBi.Infraestructura/Conectores/TiempoOrigen.cs](../src/SolarisBi.Infraestructura/Conectores/TiempoOrigen.cs) | Nuevo | 65 |
| [src/SolarisBi.Infraestructura/Conexiones/OrigenesEntorno.cs](../src/SolarisBi.Infraestructura/Conexiones/OrigenesEntorno.cs) | Modificado | 90 |
| [src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs](../src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs) | Modificado | 398 |
| [src/SolarisBi.Infraestructura/Conexiones/ValidadorSqlEquipo.cs](../src/SolarisBi.Infraestructura/Conexiones/ValidadorSqlEquipo.cs) | Nuevo | 16 |
| [src/SolarisBi.Infraestructura/Motor/MotorDatos.cs](../src/SolarisBi.Infraestructura/Motor/MotorDatos.cs) | Modificado | 673 |
| [src/SolarisBi.Infraestructura/Persistencia/InicioBaseDatos.cs](../src/SolarisBi.Infraestructura/Persistencia/InicioBaseDatos.cs) | Modificado | 53 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127151000_HistorialSqlEquipo.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127151000_HistorialSqlEquipo.cs) | Nuevo | 18 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127151000_HistorialSqlEquipo.Designer.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127151000_HistorialSqlEquipo.Designer.cs) | Nuevo | 407 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs) | Modificado | 404 |
| [src/SolarisBi.Infraestructura/Persistencia/RespaldoAntesDeMigrar.cs](../src/SolarisBi.Infraestructura/Persistencia/RespaldoAntesDeMigrar.cs) | Modificado | 49 |
| [src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs](../src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs) | Modificado | 63 |
| [src/SolarisBi.Interfaz/src/api.ts](../src/SolarisBi.Interfaz/src/api.ts) | Modificado | 298 |
| [src/SolarisBi.Interfaz/src/App.tsx](../src/SolarisBi.Interfaz/src/App.tsx) | Modificado | 121 |
| [src/SolarisBi.Interfaz/src/Conexiones.tsx](../src/SolarisBi.Interfaz/src/Conexiones.tsx) | Modificado | 212 |
| [src/SolarisBi.Interfaz/src/costeModelo.test.ts](../src/SolarisBi.Interfaz/src/costeModelo.test.ts) | Nuevo | 38 |
| [src/SolarisBi.Interfaz/src/diffSqlEquipo.test.ts](../src/SolarisBi.Interfaz/src/diffSqlEquipo.test.ts) | Nuevo | 13 |
| [src/SolarisBi.Interfaz/src/diffSqlEquipo.ts](../src/SolarisBi.Interfaz/src/diffSqlEquipo.ts) | Nuevo | 14 |
| [src/SolarisBi.Interfaz/src/editor/editor.test.ts](../src/SolarisBi.Interfaz/src/editor/editor.test.ts) | Modificado | 322 |
| [src/SolarisBi.Interfaz/src/editor/Navegador.tsx](../src/SolarisBi.Interfaz/src/editor/Navegador.tsx) | Modificado | 300 |
| [src/SolarisBi.Interfaz/src/editor/origenes.ts](../src/SolarisBi.Interfaz/src/editor/origenes.ts) | Modificado | 214 |
| [src/SolarisBi.Interfaz/src/EditorSqlEquipo.tsx](../src/SolarisBi.Interfaz/src/EditorSqlEquipo.tsx) | Nuevo | 30 |
| [src/SolarisBi.Interfaz/src/EditorTablas.tsx](../src/SolarisBi.Interfaz/src/EditorTablas.tsx) | Modificado | 364 |
| [src/SolarisBi.Interfaz/src/estilos/tema-solaris.css](../src/SolarisBi.Interfaz/src/estilos/tema-solaris.css) | Modificado | 74 |
| [src/SolarisBi.Interfaz/src/LimitesConexion.tsx](../src/SolarisBi.Interfaz/src/LimitesConexion.tsx) | Nuevo | 55 |
| [src/SolarisBi.Interfaz/src/Modelos.tsx](../src/SolarisBi.Interfaz/src/Modelos.tsx) | Modificado | 82 |
| [src/SolarisBi.Interfaz/src/PendientesOrigenes.tsx](../src/SolarisBi.Interfaz/src/PendientesOrigenes.tsx) | Modificado | 99 |
| [src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs](../src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs) | Modificado | 124 |
| [src/SolarisBi.Web/Endpoints/LimitesOrigenEndpoints.cs](../src/SolarisBi.Web/Endpoints/LimitesOrigenEndpoints.cs) | Nuevo | 33 |
| [src/SolarisBi.Web/Endpoints/SqlEquipoEndpoints.cs](../src/SolarisBi.Web/Endpoints/SqlEquipoEndpoints.cs) | Nuevo | 35 |
| [src/SolarisBi.Web/Program.cs](../src/SolarisBi.Web/Program.cs) | Modificado | 141 |
