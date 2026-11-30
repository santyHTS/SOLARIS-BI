# SOLARIS BI · arquitectura y controles de dependencias

## Paso 1 · Pruebas de arquitectura

El proyecto de pruebas comprueba las referencias de los dos proyectos interiores, las referencias de los ensamblados compilados y los tipos de infraestructura que aparecen en el código fuente. Dominio solo depende de la biblioteca base. Aplicación solo añade una referencia a Dominio.

Web tiene 21 usos heredados de EF agrupados en cuatro archivos. Cada excepción registra la línea de código y su ruta. Un acceso nuevo hace fallar la prueba. Una excepción que deja de aparecer también hace fallar la prueba hasta que se quite de la lista.

| Archivo | Usos registrados | Motivo |
|---|---:|---|
| Program.cs | 6 | Registro de SQLite, composición de servicios e inicio de la base de metadatos. |
| Endpoints/AuthEndpoints.cs | 5 | Estado, acceso local, inicialización y acceso con contraseña consultan usuarios directamente. |
| Endpoints/EspecificacionesEndpoints.cs | 4 | Listado, lectura e importación usan el contexto para guardar resultados. |
| Endpoints/TablerosEndpoints.cs | 6 | Listado, lectura, alta, edición y borrado usan EF directamente. |

[Proyecto de pruebas](../pruebas/SolarisBi.Pruebas.Arquitectura/CapasPruebas.cs) · [Excepciones exactas](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt)

## Aprobación incorporada durante la transición

El caso de uso de revisión vive en Aplicación y persiste mediante un puerto implementado en EF. Conexiones aplica el filtro de aprobación en las lecturas del catálogo, al resolver el origen de una tabla y al guardar la definición de un modelo. La actualización de un origen conserva su identificador y la última versión aprobada. Solo se aplica la propuesta si una cuenta con el rol Aprobador o Administrador la aprueba y la revisión sigue siendo la misma.

La forma de la API aún usa las rutas de Conexiones existentes. Quedan pendientes el contrato común de resultados, IUsuarioActual, la separación en casos de uso y endpoints por acción, el traslado de las funcionalidades heredadas, la composición y /api/v1. Moverlas permitirá eliminar las excepciones. El límite de líneas y las reglas de estilo siguen en las pruebas existentes.

[Flujo de conexión y revisión](conectores.md#aprobación-de-orígenes) · [Inventario y diferencias](union-solaris-studio-entrega.md)

## Correcciones del paso 3

La prueba de Web mantiene 21 excepciones a EF y una segunda lista con 98 referencias heredadas a Infraestructura en seis archivos. La prueba detecta los tipos concretos del ensamblado de Infraestructura. Program.cs queda como punto de composición para esta segunda regla. Cada entrada registra la ruta y la línea heredada.

Aplicación registra las propuestas y decide qué versión está vigente. Persistencia aplica el filtro al consultar y escribe los parámetros tipados en el formato original de la base. La migración RevisionOrigenes añade UltimaEdicionPor y convierte el antiguo indicador de borrador en un estado. Se conservan el identificador y la última versión aprobada de cada origen que espera revisión.

[Excepciones de Infraestructura en Web](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt) · [Inventario por corrección](correcciones-paso-3.md)

## Orígenes web · punto 1

La aprobación automática se decide a partir de la sesión local de desarrollo y se registra al guardar la propuesta. Los endpoints de revisión siguen exigiendo una cuenta distinta de las personas que propusieron o editaron. Aplicación consume la decisión a través de un puerto y la interfaz muestra el indicador persistido.

Antes de migrar una base existente, el arranque genera una copia consistente de SQLite en la carpeta respaldos dentro de la carpeta de datos. El respaldo incluye las transacciones confirmadas del WAL. La migración histórica RevisionOrigenes se ejecuta en una llamada separada de las posteriores. Su DropColumn permanece donde estaba para conservar el historial. AprobacionLocal es una migración nueva con el indicador de la etiqueta.

[Entrega del punto 1](origenes-web-paso-1.md)

## Orígenes web · puntos 2 y 3

Aplicación define los casos de editar, comparar y restaurar SQL del equipo, y los casos de ajustar límites y consultar estimaciones. Los endpoints traducen resultados a HTTP. Persistencia guarda la propuesta y la versión anterior. Infraestructura valida SQL de solo lectura, limita la lectura y conecta los trabajos de BigQuery.

La migración HistorialSqlEquipo añade la fecha de la última edición y la instrucción aprobada inmediatamente anterior. El arranque conserva los cinco respaldos automáticos más recientes tras una migración correcta. Los respaldos manuales y los archivos de otras bases conservan su política actual.

[Entrega de los puntos 2 y 3](origenes-web-puntos-2-3.md)

## Paso A · revisión de orígenes

Aplicación comprueba los límites al crear una propuesta y al aprobarla. La configuración de una lectura vuelve a aplicar el tope global, incluso para orígenes que ya estaban aprobados. El modelo indica a ODBC las columnas de una selección inicial. Infraestructura verifica sus nombres y el tipo de la columna de periodo contra el esquema del proveedor.

Si la rotación de un respaldo encuentra un archivo bloqueado, registra el nombre del archivo y el tipo de error, prosigue con los demás y permite que termine el arranque. Los orígenes base del equipo conservan su catálogo de tablas físicas. El caso de uso de edición y restauración de SQL se aplica a las consultas derivadas.

[Entrega del paso A](paso-A.md)

## Comandos

~~~powershell
dotnet test SolarisBi.slnx
npm --prefix src/SolarisBi.Interfaz test
~~~
