# Conectores de datos

Todos implementan `IConector` (`src/SolarisBi.Aplicacion/Conectores/Modelos.cs`). El formulario de la interfaz se **genera a partir de
los campos que declara cada conector**: añadir uno nuevo es crear una clase y registrarla en `RegistroConectores`.

| Conector | Tipo | Cómo se conecta | Estado |
|---|---|---|---|
| SQL Server | `SqlServer` | Microsoft.Data.SqlClient; TLS activado por defecto; `ApplicationIntent=ReadOnly` | Probado contra LocalDB real |
| PostgreSQL | `PostgreSql` | Npgsql; sesión con `default_transaction_read_only=on` | Probado contra PostgreSQL 17 real |
| MySQL / MariaDB | `MySql` | MySqlConnector | Probado contra MariaDB real (mismo protocolo que MySQL) |
| MongoDB | `MongoDb` | MongoDB.Driver; lectura preferente de secundarios | Probado contra MongoDB real |
| Google BigQuery (API) | `BigQuery` | API oficial con cuenta de servicio (solo ese tipo de credencial) | Disponible en Conexiones. Estimación previa y presupuesto. Pruebas simuladas |
| ODBC | `Odbc` | System.Data.Odbc, DSN o cadena completa; un turno global (una consulta a la vez) | Probado la validación; **conexión por el DSN BQCOL (Simba) no probada** |
| Excel | `Excel` | ExcelDataReader sobre un archivo subido (.xlsx, .xls) | Probado con un libro real de 2 hojas |
| CSV | `Csv` | DuckDB `read_csv_auto` sobre un archivo subido | Probado (UTF-8, BOM, Latin-1, saltos mezclados) |

En **Conexiones** se puede registrar BigQuery por API con una cuenta de servicio. Tras aprobarla, se puede elegir en **Obtener datos**. La entrada del equipo por DSN usa ODBC y pide configurar un periodo antes de leer porque el controlador no verifica el tamaño de la lectura.

**Buscador de orígenes.** El primer paso de «Obtener datos» es una caja de búsqueda con categorías (Todo · Archivo · Base de datos · Otro) y tarjetas.
También se abre desde «Añadir un módulo» > «Crear uno nuevo a partir de datos…»: origen → conexión → vista previa → «Cargar» crea el modelo, lo pone como
módulo del área y abre su pestaña «Tablas».

**Formularios.** SQL Server: servidor y base de datos; «Opciones avanzadas» (tiempo de espera en minutos, instrucción SQL, cifrado, certificado);
«Credenciales de conexión» (tipo de autenticación Básica o Windows, usuario, contraseña). ODBC/BigQuery: DSN elegido de la lista de DSN de 64 bits del equipo
(solo sus nombres, `GET /api/conexiones/dsn`; nunca sus atributos), cadena de conexión e instrucción SQL en avanzadas. Las conexiones guardadas antes de existir
«Tipo de autenticación» siguen igual: sin usuario eran de Windows.

**Autocompletado.** Al elegir un origen, el paso «Conectar» propone lo que ya existe para él: primero las conexiones detectadas en el
equipo (variables de entorno), después las guardadas, la más reciente antes. «Otra conexión» abre el formulario con los datos de la última
conexión propia de ese tipo (servidor, base, usuario, DSN, puerto…). Nunca se copian contraseñas ni archivos, y de los orígenes del equipo
no se copia nada: sus valores no llegan al navegador. «Conexiones» > «Nueva conexión» rellena igual.

## Orígenes del equipo (variables de entorno)

Al arrancar, SOLARIS BI mira las mismas variables de entorno que SOLARIS y crea una conexión por cada origen que las tenga **todas**.
La lista es fija:

| Conexión | Conector | Variables |
|---|---|---|
| SOLARIS · Accesos | SQL Server | `SOLARIS_Gaia__Accesos__Servidor`, `__Base`, `__Usuario`, `__Contrasena` |
| SOLARIS · Planificación | SQL Server | `SOLARIS_Planificacion__Servidor`, `__Base`, `__Usuario`, `__Contrasena` |
| SOLARIS · BigQuery | ODBC, dialecto `bigquery` | `SOLARIS_ConnectionStrings__BigQuery` (la cadena completa, normalmente `DSN=BQCOL;`) |

`SOLARIS_OpenAI__ApiKey` no se usa: SOLARIS BI no tiene asistente ni análisis con IA.

- **No se copia ningún valor.** En la base de metadatos solo queda la clave del origen (`accesos`, `planificacion`, `bigquery`).
  Los valores se leen al conectar y no llegan al navegador. El registro y la pantalla muestran nombres de variables y si están puestas.
- **Si cambias una variable**, reinicia la aplicación (y antes la terminal o el editor desde el que la arrancas).
- **No se editan.** Así la contraseña de un origen solo viaja al servidor que dicen sus propias variables. Tampoco se borran mientras
  estén sus variables.
- **Permisos:** explorarlas directamente requiere rol Administrador o Editor. Un Lector sí ve los datos de los modelos que alguien haya montado con ellas.
- **Probar:** en «Conexiones», apartado «Orígenes de este equipo». En SQL Server ejecuta `SELECT 1`; en ODBC solo abre la conexión.
  En «Obtener datos», al elegir SQL Server o BigQuery (DSN) se ofrecen estas conexiones.
- **Certificado de SQL Server:** la conexión va cifrada y **se comprueba el certificado**. Si un servidor usa un certificado propio
  (o se entra por su IP y el certificado no la incluye), la prueba fallará con un error de certificado. Se puede aceptar para un origen
  concreto con `SOLARIS_BI_Origenes__accesos__ConfiarCertificado=true` (o `planificacion`). Así no se detecta si alguien suplanta
  a ese servidor: hazlo solo si TI no puede instalar un certificado válido.
  **Estado (26/11/2026):** los SQL Server de Accesos y Planificación presentan un certificado que Windows no reconoce (se usan con
  `TrustServerCertificate = true`). Por decisión del usuario, `local.cmd` pone `ConfiarCertificado=true` para esos dos orígenes y la prueba
  de conexión (`SELECT 1`) de ambos fue correcta. Cuando TI instale el certificado raíz, hay que quitar esas dos líneas de `local.cmd`.
- **BigQuery por ODBC:** hacen falta el driver Simba de 64 bits, el DSN con «Sign in» hecho y la VPN. En «Explorar» y «Obtener datos»
  no se leen filas sin aceptar antes el coste. Solo se pueden cargar las tablas que el driver incluya en su lista; no se ha comprobado
  si aparecen las de otros proyectos distintos del que tiene el DSN.
- **`SOLARIS · Accesos` es la base de usuarios.** Lo que se cargue de ella queda a la vista de quien abra el modelo: no cargues contraseñas
  ni más datos personales de los necesarios (se pueden quitar columnas con los pasos de la tabla, pero la tabla se lee entera del origen).

**Estado:** probado con variables inventadas y un conector que no abre conexiones. **No se ha conectado con los servidores reales.**

## Qué hace cada conector

`ProbarAsync` (conexión + versión), `ListarAsync` (tablas, vistas, colecciones u hojas), `ColumnasAsync` (campos y tipos) y
`VistaPreviaAsync` (hasta 1000 filas; marca «hay más»).

## Reglas de seguridad comunes

- **Secretos:** los campos marcados `Secreto` se cifran con Data Protection (DPAPI en Windows) y solo se descifran en memoria al conectar.
  Ninguna respuesta de la API los devuelve: solo se informa de si hay secretos guardados. Al editar, un secreto vacío conserva el guardado.
- **Errores:** los mensajes de los drivers pasan por `Redactor`, que sustituye cualquier secreto de la configuración por `[SECRETO]`.
- **Nombres de tabla:** nunca se concatenan tal cual. Solo se aceptan los que el propio origen lista (lista blanca) y se entrecomillan
  según el dialecto. Un nombre inventado o con inyección SQL da un 400.
- **Archivos:** solo se leen de la carpeta de archivos de la app, por nombre simple (sin rutas, sin `..`), con extensión permitida.
  La subida comprueba el contenido (cabecera ZIP/OLE para Excel; sin bytes nulos para texto), limita a 50 MB y normaliza los CSV (sin BOM, saltos LF).
- **Servidores permitidos:** `Conectores:HostsPermitidos` (lista en la configuración). Si no está vacía, solo se admiten esos servidores.
  Recomendado en cualquier despliegue compartido, porque quien edita conexiones hace que el servidor se conecte a la dirección que indique.
- **Permisos:** crear, editar, probar y subir archivos requiere rol Administrador o Editor; borrar, solo Administrador; explorar, cualquier usuario con sesión
  (menos los orígenes del equipo, que requieren Administrador o Editor).
- **Auditoría:** crear, editar, borrar, probar y las vistas previas quedan registradas (sin valores de secretos).
- **Tiempos:** el ajuste de cada conexión limita la operación desde que se abre hasta que se termina de leer. El controlador puede aplicar un tope más corto.

## Limitaciones conocidas (a propósito, no ocultas)

- **Instrucción SQL propia (opcional):** disponible en SQL Server y ODBC/BigQuery, como parámetro de la conexión («Opciones avanzadas»). Solo lectura:
  una sola instrucción `SELECT` o `WITH`, sin comentarios, sin «;» en medio y sin palabras que escriban o ejecuten (`INSERT`, `UPDATE`, `DELETE`, `DROP`,
  `EXEC`, `INTO`, `OPENROWSET`…). Se comprueba al guardar, al probar y otra vez antes de ejecutar (`ConsultaSql.Validar`); en SQL Server se ejecuta dentro de
  una transacción que siempre se deshace. Con ella, el único «objeto» de la conexión es esa consulta. No sustituye a los permisos de la cuenta: usa una de solo
  lectura.
- **Varias consultas y varios orígenes en una carga:** en el paso «Elegir y cargar», «+ Otra consulta SQL» crea otra conexión igual con su propia instrucción
  (`POST /api/conexiones/{id}/consulta`: el servidor copia parámetros y contraseñas, que no pasan por el navegador) y «+ Datos de otro origen» vuelve al primer
  paso sin perder lo elegido. Abajo se dibuja «Lo que vas a cargar» como tarjetas de tabla, con las columnas que se llaman igual resaltadas como relaciones
  posibles; con dos tablas o más, al cargar se abre «Relaciones». Sobre un origen del equipo, la consulta solo guarda la clave del origen y la instrucción (todo
  lo demás sale de las variables) y **solo la puede crear un administrador**; se puede borrar, el origen no.
- **CSV con coma decimal** (`1520,50`): se leen como texto; se convierten con el paso «tipo» (decimal, separador «,») del modelo.
- **CSV en UTF-16:** no se admiten (se rechazan al subir). Guardar como «CSV UTF-8».
- **ODBC contra BigQuery:** el DSN no estima bytes. La vista previa y la carga aplican fechas parametrizadas y el tope de filas. Para presupuestar una lectura, usa BigQuery por API.
- **MongoDB:** columnas inferidas de una muestra de 100 documentos; objetos y listas anidados se muestran como JSON.
- **Excel:** valores de celda, sin recalcular fórmulas; la primera fila es el encabezado.

## Añadir un conector

1. Crear una clase que implemente `IConector` en `src/SolarisBi.Infraestructura/Conectores/` (si es SQL, heredar de `ConectorAdoNetBase`).
2. Añadir su valor a `TipoConexion` (Dominio) y su instancia a `RegistroConectores`.
3. Declarar sus `Campos`: la interfaz se genera sola.
4. Añadir casos a `herramientas/prueba-conectores.ps1` contra un servidor real.


## Aprobación de orígenes

1. Con una cuenta Editor o Administrador, abre **Conexiones**, registra un origen o añade una instrucción SQL de lectura. La propuesta aparece como **Pendiente**.
2. Entra con otra cuenta Aprobador o Administrador. En **Conexiones**, abre **Pendientes de aprobar**, lee la consulta y pulsa **Vista previa** si deseas comprobar hasta 20 filas. Elige **Aprobar** o indica un motivo y pulsa **Confirmar rechazo**.
3. En **Obtener datos**, el origen aparece al estar aprobado. Si se edita, el catálogo y los modelos conservan la versión anterior hasta aprobar la nueva. Rechazar la propuesta conserva esa versión anterior.
4. Para impedir nuevas lecturas del origen, usa **Retirar**. El modelo puede seguir mostrando la caché que ya tenía cargada hasta que se vuelva a cargar. Las peticiones se verifican con la revisión de la propuesta para impedir aprobar una edición posterior a la revisada.

La migración AprobacionOrigenes incorpora el estado y los datos de revisión. Las conexiones existentes quedan aprobadas y los orígenes del equipo nacen aprobados. La revisión requiere una cuenta distinta tanto de la autora original como de quien hizo la última edición. La decisión queda registrada con la revisión examinada y, al rechazar, el motivo. El entorno de prueba usa cuentas y archivos ficticios. El alta de cuentas de revisión debe quedar integrada con el sistema de acceso de cada instalación.

### Probar una conexión y controlar ediciones

Guarda primero el origen. En **Conexiones**, abre **Editar** y pulsa **Probar versión guardada**. La prueba usa la configuración persistida de un origen aprobado o de una propuesta pendiente que hayas creado o editado por última vez. Una edición debe enviar la revisión cargada en el formulario. Si otra cuenta guardó una edición, recarga para recuperar la revisión actual.

### Aprobación durante el desarrollo local

Una sesión abierta con **Entrar sin iniciar sesión** en el propio equipo y en modo Development, con la opción de acceso local habilitada, aprueba automáticamente sus propuestas. En **Conexiones** la ficha muestra **Auto-aprobado en local** y en auditoría cada evento registra el usuario técnico, el origen y la revisión. Si se inicia sesión con una cuenta, la aprobación sigue requiriendo una cuenta distinta del autor y de quien hizo la última edición.

### Editar y restaurar SQL del equipo

1. Con una cuenta Administrador, abre un origen del equipo y crea una consulta derivada. En **Conexiones → Editar SQL** puedes modificar esa consulta derivada con una instrucción SELECT o WITH. Los orígenes base conservan la lectura de las tablas físicas.
2. Con una cuenta revisora independiente, abre **Pendientes de aprobar → Comparar SQL**. La ficha muestra las líneas que se quitan y añaden, la revisión, el usuario técnico y la fecha de la última edición.
3. Después de aprobar, **Restaurar SQL anterior** recupera con un clic la versión inmediatamente anterior y la envía a revisión. La restauración se aplica al momento en una sesión local de desarrollo con aprobación automática. El servidor y las credenciales del equipo salen de las variables.
4. La auditoría de edición y restauración registra la instrucción nueva, el usuario técnico y la revisión. El servidor filtra los valores reservados de la conexión antes de guardar la propuesta.

### Límites de consulta

1. En **Conexiones**, pulsa **Límites de consulta**. Configura el tope de segundos y filas. Los valores iniciales son 120 segundos y 5.000.000 filas. En BigQuery por API también puedes fijar el presupuesto de bytes, inicialmente 1 GiB.
2. Para BigQuery, puedes configurar la columna de fecha y un periodo de 1 a 366 días, incluido hoy en UTC. La API lo exige si la tabla alcanza 1 GiB o 5.000.000 filas, exige filtro de partición o no ofrece tamaño verificable. ODBC exige periodo porque no distingue esos tamaños.
3. En **Obtener datos**, elige una tabla de BigQuery por API y pulsa **Estimar bytes** antes de **Ejecutar vista previa**. La actualización manual muestra la estimación antes de encolar. El servidor repite la estimación y aplica el presupuesto al trabajo real. Si la estimación supera el presupuesto, la lectura queda bloqueada. [Opciones de consulta de BigQuery](https://docs.cloud.google.com/dotnet/docs/reference/Google.Cloud.BigQuery.V2/latest/Google.Cloud.BigQuery.V2.QueryOptions)
4. Una actualización programada aplica el presupuesto y los topes desde el servidor. La unidad de coste que se muestra son bytes estimados. La factura monetaria depende de las condiciones del proyecto.

5. El Administrador de la instalación define el máximo general con las claves de configuración de Conexiones TopeTiempoSegundos, TopeFilas y TopeBytes. Una propuesta que exceda ese máximo se rechaza. Si baja después de una aprobación, las lecturas usan el tope nuevo y las propuestas pendientes fuera del tope deben ajustarse para aprobarse.
6. ODBC carece de presupuesto de bytes. Su control de coste es el periodo. El filtro usa la columna de fecha sin funciones y convierte el parámetro al tipo DATE, DATETIME o TIMESTAMP. Si el primer paso del modelo es **Elegir columnas**, ODBC proyecta esas columnas. En modelos anteriores sin selección inicial proyecta las columnas que declara el controlador. [Poda de particiones en BigQuery](https://docs.cloud.google.com/bigquery/docs/querying-partitioned-tables)
