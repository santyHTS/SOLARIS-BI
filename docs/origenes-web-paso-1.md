# SOLARIS BI · orígenes web · punto 1

## Cambios y comprobaciones

- La prueba de una conexión pendiente admite a quien la creó y a quien hizo la última edición. El recorrido de CSV verifica que otra cuenta editora quede fuera.
- La sesión local de desarrollo, habilitada por el servidor y abierta sin login desde el propio equipo, aprueba automáticamente el alta o la edición. El catálogo muestra **Auto-aprobado en local**. La auditoría guarda el identificador y la revisión aprobada en la misma transacción del origen.
- Con login, una prueba comprueba que la propuesta siga pendiente y que el autor reciba 403 al intentar aprobarla. La prueba también verifica que una solicitud con cabecera de proxy quede fuera de la aprobación automática.
- Si hay migraciones pendientes y la base ya existe, el arranque crea una copia consistente de SQLite en la subcarpeta respaldos de la carpeta de datos. La prueba abre ese respaldo y comprueba que conserva la versión anterior del esquema y una escritura confirmada en WAL.
- La ejecución histórica de RevisionOrigenes se separó de las migraciones siguientes. El DropColumn se conserva en su archivo histórico. La migración AprobacionLocal es nueva y solo añade el indicador persistido. SQLite admite DropColumn mediante reconstrucción de la tabla. [Limitaciones de migraciones en EF Core con SQLite](https://learn.microsoft.com/ef/core/providers/sqlite/limitations#-migrations-limitations)

## Reproducir en la copia

Usa una carpeta de datos de prueba en la opción Datos:Carpeta y activa Acceso:SinInicioDeSesion en Development. Entra con **Entrar sin iniciar sesión**, abre **Conexiones** y guarda una conexión CSV de prueba. La ficha debe mostrar la etiqueta. Con una cuenta que haya iniciado sesión, una conexión equivalente debe aparecer como **Pendiente**. El recorrido automatizado usa cuentas, archivos y bases temporales.

La migración se probó en carpetas temporales. El respaldo de una instalación existente se genera al arrancar cuando hay cambios de esquema por aplicar. Si falla el respaldo, el arranque se detiene antes de aplicar la migración. El respaldo queda junto a la base para que se gestione con los mismos permisos de acceso.

Verificación final con .NET 10.0.403, 240 pruebas funcionales, 4 de arquitectura y 90 de interfaz. También se comprobó la compilación de la interfaz.

La edición del SQL de los orígenes del equipo corresponde al punto 2. Los límites por conexión, la protección de red y los permisos por origen conservan su orden en el plan.

## Archivos

El inventario compara con la entrega anterior. Los archivos nuevos aparecen completos en el diff. La migración y su instantánea tienen un diff separado.

[Diff del punto 1](origenes-web-paso-1.patch) · [Diff de AprobacionLocal](migracion-aprobacion-local.patch)

| Archivo | Estado | Líneas |
|---|---|---:|
| [docs/arquitectura.md](../docs/arquitectura.md) | Modificado | 47 |
| [docs/conectores.md](../docs/conectores.md) | Modificado | 135 |
| [pruebas/SolarisBi.Pruebas/ApiPruebas.cs](../pruebas/SolarisBi.Pruebas/ApiPruebas.cs) | Modificado | 482 |
| [pruebas/SolarisBi.Pruebas/AprobacionLocalPruebas.cs](../pruebas/SolarisBi.Pruebas/AprobacionLocalPruebas.cs) | Nuevo | 105 |
| [pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs](../pruebas/SolarisBi.Pruebas/RevisionOrigenesMigracionPruebas.cs) | Modificado | 76 |
| [src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs](../src/SolarisBi.Aplicacion/Conectores/ProponerOrigen.cs) | Modificado | 45 |
| [src/SolarisBi.Aplicacion/Conectores/VigenciaOrigenes.cs](../src/SolarisBi.Aplicacion/Conectores/VigenciaOrigenes.cs) | Modificado | 31 |
| [src/SolarisBi.Dominio/AprobacionOrigen.cs](../src/SolarisBi.Dominio/AprobacionOrigen.cs) | Modificado | 58 |
| [src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs](../src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs) | Modificado | 371 |
| [src/SolarisBi.Infraestructura/Persistencia/InicioBaseDatos.cs](../src/SolarisBi.Infraestructura/Persistencia/InicioBaseDatos.cs) | Modificado | 51 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127143000_AprobacionLocal.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127143000_AprobacionLocal.cs) | Nuevo | 12 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127143000_AprobacionLocal.Designer.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127143000_AprobacionLocal.Designer.cs) | Nuevo | 401 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs) | Modificado | 398 |
| [src/SolarisBi.Infraestructura/Persistencia/RespaldoAntesDeMigrar.cs](../src/SolarisBi.Infraestructura/Persistencia/RespaldoAntesDeMigrar.cs) | Nuevo | 35 |
| [src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs](../src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs) | Modificado | 55 |
| [src/SolarisBi.Infraestructura/Persistencia/SerializacionOrigenes.cs](../src/SolarisBi.Infraestructura/Persistencia/SerializacionOrigenes.cs) | Modificado | 33 |
| [src/SolarisBi.Interfaz/src/api.ts](../src/SolarisBi.Interfaz/src/api.ts) | Modificado | 231 |
| [src/SolarisBi.Interfaz/src/Conexiones.tsx](../src/SolarisBi.Interfaz/src/Conexiones.tsx) | Modificado | 173 |
| [src/SolarisBi.Web/Endpoints/AuthEndpoints.cs](../src/SolarisBi.Web/Endpoints/AuthEndpoints.cs) | Modificado | 138 |
| [src/SolarisBi.Web/Program.cs](../src/SolarisBi.Web/Program.cs) | Modificado | 133 |
| [src/SolarisBi.Web/Seguridad/AccesoLocal.cs](../src/SolarisBi.Web/Seguridad/AccesoLocal.cs) | Modificado | 48 |
| [src/SolarisBi.Web/Seguridad/ContextoPropuestaHttp.cs](../src/SolarisBi.Web/Seguridad/ContextoPropuestaHttp.cs) | Nuevo | 14 |
