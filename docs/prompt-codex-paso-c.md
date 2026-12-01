# Prompt para Codex · SOLARIS BI · Paso C (2.ª parte), en paralelo

> **Cómo usarlo.** Abre **cuatro sesiones de Codex** (una por carril: A, B, C y D). En cada una pega:
>
> 1. la **PARTE COMÚN**;
> 2. el **CARRIL** que le toca;
> 3. al carril A, además, tu «Complemento: estilos predeterminados de SOLARIS».
>
> Cuando terminen los cuatro, abre una quinta sesión con la PARTE COMÚN + **INTEGRACIÓN**.
>
> Los carriles no comparten ficheros salvo los de la tabla «Ficheros compartidos», que tienen reglas propias. Así pueden trabajar a la vez sin pisarse.

---

## PARTE COMÚN (pégala en todas las sesiones)

### Contexto

Trabajas en **SOLARIS BI (Solaris Studio)**, un programa de BI privado: .NET 10 (API mínima) + React 19 / Vite / TypeScript, motor DuckDB, EF Core con SQLite. Sirve para **construir informes de SOLARIS** con sus estilos y sus particularidades: tarjetas KPI con filo y degradado naranja, tablas con encabezado naranja pastel, semáforo de Excel, muestra mínima, «cuanto menor, mejor», anillos con umbrales, etc.

- Repositorio local: `C:\Users\cesarfernandova.jcol\SOLARIS-BI\para-subir`. Lee `README.md`, `docs/arquitectura.md`, `docs/estilo-solaris.md` y **`docs/paso-C-marco-y-hoja.md`**.
- **Base común:** el commit `c96f888` de la rama `diseno/layout-software-y-hojas`.
- **Cada carril trabaja en su propio worktree y en su propia rama**, creada desde esa base. Así no se mezclan ficheros a medio hacer:

  ```powershell
  git worktree add ..\solaris-carril-X -b paso-c/carril-X c96f888
  ```

  Sustituye X por a, b, c o d, y trabaja solo dentro de `..\solaris-carril-X`. Instala la interfaz en tu worktree (`npm ci` en `src\SolarisBi.Interfaz`).
- **Haz commits locales en tu rama. No hagas push ni subas nada a ningún repositorio. No hagas merge a otras ramas**: eso lo hace la integración.

### Ya hecho en la base (no lo rehagas)

1. **Marco de programa**: barra de título fina + carril de iconos a la izquierda (`App.tsx`, `estilos/marco-app.css`). «Herramientas» está fuera del carril.
2. **Informe en blanco** desde «Añadir módulo» (`portal/DialogoModulo.tsx`). El lienzo se ve siempre, también sin datos (`editor/VistaInforme.tsx`).
3. **Hoja por página**: tamaño, orientación y filtros a la izquierda o arriba (`editor/hoja.ts`, `editor/FormatoPagina.tsx`; validación en `SolarisBi.Infraestructura/Informes/ServicioInformes.cs`).
4. **Tono por tarjeta** que conserva el degradado (`opciones.tono`/`tonoCifra`, `editor/ElegirTono.tsx`, clases `.tono-N` en `marco-app.css`).

### Reglas que no se negocian

- Clean Architecture por capas: Dominio, Aplicación, Infraestructura, Web, Interfaz. Lo comprueban `pruebas/SolarisBi.Pruebas.Arquitectura`.
- **Ningún fichero de más de 800 líneas.** Si uno se acerca, pártelo.
- **Sin CDN** ni librerías nuevas de interfaz: React y SVG propios.
- **Ningún color escrito a mano** fuera de `estilos/tema-solaris.css` (y de los temas guardados como dato). Todo va por tokens `--s-*`. La prueba existente lo comprueba: no la debilites.
- Todo en **español**: código, textos, comentarios y mensajes de error. Los documentos no nombran a personas.
- No toques tablas ni consultas de origen. No escuches en `0.0.0.0`.
- No hagas commit de datos, bases, claves ni copias.

### Reparto de ficheros (para no pisarse)

| Carril | Es dueño de (solo él los cambia) |
|---|---|
| **A · Temas y paletas** | `visuales/paletas.ts` (nuevo), `editor/tema/*` (nuevo), `estilos/tema-editor.css` (nuevo), `editor/ElegirTono.tsx`, `editor/ColoresDelVisual.tsx`, `editor/BarraEditor.tsx`, `EditorModelo.tsx`; en .NET, todo lo de temas (Dominio, Aplicación, `Infraestructura/Temas/*`, migración, `Web/Endpoints/TemasEndpoints.cs`) |
| **B · Estilo por visual y anomalías** | `visuales/tipos.ts`, `editor/FormatoVisual.tsx`, `editor/PanelConfiguracion.tsx`, `editor/estilo/*` (nuevo), `visuales/anomalias.ts` (nuevo) y el resto de `visuales/*` (`Cartesiana`, `Indicadores`, `Tabla`, `Matriz`, `MarcoVisual`, `formato.ts`…), `estilos/visuales.css`, `estilos/lienzo.css` |
| **C · Filtros y hoja** | `editor/hoja.ts`, `editor/FormatoPagina.tsx`, `editor/Paginas.tsx`, `editor/PanelFiltros.tsx`, `editor/LienzoLibre.tsx`, `editor/rejilla.ts`, `editor/VistaInforme.tsx`, `visuales/Segmentacion.tsx`, `visuales/pagina.ts`, `estilos/editor.css`, `estilos/marco-app.css` |
| **D · Pantallas de programa** | `Modelos.tsx`, `Conexiones.tsx`, `CamposConexion.tsx`, `portal/*`, `App.tsx`, `estilos/portal.css`, `estilos/app.css`, `estilos/vistas.css` (lo de listas) |

### Ficheros compartidos (reglas)

| Fichero | Quién lo toca y cómo |
|---|---|
| `editor/informe.ts` | **A** añade solo el campo `tema` de `Informe` y su lectura en `leerInforme`. **B** añade solo la lectura comprobada de sus opciones nuevas en `leerVisual`. Cada uno en un bloque propio, con un comentario `// Carril A` o `// Carril B` |
| `SolarisBi.Infraestructura/Informes/ServicioInformes.cs` | **A** añade `"tema"` a las propiedades del informe y su validación. **C** añade `"abajo"` a `PosicionesFiltros`. Nada más |
| `pruebas/SolarisBi.Pruebas/Etapa6Pruebas.cs` | No lo edites: cada carril crea su propio fichero de pruebas (`PasoCTemasPruebas.cs`, `PasoCHojaPruebas.cs`…) |
| `src/SolarisBi.Interfaz/src/main.tsx` | Solo para importar una hoja nueva, añadiendo una línea antes de `marco-app.css` |
| `estilos/tema-solaris.css` | **Solo A**, y solo para añadir tokens nuevos. Los demás piden un token nuevo describiéndolo en `docs/` y usan provisionalmente uno existente |
| `README.md` | Nadie. Cada carril escribe su propio `docs/paso-C-carril-X.md`; la integración lo enlaza |

**Contratos acordados de antemano** (úsalos aunque el otro carril aún no exista):

- Informe guardado: `{ "tema": "solaris" | "<id>", "paginas": [...] }`. Si no tiene `tema`, se usa `"solaris"`.
- Paleta activa: `visuales/paletas.ts` exporta `export type Paleta = { id: string; nombre: string; claro: string[]; oscuro: string[] }` y `PALETAS: Paleta[]`. Mientras no exista, B y C usan las 12 clases `s0..s11`, que leen `--s-serie-N`. A hará que esas variables cambien con el tema, así que **nadie más necesita saber qué paleta hay**.
- `hoja.ts`: `PosicionFiltros = "izquierda" | "arriba" | "abajo"` (lo amplía C).

### Al terminar tu carril

1. En tu worktree, deja en verde `npm run build`, `npx vitest run`, `npx oxlint` (sin errores nuevos) y `dotnet test SolarisBi.slnx`.
2. Escribe `docs/paso-C-carril-X.md`: qué hiciste, dónde está, contratos y límites.
3. Haz un commit local en `paso-c/carril-X` y responde con: rama y commit, ficheros cambiados con sus líneas, resultado de las cuatro comprobaciones y lo que no hayas podido hacer y por qué.

---

## CARRIL A · Temas y paletas

**Objetivo:** que un informe salga con el estilo SOLARIS sin hacer nada, y que quien quiera pueda tener su variante sin estropear el original.

1. **Contrato de tema** (JSON, solo datos):
   `{ id, nombre, base: "solaris", claro: { tokens }, oscuro: { tokens }, paletaSeries: string[12], radio, fuente, tamanos: { titulo, etiqueta, cuerpo } }`.
   Los tokens son los nombres `--s-*` de `tema-solaris.css`. Fuentes: solo fuentes del sistema (Segoe UI Variable, Segoe UI, Arial, Calibri, Consolas).
2. **Tema SOLARIS**: integrado, en claro y oscuro, **no se puede borrar ni editar**. Sus valores salen de `tema-solaris.css`, sin copiarlos a mano: una prueba comprueba que el JSON y la hoja coinciden.
3. **Duplicar → personalizar → guardar** con otro `id`. Botón **«Restaurar SOLARIS»** siempre visible.
4. **Dónde se guarda**: es un dato del espacio de trabajo.
   - Dominio: entidad `TemaEspacio`.
   - Aplicación: caso de uso con permisos (Propietario y Editor editan; Lector solo usa).
   - Infraestructura: EF + migración nueva y validación cerrada (hex, tamaño máximo).
   - Web: endpoints finos.
5. **El informe elige su tema**: campo `tema` (ver contrato). Al abrirlo, los tokens se aplican como variables CSS **solo dentro del contenedor del informe** (`.presentacion` / `.informe`), sobrescribiendo `--s-*` y `--s-serie-1..12`.
6. **Paletas incluidas**, en `visuales/paletas.ts`, cada una con sus 12 colores en claro y en oscuro:
   - **SOLARIS**.
   - **Naranja, Amarillo, Rojo, Azul y Verde**: monocromas, de 12 pasos.
   - **Categórica sobria**: apta para daltonismo.
   - **Secuencial**.
   - **Divergente**.
   - **Semáforo**.
   - **Por marca**: Jazztel, Yoigo, Más Móvil y Orange, siempre el mismo color, asignado **por valor**.
   - Se puede colorear por serie y por valor.
7. **Validación de color**: hex `#rrggbb`, contraste **≥ 4,5:1 en el texto** y **≥ 3:1 en las series**, en claro y en oscuro.
   - Si no pasa: aviso en español y sugerencia del valor más cercano que sí pasa.
   - Un tema importado inválido se rechaza, en el servidor y en la interfaz.
   - Prueba: todas las paletas incluidas pasan.
8. **Editor de temas**: diálogo «Tema del informe» abierto desde la cinta (`BarraEditor.tsx`).
   - A la izquierda, los grupos de tokens; a la derecha, una vista previa en vivo con una tarjeta, una columna, una tabla y un filtro.
   - Estilos en `estilos/tema-editor.css`.
   - `ElegirTono` y `ColoresDelVisual` muestran la paleta del tema.
9. **Pruebas.** xUnit: crear, duplicar, no borrar SOLARIS, permisos, hex inválido y `tema` en el informe. vitest: paletas, contraste y lectura de temas.

## CARRIL B · Panel «Estilo» por visual y anomalías

1. **Opciones nuevas** en `Opciones` (`visuales/tipos.ts`). Su valor por defecto es **igual al aspecto actual** y se leen comprobadas en `leerVisual` (bloque `// Carril B` de `informe.ts`).

   | Opción | Detalle |
   |---|---|
   | Ejes | Mostrar u ocultar, mínimo y máximo fijos o automáticos |
   | Rejilla | Sí o no; horizontal o vertical |
   | Leyenda | Arriba, derecha, abajo u oculta |
   | Etiquetas de datos | Posición y decimales |
   | Fondo, borde, sombra, radio | Por visual; colores siempre del tema (índice o token, nunca hex suelto) |
   | **Degradado de la tarjeta** | Encendido por defecto; se apaga **solo** por visual |
   | Formato de número y fecha | es-ES, 2 decimales por defecto, EUR, %, K y M |
   | Valores nulos | «—», 0 u ocultar |
   | **Formato condicional** | Reglas, degradado y semáforo en tabla, matriz y tarjeta, con `--s-semaforo-*` y `--s-calor-*` |
   | **Mini gráfica en la tarjeta** | Línea o columnas bajo la cifra, con `campoPeriodo` y en el color del tono |

2. **Panel «Estilo»**: en `editor/estilo/*`, enlazado desde `PanelConfiguracion.tsx`. Parte `FormatoVisual.tsx` si se acerca a 800 líneas.
3. **Anomalías**: función pura `visuales/anomalias.ts`.
   - Detecta valores fuera de ±2σ o fuera de una banda objetivo, y respeta «cuanto menor, mejor» (`sentido`).
   - Se activa por visual en líneas, columnas, combinado y tabla.
   - El punto o la celda se marca con un anillo en `--s-error` y un tooltip («Valor anómalo: 3,1 σ por encima de la media»).
4. **Muestra mínima**: llévala a la tarjeta y a la matriz (gris y sin color por debajo).
5. **Pruebas (vitest)**: anomalías, opciones leídas con sus valores por defecto, formato condicional y formatos de número.

## CARRIL C · Filtros y hoja

1. **Filtros abajo**: añade `"abajo"` a `PosicionFiltros` en `hoja.ts`, en `FormatoPagina.tsx`, en `VistaInforme.tsx` y en `ServicioInformes.cs`. El degradado de la tarjeta de filtros **no se quita**.
2. **Selección múltiple con Ctrl** en las segmentaciones de lista y en la selección cruzada de los gráficos (`visuales/pagina.ts`, `Segmentacion.tsx`). La selección cruzada vive en `pagina.ts`: si necesitas tocar `MarcoVisual.tsx` (carril B), hazlo con un cambio mínimo y apúntalo en tu `.md` para la integración.
3. **Filtros movibles**: arrastra para reordenarlos dentro de su tarjeta, a la izquierda, arriba o abajo.
4. **Zoom de la hoja** en la barra de páginas: «Ajustar al ancho», 50 %, 75 % y 100 %.
5. **Escala real**: el alto de las filas (`FILA` en `rejilla.ts`) escala con el ancho de la hoja, sin romper las cajas guardadas.
6. **Fin de hoja**: si el contenido pasa del alto, dibuja una línea discontinua donde termina la hoja.
7. **Imprimir**: `@page` con el tamaño y la orientación de la hoja (A4 y Carta).
8. **Pruebas.** vitest: hoja (abajo, zoom, escala) y selección múltiple. xUnit (`PasoCHojaPruebas.cs`): «abajo» se admite y un valor desconocido se rechaza.

## CARRIL D · Aspecto de programa en el resto de pantallas

El marco ya es de programa. Las pantallas interiores todavía parecen páginas web. Ajústalas con el mismo lenguaje: barra de herramientas arriba, lista o tabla densa y panel de detalle a la derecha.

1. **`Modelos.tsx`**: lista con barra (Nuevo en blanco, Desde datos, Actualizar, Borrar) y detalle del modelo a la derecha.
2. **`Conexiones.tsx`**: orígenes a la izquierda y detalle de la conexión a la derecha.
3. **`portal/*`**: rejilla de áreas más compacta y botón «+ Informe en blanco» directo en cada área. Reutiliza la lógica de `DialogoModulo.tsx` y no la dupliques.
4. **`App.tsx`**: atajos de teclado del carril (Alt+1…4) y recordar la última sección abierta.
5. **Pruebas (vitest)**: lógica nueva que no sea solo de presentación, sacada a funciones puras.

---

## INTEGRACIÓN (quinta sesión, cuando terminen los cuatro carriles)

1. En el repositorio principal, rama `diseno/layout-software-y-hojas`, haz merge **en este orden**, comprobando todo después de cada uno:
   1. `paso-c/carril-d`
   2. `paso-c/carril-c`
   3. `paso-c/carril-b`
   4. `paso-c/carril-a`

   Usa siempre la ruta completa de la rama (`refs/heads/paso-c/carril-X`).
2. **Conflictos esperados y cómo resolverlos**:
   - `informe.ts`: se quedan **los dos** bloques (`// Carril A` y `// Carril B`).
   - `ServicioInformes.cs`: se quedan `tema` y `"abajo"`.
   - `main.tsx`: todas las hojas nuevas, con `marco-app.css` la última.
   - Si C tocó `MarcoVisual.tsx`, aplica su cambio mínimo sobre la versión de B.
3. Comprueba que los tonos de tarjeta, la paleta del tema y el formato condicional salen del tema activo. Revisa una tarjeta con tono y tema propio, en claro y en oscuro.
4. Enlaza los cuatro `docs/paso-C-carril-X.md` desde `README.md` y actualiza `docs/paso-C-marco-y-hoja.md` con lo que quede pendiente.
5. Deja en verde `npm run build`, `npx vitest run`, `npx oxlint` y `dotnet test SolarisBi.slnx`.
6. Borra los worktrees con `git worktree remove ..\solaris-carril-X`. **No hagas push.**
7. Responde con el resultado de cada merge, los conflictos resueltos y las cuatro comprobaciones.
