# SOLARIS BI · paso A

| Cambio | Resultado |
|---|---|
| Respaldo ocupado | La rotación registra el nombre de la copia que no pudo borrar, continúa con las demás y permite arrancar. Se probó en Windows con un archivo abierto que impedía su borrado. |
| BigQuery por ODBC | El periodo compara la columna original con parámetros convertidos a DATE, DATETIME o TIMESTAMP. La consulta proyecta las columnas que se piden desde una selección inicial del modelo. En los modelos que piden toda la tabla se enumeran las columnas del esquema. Por ODBC el control del coste es el periodo; el DSN carece de presupuesto de bytes. |
| SQL del equipo | Edición y restauración están disponibles para las consultas derivadas. Una propuesta histórica que cambiaba el SQL del origen base tampoco se puede aprobar. Las configuraciones ya aprobadas se conservan. |
| Auditoría | Los eventos de edición y restauración guardan origen, revisión e instrucción nueva. Las credenciales de entorno quedan fuera del evento y el validador rechaza credenciales conocidas que se hayan pegado en la instrucción. |
| Tope global | Las claves Conexiones:TopeTiempoSegundos, Conexiones:TopeFilas y Conexiones:TopeBytes fijan los máximos. Se comprueban al proponer y al aprobar. Si el administrador baja el tope, las lecturas de las conexiones ya aprobadas usan el menor valor. |

[Consulta por columna de partición en BigQuery](https://docs.cloud.google.com/bigquery/docs/querying-partitioned-tables)

## Cómo comprobarlo

1. En una copia con datos ficticios, registra una consulta derivada del equipo. En **Conexiones**, abre **Editar SQL** sobre la derivada. La opción aparece en la consulta. Entra como revisor y compara y aprueba. Usa **Restaurar SQL anterior** para generar el segundo evento.
2. En un modelo ODBC de prueba, pon **Elegir columnas** como primer paso y selecciona una columna. Configura en la conexión un periodo con la columna de fecha. La carga aplicará ese periodo aunque la fecha quede fuera de la proyección. La vista previa de pasos anterior a **Elegir columnas** conserva el esquema completo para editar.
3. Para probar el máximo administrativo, configura TopeTiempoSegundos en 30, TopeFilas en 1 y TopeBytes en 20971520 en la sección Conexiones. Guarda y aprueba un CSV ficticio de tres filas. La vista previa muestra una fila y el indicador de truncado. Una propuesta de dos filas recibe el error de tope global.
4. La prueba de arranque crea suficientes copias antiguas para activar la rotación, bloquea una en Windows y ejecuta la migración sobre una base temporal. Comprueba que la base termina de migrarse y que el registro contiene el aviso.

## Verificación y alcance

Se añadieron 11 casos funcionales respecto a la entrega anterior. Pasaron **258 pruebas funcionales, 4 de arquitectura y 94 de interfaz**. La interfaz compiló con TypeScript y Vite. No se añadió ninguna migración.

El SQL ODBC se verificó con esquemas ficticios y pruebas de generación. Queda comprobar los nombres de tipo y la lectura de metadatos con un DSN Simba real autorizado para pruebas. Los pasos B a E tienen entregas separadas según el orden del plan.

[Diff del paso A](paso-A.patch)

## Archivos

| Archivo | Estado | Líneas |
|---|---|---:|
| [docs/arquitectura.md](../docs/arquitectura.md) | Modificado | 63 |
| [docs/conectores.md](../docs/conectores.md) | Modificado | 148 |
| [pruebas/SolarisBi.Pruebas/AprobacionLocalPruebas.cs](../pruebas/SolarisBi.Pruebas/AprobacionLocalPruebas.cs) | Modificado | 134 |
| [pruebas/SolarisBi.Pruebas/LimitesBigQueryPruebas.cs](../pruebas/SolarisBi.Pruebas/LimitesBigQueryPruebas.cs) | Modificado | 101 |
| [pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs](../pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs) | Modificado | 392 |
| [pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs](../pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs) | Modificado | 142 |
| [pruebas/SolarisBi.Pruebas/TopeGlobalApiPruebas.cs](../pruebas/SolarisBi.Pruebas/TopeGlobalApiPruebas.cs) | Nuevo | 56 |
| [pruebas/SolarisBi.Pruebas/TopeGlobalConsultaPruebas.cs](../pruebas/SolarisBi.Pruebas/TopeGlobalConsultaPruebas.cs) | Nuevo | 90 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt) | Modificado | 22 |
| [src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs](../src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs) | Modificado | 64 |
| [src/SolarisBi.Aplicacion/Conectores/LimitesConsulta.cs](../src/SolarisBi.Aplicacion/Conectores/LimitesConsulta.cs) | Modificado | 109 |
| [src/SolarisBi.Aplicacion/Conectores/Modelos.cs](../src/SolarisBi.Aplicacion/Conectores/Modelos.cs) | Modificado | 71 |
| [src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs](../src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs) | Modificado | 50 |
| [src/SolarisBi.Aplicacion/Conectores/SqlEquipo.cs](../src/SolarisBi.Aplicacion/Conectores/SqlEquipo.cs) | Modificado | 67 |
| [src/SolarisBi.Aplicacion/Conectores/TopeGlobalConsulta.cs](../src/SolarisBi.Aplicacion/Conectores/TopeGlobalConsulta.cs) | Nuevo | 17 |
| [src/SolarisBi.Aplicacion/Motor/Definiciones.cs](../src/SolarisBi.Aplicacion/Motor/Definiciones.cs) | Modificado | 204 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorOdbc.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorOdbc.cs) | Modificado | 307 |
| [src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs](../src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs) | Modificado | 399 |
| [src/SolarisBi.Infraestructura/Conexiones/ValidadorSqlEquipo.cs](../src/SolarisBi.Infraestructura/Conexiones/ValidadorSqlEquipo.cs) | Modificado | 43 |
| [src/SolarisBi.Infraestructura/Motor/MotorDatos.cs](../src/SolarisBi.Infraestructura/Motor/MotorDatos.cs) | Modificado | 673 |
| [src/SolarisBi.Infraestructura/Persistencia/InicioBaseDatos.cs](../src/SolarisBi.Infraestructura/Persistencia/InicioBaseDatos.cs) | Modificado | 55 |
| [src/SolarisBi.Infraestructura/Persistencia/RespaldoAntesDeMigrar.cs](../src/SolarisBi.Infraestructura/Persistencia/RespaldoAntesDeMigrar.cs) | Modificado | 64 |
| [src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs](../src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs) | Modificado | 66 |
| [src/SolarisBi.Interfaz/src/Conexiones.tsx](../src/SolarisBi.Interfaz/src/Conexiones.tsx) | Modificado | 212 |
| [src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs](../src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs) | Modificado | 126 |
| [src/SolarisBi.Web/Program.cs](../src/SolarisBi.Web/Program.cs) | Modificado | 149 |
