# SOLARIS BI · entrega de arquitectura y aprobación

La copia de trabajo usa SOLARIS BI como base de Studio. Incluye el paso 1 de arquitectura y la implementación funcional de aprobación iniciada antes de incorporar el patrón objetivo de API. La revisión protege la actualización y el uso de conexiones, conserva la versión aprobada durante una edición y exige otra cuenta para aprobar. El cambio usa una migración nueva.

[Arquitectura y excepciones](arquitectura.md) · [Pasos para verificar la aprobación](conectores.md#aprobación-de-orígenes)

## Archivos de la copia

Los enlaces abren el código completo. El diff unificado incluye el contenido íntegro de los archivos nuevos. La migración y la instantánea de EF también están disponibles en un diff separado. Las cuentas y los datos de pruebas son ficticios.

La comprobación final pasó 236 pruebas funcionales, 3 de arquitectura y 90 de interfaz. La compilación TypeScript y Vite también pasó.

[Diff de código y documentación](union-solaris-studio.patch) · [Diff de la migración](migracion-aprobacion-origenes.patch)

| Archivo | Estado | Líneas |
|---|---|---:|
| [docs/arquitectura.md](../docs/arquitectura.md) | Nuevo | 31 |
| [docs/conectores.md](../docs/conectores.md) | Modificado | 125 |
| [pruebas/SolarisBi.Pruebas/AnalisisMedidaPruebas.cs](../pruebas/SolarisBi.Pruebas/AnalisisMedidaPruebas.cs) | Modificado | 174 |
| [pruebas/SolarisBi.Pruebas/ApiPruebas.cs](../pruebas/SolarisBi.Pruebas/ApiPruebas.cs) | Modificado | 410 |
| [pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs](../pruebas/SolarisBi.Pruebas/OrigenesEntornoPruebas.cs) | Modificado | 332 |
| [pruebas/SolarisBi.Pruebas/PortalPruebas.cs](../pruebas/SolarisBi.Pruebas/PortalPruebas.cs) | Modificado | 199 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/CapasPruebas.cs](../pruebas/SolarisBi.Pruebas.Arquitectura/CapasPruebas.cs) | Nuevo | 94 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt](../pruebas/SolarisBi.Pruebas.Arquitectura/ExcepcionesWeb.txt) | Nuevo | 22 |
| [pruebas/SolarisBi.Pruebas.Arquitectura/SolarisBi.Pruebas.Arquitectura.csproj](../pruebas/SolarisBi.Pruebas.Arquitectura/SolarisBi.Pruebas.Arquitectura.csproj) | Nuevo | 17 |
| [README.md](../README.md) | Modificado | 113 |
| [SolarisBi.slnx](../SolarisBi.slnx) | Modificado | 12 |
| [src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs](../src/SolarisBi.Aplicacion/Conectores/AprobacionOrigenes.cs) | Nuevo | 57 |
| [src/SolarisBi.Dominio/AprobacionOrigen.cs](../src/SolarisBi.Dominio/AprobacionOrigen.cs) | Nuevo | 44 |
| [src/SolarisBi.Dominio/Entidades.cs](../src/SolarisBi.Dominio/Entidades.cs) | Modificado | 138 |
| [src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs](../src/SolarisBi.Infraestructura/Conexiones/ServicioConexiones.cs) | Modificado | 397 |
| [src/SolarisBi.Infraestructura/Motor/ServicioModelos.cs](../src/SolarisBi.Infraestructura/Motor/ServicioModelos.cs) | Modificado | 225 |
| [src/SolarisBi.Infraestructura/Persistencia/BiContexto.cs](../src/SolarisBi.Infraestructura/Persistencia/BiContexto.cs) | Modificado | 39 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127110000_AprobacionOrigenes.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127110000_AprobacionOrigenes.cs) | Nuevo | 31 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127110000_AprobacionOrigenes.Designer.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/20261127110000_AprobacionOrigenes.Designer.cs) | Nuevo | 396 |
| [src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs](../src/SolarisBi.Infraestructura/Persistencia/Migraciones/BiContextoModelSnapshot.cs) | Modificado | 393 |
| [src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs](../src/SolarisBi.Infraestructura/Persistencia/RevisionOrigenesEf.cs) | Nuevo | 22 |
| [src/SolarisBi.Interfaz/src/api.ts](../src/SolarisBi.Interfaz/src/api.ts) | Modificado | 231 |
| [src/SolarisBi.Interfaz/src/App.tsx](../src/SolarisBi.Interfaz/src/App.tsx) | Modificado | 121 |
| [src/SolarisBi.Interfaz/src/Conexiones.tsx](../src/SolarisBi.Interfaz/src/Conexiones.tsx) | Modificado | 204 |
| [src/SolarisBi.Interfaz/src/editor/Navegador.tsx](../src/SolarisBi.Interfaz/src/editor/Navegador.tsx) | Modificado | 273 |
| [src/SolarisBi.Interfaz/src/editor/ObtenerDatos.tsx](../src/SolarisBi.Interfaz/src/editor/ObtenerDatos.tsx) | Modificado | 272 |
| [src/SolarisBi.Interfaz/src/PendientesOrigenes.tsx](../src/SolarisBi.Interfaz/src/PendientesOrigenes.tsx) | Nuevo | 70 |
| [src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs](../src/SolarisBi.Web/Endpoints/ConexionesEndpoints.cs) | Modificado | 117 |
| [src/SolarisBi.Web/Program.cs](../src/SolarisBi.Web/Program.cs) | Modificado | 126 |
