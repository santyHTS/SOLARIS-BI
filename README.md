# SOLARIS BI · Solaris Studio

Plataforma de Business Intelligence web: se conecta a fuentes de datos (SQL Server, MySQL, PostgreSQL, MongoDB, ODBC, BigQuery,
Excel y CSV), modela tablas y relaciones, calcula medidas y publica informes interactivos. Incluye espacios de trabajo con permisos,
seguridad por filas y aprobación de orígenes.

Este repositorio no lleva datos, conexiones guardadas, credenciales ni claves de cifrado.

## Arrancar en un equipo (sin credenciales)

Requisitos: Windows de 64 bits con el SDK de .NET 10 (para compilar) y Node.js LTS (solo para compilar la interfaz).

```powershell
cd src/SolarisBi.Interfaz
npm ci
npm run build
cd ../..
.\local.cmd
```

`local.cmd` compila desde `src` (si no hay carpeta `app`) y arranca en **http://localhost:5180**, solo en este equipo. Se entra con el
botón **«Entrar»**, como administrador y sin usuario ni contraseña: este modo solo funciona en desarrollo, desde el propio equipo y por
`localhost`. Para pedir usuario y contraseña: `.\local.cmd con-login`.

- Los datos (base de metadatos, claves de cifrado y archivos subidos) van a `C:\Users\<usuario>\SolarisBI-datos`, o a la carpeta indicada
  en `SOLARIS_BI_Datos__Carpeta`. Nunca se versionan.
- Por defecto no escucha en la red. Para abrirlo en la red local, pon la IP del equipo en `IP_RED` dentro de `local.cmd`.
- Las conexiones se crean desde la interfaz, en **Conexiones**. Opcionalmente, los «orígenes del equipo» se configuran con variables de
  entorno `SOLARIS_*` antes de arrancar: ver [conectores](docs/conectores.md).

## Pruebas

```powershell
dotnet test SolarisBi.slnx
cd src/SolarisBi.Interfaz; npm test; cd ../..
```

## Estructura

```
src/SolarisBi.Dominio          entidades (sin dependencias)
src/SolarisBi.Aplicacion       casos de uso y puertos (solo depende de Dominio)
src/SolarisBi.Infraestructura  conectores, motor de datos (DuckDB), persistencia (SQLite y migraciones), seguridad
src/SolarisBi.Web              API mínima, acceso y cabeceras de seguridad; sirve la interfaz
src/SolarisBi.Interfaz         React + TypeScript (Vite)
pruebas/                       pruebas funcionales y de arquitectura (xUnit)
config/ docs/ herramientas/
```

## Documentación

[Arquitectura](docs/arquitectura.md) · [Conectores y aprobación de orígenes](docs/conectores.md) · [Modelo y medidas](docs/medidas-y-modelo.md) ·
[Estilo](docs/estilo-solaris.md) · [Paso A](docs/paso-A.md) · [Paso B: espacios y conexiones seguras](docs/paso-B.md) ·
[Paso C: marco de programa, hoja y tono de tarjeta](docs/paso-C-marco-y-hoja.md) · [Lo que falta del paso C (prompt)](docs/prompt-codex-paso-c.md)

## Reglas del proyecto

- Clean Architecture, comprobada por las pruebas de arquitectura.
- Ningún fichero de código pasa de 800 líneas, y no hay colores escritos a mano fuera de los ficheros de tema (lo comprueban las pruebas).
- Sin CDN. Código, textos y comentarios en español.
- Nunca escuchar en `0.0.0.0`. En `Production` son obligatorios la lista de servidores permitidos y un almacén persistente de claves.
