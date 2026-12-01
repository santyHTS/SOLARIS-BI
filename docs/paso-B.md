# SOLARIS BI · paso B

## Paso 5 · espacios, permisos y seguridad por filas

- El selector filtra el portal, los modelos, los informes, los tableros y las conexiones. Los miembros gestionan los recursos según su rol en el espacio. La API responde 404 por un identificador de un espacio ajeno y 403 cuando un lector intenta modificar un recurso de su espacio.
- El propietario administra los miembros y las reglas del modelo. El administrador global puede crear cuentas, mantener atributos y compartir orígenes del equipo por espacio. Las altas desde esta pantalla pertenecen al espacio elegido.
- DuckDB aplica las reglas a los datos que leen las medidas, las tarjetas, las tablas, los totales, la exploración del modelo y los CSV. Las reglas de una tabla se unen con O y las restricciones se propagan en la dirección de la relación. La caché incorpora la huella de los filtros efectivos. La vista previa de un modelo protegido usa la tabla cargada y filtrada.
- Las cargas programadas verifican las conexiones del espacio del modelo y los permisos de los orígenes compartidos. El motor restringe el acceso a una carga previa si se revoca el origen compartido.
- La auditoría registra las altas y cambios de miembros, los cambios de reglas y atributos, las simulaciones de perfil y la omisión explícita de reglas por un administrador.

### Acceso por informe (Editor o Lector)

- El acceso se da a cada informe (modelo), no al espacio entero. Los propietarios del espacio y el administrador lo ven todo. El resto necesita una entrada en `AccesosModelo` para ese modelo, con rol **Editor** (lo cambia) o **Lector** (solo lo ve publicado). Sin entrada, el modelo y su informe no aparecen y por ID responden 404.
- Quien crea un modelo queda como Editor de ese modelo. En el editor, el botón **Acceso** (solo propietario) elige la cuenta de una lista desplegable con búsqueda. La lista sale de `IDirectorioCuentas`, que de momento devuelve las cuentas de SOLARIS BI sin las de sistema. Para usar otro directorio basta con registrar otra implementación en `Program.cs`. Dar acceso a alguien de fuera del espacio lo añade al espacio como Lector, y eso no le da acceso a ningún otro modelo.
- La migración `20261201090000_AccesoPorModelo` copia a cada modelo el rol que cada miembro tenía en su espacio, así nadie pierde acceso. También deja como Editor a quien creó cada modelo.
- El editor tiene dos vistas, **Editor** y **Publicado**. Publicado muestra el informe como lo verá un lector: páginas, filtros y exportar, sin paneles ni botones de edición. Un Lector solo tiene la vista publicada.

### Aspecto del informe (como Ranking y Estilo de SOLARIS)

- **Filtros:** son parte del informe. Van en la tarjeta «Filtros», a la izquierda del lienzo, igual en el editor que publicado, separados por grupos (una raya cuando cambia la tabla). Los marcados con «Dentro de Más filtros» quedan plegados. En el editor se añaden con «+ Añadir filtro», se ordenan con ↑ ↓ y, al pulsar uno, se configura en «Configuración».
- **Editor:** Configuración y Datos van a la izquierda, plegados en una franja cada uno, y el informe ocupa el resto.
- **Publicado:** las páginas son pestañas arriba. Hay botones **Imprimir** y **Presentar** (pantalla completa).
- **Medidor:** lleva aguja. Debajo muestra el nombre y la cifra, y abajo un pie con la muestra («169.767 llamadas», según «Unidad del pie») y el periodo.
- **Indicadores en anillo** (tipo nuevo, `anillos`): un anillo por medida con semáforo verde, ámbar o rojo. Los umbrales se ponen en la unidad que se ve. Bajo cada anillo puede ir una nota («peso 10 %»), y al pasar por el nombre se ve la descripción de la medida.
- **Columnas y líneas:** por defecto, las columnas van abajo en gris como referencia. El eje se ajusta a la línea, que es suave, con degradado y sus valores en píldoras. Con **Selector de medida** aparecen botones bajo el título para cambiar la medida de la línea, y el título la añade («Evolución semanal · % Saludo»).

## Paso 6 · conexiones y archivos

- Production exige `Conexiones:ServidoresPermitidos`. La aplicación revisa los hosts y sus direcciones antes de abrir cada operación de origen. Rechaza bucle local, enlace local y metadatos de nube. Las IP privadas requieren un CIDR privado explícito. Para MongoDB se comprueban los hosts iniciales, incluidos los de SRV, y se prueba la conexión directa con los hosts verificados.
- ODBC usa exclusivamente los DSN aprobados en Production. Los orígenes `SOLARIS_*` se configuran en el servidor y están exentos de la lista. El administrador comparte los nuevos con cada espacio. En Development se mantiene la asignación automática inicial a General.
- El almacén persistente de claves se configura con `Seguridad:CarpetaClaves`. Production comprueba que queda fuera del perfil y de la carpeta publicada, que puede escribir y recuperar claves y que cifra el material en reposo mediante DPAPI de máquina en Windows o certificado RSA. Los secretos de la copia anterior se pueden descifrar con sus claves históricas. Si cambia el nombre lógico de la aplicación, se vuelve a iniciar sesión.
- Las cargas de CSV y Excel comprueban tamaño, cuota y contenido. Se asigna un nombre aleatorio al archivo y se guarda fuera de la carpeta publicada con permiso de ejecución restringido. El origen solo lee desde la carpeta de su espacio. Los libros se leen como datos, con los valores almacenados en el archivo.
- El análisis de archivos dispone de un puerto y de un adaptador AMSI opcional. La cuarentena queda fuera de la lista de archivos y el archivo solo se mueve al almacén si supera el análisis y la validación del contenido.
- La cola limita operaciones simultáneas por conexión y en conjunto. Se mantienen los topes de tiempo, filas y presupuesto de BigQuery por API. El presupuesto por bytes depende de la API de BigQuery. ODBC usa el periodo para acotar la lectura, además de tiempo y filas.

## Migración

Se añadió [20261127162000_EspaciosYSeguridadFilas.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127162000_EspaciosYSeguridadFilas.cs). Modifica el esquema SQLite dentro de una transacción y utiliza la copia previa de seguridad del arranque.

Modelos, informes, tableros y conexiones existentes pasan a General. El primer administrador queda como propietario y los editores y lectores conservan sus accesos. Las conexiones base de variables de entorno pasan a Orígenes del equipo y se comparten con General para preservar los modelos existentes.

## Cómo comprobarlo con clics

1. Ejecuta la copia con una carpeta de datos de prueba independiente. En la pantalla inicial, crea el administrador con una cuenta de prueba. Abre **Espacios** y crea dos espacios.
2. En el primero, abre **Miembros** y **Crear cuenta para este espacio**. Da de alta `lector-prueba` con rol **Lector**. Para aprobar conexiones de prueba crea `revision-prueba` con rol global **Aprobador** y rol **Lector** en ese mismo espacio.
3. Carga `Canales.csv` y `Ventas.csv` del conjunto ficticio en **Conexiones**. Envía cada conexión a revisión. En otra sesión, entra como aprobador, selecciona ese espacio y aprueba las conexiones. En **Modelos**, crea las tablas Canales y Ventas, relaciona `Ventas[CanalId]` con `Canales[CanalId]` en dirección simple, guarda y actualiza.
4. En **Espacios**, asigna al lector el atributo `Canal` con valor `Web`. En el editor del modelo abre **Seguridad por filas**. Añade `Canales[Canal] = ATRIBUTO("Canal")` para el rol **Lector**. Crea la medida `SUM(Ventas[Importe])` para comparar el total visible.
5. En **Ver como…**, elige la cuenta de prueba, una dimensión y la medida. Entra con esa cuenta en otra ventana y contrasta la tabla, el total y la exportación. Comprueba también que su selector contiene solo el espacio asignado y que los botones de edición están ocultos.
6. En **Conexiones** sube un Excel ficticio válido y comprueba que aparece en ese espacio. La batería automatizada comprueba también el rechazo de un archivo con otro contenido, la cuarentena con un analizador simulado y las rutas fuera del almacén.

Para arrancar con metadatos ficticios en Windows, ejecuta esto desde la raíz de la copia con la interfaz compilada.

~~~powershell
$env:ASPNETCORE_ENVIRONMENT = "Development"
$env:SOLARIS_BI_Datos__Carpeta = Join-Path $env:TEMP ("SolarisBI-PasoB-" + [guid]::NewGuid().ToString("N"))
$env:SOLARIS_BI_Acceso__SinInicioDeSesion = "false"
$env:SOLARIS_BI_Motor__PrecargaAlArrancar = "false"
dotnet run --project src/SolarisBi.Web --no-launch-profile -- --urls http://localhost:5196
~~~

## Configuración para Production

| Clave | Uso |
|---|---|
| `Conexiones:ServidoresPermitidos` | Nombres DNS exactos o CIDR. Para BigQuery por API se requieren sus dominios oficiales. |
| `Conexiones:DsnPermitidos` | Nombres exactos de los DSN configurados por Sistemas. |
| `Conexiones:CompartirEquipoConGeneral` | Controla el acceso inicial a orígenes nuevos. En Production el valor predeterminado es `false`. |
| `Seguridad:CarpetaClaves` | Ruta absoluta y persistente. Debe quedar fuera del perfil y de los directorios publicados. |
| `Seguridad:CertificadoClaves` y `Seguridad:ContrasenaCertificado` | PFX con clave privada RSA. En Windows se admite DPAPI de máquina como alternativa. |
| `Archivos:MaximoBytes` y `Archivos:CuotaEspacioBytes` | Tamaño por archivo y cuota por espacio. Valores iniciales de 50 MiB y 500 MiB. |
| `Archivos:UsarAmsi` | Activa el análisis AMSI cuando está disponible en Windows. |
| `Conexiones:CargasSimultaneas` y `Conexiones:CargasSimultaneasPorConexion` | Máximos de 8 y 2 por defecto. |

## Verificación y pendientes

La batería del paso incluye aislamiento por ID y lista, roles, migración desde la versión anterior, cargas programadas, reglas en tarjetas, tablas, totales y CSV, propagación, caché por perfil, auditoría, destinos, cuarentena y arranque de Production. Las pruebas de la política DNS usan respuestas simuladas. Las pruebas de clave de Production usan un almacén temporal.

Se ejecutaron **284 pruebas funcionales** (26 nuevas), **4 de arquitectura** y **94 de interfaz**. TypeScript y Vite compilaron. Las pruebas usaron datos ficticios.

Quedan pendientes la validación con proveedores reales, con el antivirus de la organización y con el almacén persistente del servidor. Los controladores conservan su propia resolución de red, así que el filtrado de egreso del servidor resulta necesario como segunda barrera. Sistemas debe proteger la carpeta de claves y el almacén de archivos mediante permisos del sistema operativo. La seguridad por filas protege los modelos. El permiso de edición de orígenes también habilita explorar los datos de la conexión.

## Archivos

| Archivo | Estado | Líneas |
|---|---|---:|
| [pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesInfraestructuraWeb.txt) | Modificado | 55 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt) | Modificado | 16 |
| [pruebas/SolarisBi.Pruebas/AnalisisMedidaPruebas.cs](../pruebas/SolarisBi.Pruebas/AnalisisMedidaPruebas.cs) | Modificado | 176 |
| [pruebas/SolarisBi.Pruebas/ApiPruebas.cs](../pruebas/SolarisBi.Pruebas/ApiPruebas.cs) | Modificado | 579 |
| [pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs](../pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs) | Modificado | 392 |
| [pruebas/SolarisBi.Pruebas/PasoBConexionesPruebas.cs](../pruebas/SolarisBi.Pruebas/PasoBConexionesPruebas.cs) | Nuevo | 161 |
| [pruebas/SolarisBi.Pruebas/PasoBEspaciosPruebas.cs](../pruebas/SolarisBi.Pruebas/PasoBEspaciosPruebas.cs) | Nuevo | 232 |
| [pruebas/SolarisBi.Pruebas/PasoBMotorYMigracionPruebas.cs](../pruebas/SolarisBi.Pruebas/PasoBMotorYMigracionPruebas.cs) | Nuevo | 103 |
| [pruebas/SolarisBi.Pruebas/PasoBServidorPruebas.cs](../pruebas/SolarisBi.Pruebas/PasoBServidorPruebas.cs) | Nuevo | 86 |
| [src/SolarisBi.Aplicacion/Conectores/ColaCargasOrigen.cs](../src/SolarisBi.Aplicacion/Conectores/ColaCargasOrigen.cs) | Nuevo | 6 |
| [src/SolarisBi.Aplicacion/Conectores/Modelos.cs](../src/SolarisBi.Aplicacion/Conectores/Modelos.cs) | Modificado | 81 |
| [src/SolarisBi.Aplicacion/Conectores/PoliticaDestinos.cs](../src/SolarisBi.Aplicacion/Conectores/PoliticaDestinos.cs) | Nuevo | 134 |
| [src/SolarisBi.Aplicacion/Motor/ConsultarModelo.cs](../src/SolarisBi.Aplicacion/Motor/ConsultarModelo.cs) | Nuevo | 27 |
| [src/SolarisBi.Aplicacion/Motor/ModelosDeEspacio.cs](../src/SolarisBi.Aplicacion/Motor/ModelosDeEspacio.cs) | Nuevo | 132 |
| [src/SolarisBi.Aplicacion/Seguridad/ArchivosDeEspacio.cs](../src/SolarisBi.Aplicacion/Seguridad/ArchivosDeEspacio.cs) | Nuevo | 36 |
| [src/SolarisBi.Aplicacion/Seguridad/AutorizacionEspacios.cs](../src/SolarisBi.Aplicacion/Seguridad/AutorizacionEspacios.cs) | Nuevo | 86 |
| [src/SolarisBi.Aplicacion/Seguridad/GestionEspacios.cs](../src/SolarisBi.Aplicacion/Seguridad/GestionEspacios.cs) | Nuevo | 95 |
| [src/SolarisBi.Aplicacion/Seguridad/GestionTableros.cs](../src/SolarisBi.Aplicacion/Seguridad/GestionTableros.cs) | Nuevo | 65 |
| [src/SolarisBi.Aplicacion/Seguridad/SeguridadFilas.cs](../src/SolarisBi.Aplicacion/Seguridad/SeguridadFilas.cs) | Nuevo | 74 |
| [src/SolarisBi.Dominio/AprobacionOrigen.cs](../src/SolarisBi.Dominio/AprobacionOrigen.cs) | Modificado | 71 |
| [src/SolarisBi.Dominio/Entidades.cs](../src/SolarisBi.Dominio/Entidades.cs) | Modificado | 141 |
| [src/SolarisBi.Dominio/Espacios.cs](../src/SolarisBi.Dominio/Espacios.cs) | Nuevo | 55 |
| [src/SolarisBi.Infraestructura/Conectores/ColaCargasOrigen.cs](../src/SolarisBi.Infraestructura/Conectores/ColaCargasOrigen.cs) | Nuevo | 30 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorMongo.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorMongo.cs) | Modificado | 172 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorOdbc.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorOdbc.cs) | Modificado | 312 |
| [src/SolarisBi.Infraestructura/Conectores/ConectorValidado.cs](../src/SolarisBi.Infraestructura/Conectores/ConectorValidado.cs) | Nuevo | 50 |
| [src/SolarisBi.Infraestructura/Conectores/ConectoresArchivo.cs](../src/SolarisBi.Infraestructura/Conectores/ConectoresArchivo.cs) | Modificado | 233 |
| [src/SolarisBi.Infraestructura/Conectores/DestinosConector.cs](../src/SolarisBi.Infraestructura/Conectores/DestinosConector.cs) | Nuevo | 134 |
| [src/SolarisBi.Infraestructura/Conectores/TiempoOrigen.cs](../src/SolarisBi.Infraestructura/Conectores/TiempoOrigen.cs) | Modificado | 66 |
| [src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs](../src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs) | Modificado | 399 |
| [src/SolarisBi.Infraestructura/Informes/ServicioInformes.cs](../src/SolarisBi.Infraestructura/Informes/ServicioInformes.cs) | Modificado | 152 |
| [src/SolarisBi.Infraestructura/Motor/ActualizadorModelos.cs](../src/SolarisBi.Infraestructura/Motor/ActualizadorModelos.cs) | Modificado | 151 |
| [src/SolarisBi.Infraestructura/Motor/EstadoModelo.cs](../src/SolarisBi.Infraestructura/Motor/EstadoModelo.cs) | Modificado | 35 |
| [src/SolarisBi.Infraestructura/Motor/FiltrosSeguridadFilas.cs](../src/SolarisBi.Infraestructura/Motor/FiltrosSeguridadFilas.cs) | Nuevo | 103 |
| [src/SolarisBi.Infraestructura/Motor/MotorDatos.cs](../src/SolarisBi.Infraestructura/Motor/MotorDatos.cs) | Modificado | 744 |
| [src/SolarisBi.Infraestructura/Motor/OperacionesModelo.cs](../src/SolarisBi.Infraestructura/Motor/OperacionesModelo.cs) | Nuevo | 69 |
| [src/SolarisBi.Infraestructura/Motor/ServicioModelos.cs](../src/SolarisBi.Infraestructura/Motor/ServicioModelos.cs) | Modificado | 270 |
| [src/SolarisBi.Infraestructura/Persistencia/BiContexto.cs](../src/SolarisBi.Infraestructura/Persistencia/BiContexto.cs) | Modificado | 93 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127162000_EspaciosYSeguridadFilas.Designer.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127162000_EspaciosYSeguridadFilas.Designer.cs) | Nuevo | 404 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127162000_EspaciosYSeguridadFilas.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127162000_EspaciosYSeguridadFilas.cs) | Nuevo | 90 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs) | Modificado | 405 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/MetadatosEspaciosV1.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/MetadatosEspaciosV1.cs) | Nuevo | 68 |
| [src/SolarisBi.Infraestructura/Persistencia/PermisosEspaciosEf.cs](../src/SolarisBi.Infraestructura/Persistencia/PermisosEspaciosEf.cs) | Nuevo | 31 |
| [src/SolarisBi.Infraestructura/Persistencia/PoliticasFilasEf.cs](../src/SolarisBi.Infraestructura/Persistencia/PoliticasFilasEf.cs) | Nuevo | 88 |
| [src/SolarisBi.Infraestructura/Persistencia/RepositorioEspaciosEf.cs](../src/SolarisBi.Infraestructura/Persistencia/RepositorioEspaciosEf.cs) | Nuevo | 114 |
| [src/SolarisBi.Infraestructura/Persistencia/TablerosEf.cs](../src/SolarisBi.Infraestructura/Persistencia/TablerosEf.cs) | Nuevo | 27 |
| [src/SolarisBi.Infraestructura/Seguridad/AnalisisArchivos.cs](../src/SolarisBi.Infraestructura/Seguridad/AnalisisArchivos.cs) | Nuevo | 42 |
| [src/SolarisBi.Infraestructura/Seguridad/ArchivosEspacioDisco.cs](../src/SolarisBi.Infraestructura/Seguridad/ArchivosEspacioDisco.cs) | Nuevo | 167 |
| [src/SolarisBi.Infraestructura/Seguridad/Seguridad.cs](../src/SolarisBi.Infraestructura/Seguridad/Seguridad.cs) | Modificado | 46 |
| [src/SolarisBi.Interfaz/src/App.tsx](../src/SolarisBi.Interfaz/src/App.tsx) | Modificado | 164 |
| [src/SolarisBi.Interfaz/src/EditorModelo.tsx](../src/SolarisBi.Interfaz/src/EditorModelo.tsx) | Modificado | 217 |
| [src/SolarisBi.Interfaz/src/Espacios.tsx](../src/SolarisBi.Interfaz/src/Espacios.tsx) | Nuevo | 149 |
| [src/SolarisBi.Interfaz/src/Modelos.tsx](../src/SolarisBi.Interfaz/src/Modelos.tsx) | Modificado | 82 |
| [src/SolarisBi.Interfaz/src/SeguridadModelo.tsx](../src/SolarisBi.Interfaz/src/SeguridadModelo.tsx) | Nuevo | 133 |
| [src/SolarisBi.Interfaz/src/api.ts](../src/SolarisBi.Interfaz/src/api.ts) | Modificado | 328 |
| [src/SolarisBi.Web/Endpoints/ArchivosEndpoints.cs](../src/SolarisBi.Web/Endpoints/ArchivosEndpoints.cs) | Modificado | 30 |
| [src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs](../src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs) | Modificado | 118 |
| [src/SolarisBi.Web/Endpoints/EspaciosEndpoints.cs](../src/SolarisBi.Web/Endpoints/EspaciosEndpoints.cs) | Nuevo | 52 |
| [src/SolarisBi.Web/Endpoints/LimitesOrigenEndpoints.cs](../src/SolarisBi.Web/Endpoints/LimitesOrigenEndpoints.cs) | Modificado | 34 |
| [src/SolarisBi.Web/Endpoints/ModelosEndpoints.cs](../src/SolarisBi.Web/Endpoints/ModelosEndpoints.cs) | Modificado | 59 |
| [src/SolarisBi.Web/Endpoints/PortalEndpoints.cs](../src/SolarisBi.Web/Endpoints/PortalEndpoints.cs) | Modificado | 51 |
| [src/SolarisBi.Web/Endpoints/SqlEquipoEndpoints.cs](../src/SolarisBi.Web/Endpoints/SqlEquipoEndpoints.cs) | Modificado | 37 |
| [src/SolarisBi.Web/Endpoints/TablerosEndpoints.cs](../src/SolarisBi.Web/Endpoints/TablerosEndpoints.cs) | Modificado | 27 |
| [src/SolarisBi.Web/Program.cs](../src/SolarisBi.Web/Program.cs) | Modificado | 192 |
| [src/SolarisBi.Web/Seguridad/ConfiguracionClaves.cs](../src/SolarisBi.Web/Seguridad/ConfiguracionClaves.cs) | Nuevo | 78 |
| [src/SolarisBi.Web/Seguridad/FiltroEspacio.cs](../src/SolarisBi.Web/Seguridad/FiltroEspacio.cs) | Nuevo | 54 |
| [src/SolarisBi.Web/Seguridad/UsuarioActualHttp.cs](../src/SolarisBi.Web/Seguridad/UsuarioActualHttp.cs) | Nuevo | 21 |
| [docs/paso-B.md](paso-B.md) | Nuevo | 137 |
